const { randomInt } = require('crypto');
const { loadDictionary } = require('./rules');
const { actions, addPlayer, fail, markGone, newRoom, removeExpired, roomView } =
  require('./room');

const MAX_ATTEMPTS = 12;

// Ties rooms to connections.
//   store: getSeat, setSeat, getRoom, createRoom, saveRoom (see memoryStore.js)
//   send(conn, message): resolves to false if that connection is gone
function createGameService({ store, send, isWord = loadDictionary(), graceMs = 30000 }) {
  // Load, change and save a room. Saving fails if anyone else saved it since we
  // loaded it, in which case the whole change is redone on fresh state. That is
  // what stops simultaneous peels and dumps from dealing the same tile twice.
  async function changeRoom(pin, change) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const stored = await store.getRoom(pin);
      if (!stored) return null;
      const { version, room } = stored;
      const before = JSON.parse(JSON.stringify(room));
      const notices = [];
      const now = Date.now();
      removeExpired(room, now, graceMs, notices);
      const reply = change(room, notices, now);

      if (JSON.stringify(room) === JSON.stringify(before)) return { room, before, reply, notices: [] };
      if (await store.saveRoom(pin, room, version)) {
        return { room, before, reply, notices, version: version + 1 };
      }
      await new Promise((resolve) => setTimeout(resolve, randomInt(10, 30 * (attempt + 2))));
    }
    throw new Error(`Room ${pin} is too busy`);
  }

  async function markConnectionsGone(pin, conns) {
    const result = await changeRoom(pin, (room, notices, now) => {
      room.players.filter((p) => conns.includes(p.conn)).forEach((p) => markGone(p, now));
    });
    if (result) await broadcast(result);
  }

  // Tell each player what changed from their point of view, and nobody else.
  async function broadcast({ room, before, notices, version }, { skip, always } = {}) {
    if (version === undefined && !always) return;
    const gone = [];
    await Promise.all(
      room.players
        .filter((player) => player.conn)
        .map(async (player) => {
          const messages = [...notices];
          const view = roomView(room, player);
          const wasSeated = before.players.some((other) => other.id === player.id);
          const changed =
            !wasSeated || JSON.stringify(view) !== JSON.stringify(roomView(before, player));
          if (player.id === always || (changed && player.id !== skip)) {
            messages.push({ event: 'roomUpdate', data: { ...view, version: version ?? 0 } });
          }
          for (const message of messages) {
            if (!(await send(player.conn, message))) {
              gone.push(player.conn);
              return;
            }
          }
        })
    );
    if (gone.length > 0) await markConnectionsGone(room.pin, gone);
  }

  // Run an action for whoever is sitting at this connection.
  async function act(conn, event, args) {
    const seat = await store.getSeat(conn);
    if (!seat) return fail('You are not in a room');

    let playerId = null;
    const result = await changeRoom(seat.pin, (room, notices, now) => {
      // The seat may since have been kicked, or taken over by a newer tab.
      const player = room.players.find((p) => p.id === seat.playerId && p.conn === conn);
      if (!player) return fail('You are not in a room');
      playerId = player.id;
      return actions[event]({ room, player, notices, isWord, now }, ...args);
    });
    if (!result) return fail('That game is no longer available');

    if (event === 'leaveRoom') await store.setSeat(conn, null);
    if (event === 'kickPlayer' && result.reply.success) {
      const kicked = result.before.players.find((p) => p.id === args[0]);
      if (kicked?.conn) {
        await store.setSeat(kicked.conn, null);
        await send(kicked.conn, { event: 'kicked' });
      }
    }
    // The sender already shows their own layout, unless something else happened too.
    const skip = event === 'updateBoard' && result.notices.length === 0 ? playerId : undefined;
    await broadcast(result, { skip });
    return result.reply;
  }

  const seatReply = async (conn, result) => {
    const { playerId, ...reply } = result.reply;
    if (reply.success) {
      await store.setSeat(conn, { pin: result.room.pin, playerId });
      await broadcast(result);
    }
    return reply;
  };

  const seating = {
    async createRoom(conn, name) {
      await act(conn, 'leaveRoom', []);
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const room = newRoom(String(randomInt(1000, 10000)));
        const before = JSON.parse(JSON.stringify(room));
        const reply = addPlayer(room, name, conn);
        if (!reply.success) return reply;
        if (await store.createRoom(room)) {
          return seatReply(conn, { room, before, reply, notices: [], version: 1 });
        }
      }
      return fail('Could not find a free PIN, please try again');
    },

    async joinRoom(conn, pin, name) {
      const seat = await store.getSeat(conn);
      if (seat && seat.pin === pin) return fail('You are already in this room');
      const result = await changeRoom(String(pin), (room) => addPlayer(room, name, conn));
      if (!result) return fail('Room not found');
      if (result.reply.success) await act(conn, 'leaveRoom', []);
      return seatReply(conn, result);
    },

    // Reclaim a seat after a refresh or a dropped connection.
    async rejoinRoom(conn, pin, token) {
      let playerId = null;
      const result = await changeRoom(String(pin), (room) => {
        const player = room.players.find((p) => p.token === token);
        if (!player) return fail('That game is no longer available');
        playerId = player.id;
        player.conn = conn;
        player.goneAt = null;
        return { success: true };
      });
      if (!result) return fail('That game is no longer available');
      if (result.reply.success) {
        await store.setSeat(conn, { pin: result.room.pin, playerId });
        const previous = result.before.players.find((p) => p.id === playerId)?.conn;
        if (previous && previous !== conn) {
          await store.setSeat(previous, null);
          await send(previous, { event: 'replaced' });
        }
        await broadcast(result, { always: playerId });
      }
      return result.reply;
    },
  };

  // Clients are untrusted: nothing they send may throw out of here.
  async function handle(conn, raw) {
    let id = null;
    let reply;
    try {
      const message = JSON.parse(raw);
      id = message.id;
      const { event } = message;
      const args = Array.isArray(message.args) ? message.args : [];
      if (Object.hasOwn(seating, event)) reply = await seating[event](conn, ...args);
      else if (Object.hasOwn(actions, event)) reply = await act(conn, event, args);
      else reply = fail('Unknown request');
    } catch (error) {
      if (!(error instanceof SyntaxError)) console.error('Error handling message:', error);
      reply = fail('Something went wrong');
    }
    await send(conn, { reply: id, result: reply });
  }

  async function disconnect(conn) {
    const seat = await store.getSeat(conn);
    if (!seat) return;
    await store.setSeat(conn, null);
    await markConnectionsGone(seat.pin, [conn]);
  }

  return { handle, disconnect };
}

module.exports = { createGameService };
