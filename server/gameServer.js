const { randomInt, randomUUID } = require('crypto');
const {
  DUMP_DRAW,
  createBag,
  isBoardComplete,
  loadDictionary,
  sanitizeBoard,
  shuffle,
  startingTiles,
} = require('./rules');

const MAX_PLAYERS = 8;
const fail = (error) => ({ success: false, error });

// Players have a stable id for the life of a room. Their socket changes every
// time they refresh or reconnect, so it is only ever used for delivery.
function registerGameServer(io, { isWord = loadDictionary(), reconnectGraceMs = 30000 } = {}) {
  const rooms = new Map(); // pin -> room

  const handTiles = (player) => {
    const onBoard = new Set(player.boardTiles.map((tile) => tile.id));
    return player.tiles.filter((tile) => !onBoard.has(tile.id));
  };

  // Opponents' letters and the bag's contents are never sent, only counts.
  const roomView = (room, viewer) => ({
    id: room.id,
    pin: room.pin,
    you: viewer.id,
    gameState: room.gameState,
    winner: room.winner,
    remainingTiles: room.bag.length,
    players: room.players.map((player) => {
      const hand = handTiles(player);
      const isViewer = player === viewer;
      return {
        id: player.id,
        name: player.name,
        isHost: player.id === room.hostId,
        isReady: player.isReady,
        isConnected: player.socketId !== null,
        handSize: hand.length,
        boardSize: player.boardTiles.length,
        tiles: isViewer ? hand : [],
        boardTiles: isViewer ? player.boardTiles : [],
      };
    }),
  });

  const sendRoom = (room, except) => {
    for (const player of room.players) {
      if (player !== except && player.socketId) {
        io.to(player.socketId).emit('roomUpdate', roomView(room, player));
      }
    }
  };

  const deal = (room, player, count) => {
    for (let i = 0; i < count && room.bag.length > 0; i++) {
      player.tiles.push({ id: randomUUID(), letter: room.bag.pop() });
    }
  };

  const finish = (room, winner, reason) => {
    room.gameState = 'finished';
    room.winner = { id: winner.id, name: winner.name, reason };
  };

  const removePlayer = (room, player) => {
    if (!room.players.includes(player)) return;
    clearTimeout(player.removalTimer);
    room.players = room.players.filter((other) => other !== player);

    if (room.players.length === 0) {
      rooms.delete(room.pin);
      return;
    }
    if (room.hostId === player.id) {
      room.hostId = (room.players.find((other) => other.socketId) ?? room.players[0]).id;
    }
    if (room.gameState === 'playing') {
      // Their tiles go back in the bag so everyone else can still draw them.
      room.bag.push(...player.tiles.map((tile) => tile.letter));
      shuffle(room.bag);
      if (room.players.length === 1) finish(room, room.players[0], 'forfeit');
    }
    io.to(room.id).emit('playerLeft', { playerName: player.name });
    sendRoom(room);
  };

  const newPin = () => {
    let pin;
    do pin = String(randomInt(1000, 10000));
    while (rooms.has(pin));
    return pin;
  };

  io.on('connection', (socket) => {
    let room = null;
    let player = null;

    // Clients are untrusted: a bad payload or a missing callback must never
    // throw out of a handler, since that would take down every running game.
    const on = (event, handler) => {
      socket.on(event, (...args) => {
        const last = args[args.length - 1];
        const reply = typeof last === 'function' ? args.pop() : () => {};
        try {
          reply(handler(...args) ?? { success: true });
        } catch (error) {
          console.error(`Error handling "${event}":`, error);
          reply(fail('Something went wrong'));
        }
      });
    };

    // This socket may have been kicked, or replaced by a newer tab.
    const isSeated = () => player !== null && player.socketId === socket.id;
    const isPlaying = () => isSeated() && room.gameState === 'playing';

    const leave = () => {
      if (!isSeated()) return;
      socket.leave(room.id);
      player.socketId = null;
      removePlayer(room, player);
      room = player = null;
    };

    const seat = (nextRoom, name) => {
      player = {
        id: randomUUID(),
        token: randomUUID(), // secret; lets this player reclaim their seat
        socketId: socket.id,
        name,
        isReady: false,
        tiles: [],
        boardTiles: [],
        removalTimer: null,
      };
      room = nextRoom;
      room.players.push(player);
      socket.join(room.id);
    };

    const cleanName = (name) => (typeof name === 'string' ? name.trim().slice(0, 20) : '');

    on('createRoom', (rawName) => {
      const name = cleanName(rawName);
      if (!name) return fail('Please enter your name');
      leave();
      const created = {
        id: randomUUID(),
        pin: newPin(),
        hostId: null,
        players: [],
        gameState: 'waiting', // waiting, playing, finished
        winner: null,
        bag: [],
      };
      rooms.set(created.pin, created);
      seat(created, name);
      room.hostId = player.id;
      sendRoom(room);
      return { success: true, pin: room.pin, token: player.token };
    });

    on('joinRoom', (pin, rawName) => {
      const name = cleanName(rawName);
      const target = rooms.get(pin);
      if (!name) return fail('Please enter your name');
      if (!target) return fail('Room not found');
      if (isSeated() && room === target) return fail('You are already in this room');
      if (target.gameState !== 'waiting') return fail('Game already in progress');
      if (target.players.length >= MAX_PLAYERS) return fail('Room is full (max 8 players)');
      if (target.players.some((other) => other.name.toLowerCase() === name.toLowerCase())) {
        return fail('That name is taken in this room');
      }
      leave();
      seat(target, name);
      sendRoom(room);
      return { success: true, pin: room.pin, token: player.token };
    });

    // Reclaim a seat after a refresh or a dropped connection.
    on('rejoinRoom', (pin, token) => {
      const target = rooms.get(pin);
      const seated = target?.players.find((other) => other.token === token);
      if (!seated) return fail('That game is no longer available');
      if (player !== seated) leave();
      if (seated.socketId && seated.socketId !== socket.id) {
        io.to(seated.socketId).emit('replaced');
        io.in(seated.socketId).socketsLeave(target.id);
      }
      clearTimeout(seated.removalTimer);
      room = target;
      player = seated;
      player.socketId = socket.id;
      socket.join(room.id);
      sendRoom(room);
    });

    on('leaveRoom', leave);

    on('toggleReady', () => {
      if (!isSeated() || room.gameState !== 'waiting') return;
      player.isReady = !player.isReady;
      sendRoom(room);
    });

    on('startGame', () => {
      if (!isSeated() || room.hostId !== player.id) return fail('Only the host can start the game');
      if (room.gameState !== 'waiting') return fail('The game has already started');
      if (room.players.length < 2) return fail('Need at least 2 players to start');
      if (!room.players.every((other) => other.isReady || other.id === room.hostId)) {
        return fail('Not all players are ready');
      }
      room.bag = createBag();
      room.gameState = 'playing';
      const count = startingTiles(room.players.length);
      room.players.forEach((other) => deal(room, other, count));
      sendRoom(room);
    });

    on('updateBoard', (boardTiles) => {
      if (!isPlaying()) return fail('No game in progress');
      const board = sanitizeBoard(player.tiles, boardTiles);
      if (!board) return fail('Invalid board');
      player.boardTiles = board;
      sendRoom(room, player);
    });

    on('peel', () => {
      if (!isPlaying()) return fail('No game in progress');
      // Normal when someone else's peel lands first: a new tile is on its way.
      if (handTiles(player).length > 0) return { success: false };
      if (!isBoardComplete(player.boardTiles, isWord)) return fail('Your board is not valid yet');

      if (room.bag.length < room.players.length) {
        finish(room, player, 'finished');
      } else {
        room.players.forEach((other) => deal(room, other, 1));
        io.to(room.id).emit('peelCalled', { callerName: player.name });
      }
      sendRoom(room);
    });

    on('dump', (tileId) => {
      if (!isPlaying()) return fail('No game in progress');
      const tile = player.tiles.find((other) => other.id === tileId);
      if (!tile) return fail('Tile not found');
      if (room.bag.length < DUMP_DRAW) return fail('Not enough tiles left in the bag to dump');

      player.tiles = player.tiles.filter((other) => other !== tile);
      player.boardTiles = player.boardTiles.filter((other) => other.id !== tileId);
      // Draw first so the dumped tile can't come straight back.
      deal(room, player, DUMP_DRAW);
      room.bag.push(tile.letter);
      shuffle(room.bag);
      io.to(room.id).emit('playerDumped', { playerName: player.name });
      sendRoom(room);
    });

    on('kickPlayer', (targetId) => {
      if (!isSeated() || room.hostId !== player.id) return fail('Only the host can kick players');
      if (room.gameState !== 'waiting') return fail('Cannot kick players during a game');
      const target = room.players.find((other) => other.id === targetId);
      if (!target) return fail('Player not found');
      if (target === player) return fail('You cannot kick yourself');

      if (target.socketId) {
        io.to(target.socketId).emit('kicked');
        io.in(target.socketId).socketsLeave(room.id);
        target.socketId = null;
      }
      removePlayer(room, target);
    });

    socket.on('disconnect', () => {
      if (!isSeated()) return;
      const [leftRoom, leftPlayer] = [room, player];
      leftPlayer.socketId = null;
      // Hold the seat briefly: most disconnects are refreshes or network blips.
      leftPlayer.removalTimer = setTimeout(
        () => removePlayer(leftRoom, leftPlayer),
        reconnectGraceMs
      );
      sendRoom(leftRoom);
    });
  });

  return { rooms };
}

module.exports = { registerGameServer };
