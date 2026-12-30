import { createServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import gameServer from '../server/gameServer.js';
import rules from '../server/rules.js';

const GRACE = 150;
let http, io, rooms, url, clients;

beforeEach(async () => {
  http = createServer();
  io = new Server(http);
  // Any two-plus letter run counts as a word, so boards are easy to build.
  ({ rooms } = gameServer.registerGameServer(io, { isWord: () => true, reconnectGraceMs: GRACE }));
  await new Promise((resolve) => http.listen(0, resolve));
  url = `http://localhost:${http.address().port}`;
  clients = [];
});
afterEach(async () => {
  clients.forEach((client) => client.socket.disconnect());
  await io.close();
});

async function player() {
  const socket = connect(url, { transports: ['websocket'], forceNew: true });
  const client = {
    socket,
    room: null,
    call: (...args) => socket.timeout(1000).emitWithAck(...args),
    get me() {
      return this.room.players.find((p) => p.id === this.room.you);
    },
  };
  socket.on('roomUpdate', (room) => (client.room = room));
  clients.push(client);
  await new Promise((resolve) => socket.on('connect', resolve));
  return client;
}

async function startGame(count = 2) {
  const [host, ...guests] = await Promise.all(Array.from({ length: count }, player));
  const { pin, token } = await host.call('createRoom', 'Host');
  Object.assign(host, { pin, token });
  for (const [i, guest] of guests.entries()) {
    Object.assign(guest, await guest.call('joinRoom', pin, `Guest${i}`));
    await guest.call('toggleReady');
  }
  expect(await host.call('startGame')).toEqual({ success: true });
  await vi.waitFor(() => guests.forEach((g) => expect(g.room.gameState).toBe('playing')));
  return [host, ...guests];
}

const rowOf = (tiles) => tiles.map((tile, i) => ({ id: tile.id, position: `cell-${i}` }));
const allLetters = (pin) => {
  const room = rooms.get(pin);
  return [...room.bag, ...room.players.flatMap((p) => p.tiles.map((t) => t.letter))].sort().join('');
};
const fullSet = rules.createBag().sort().join('');

describe('shared bag', () => {
  it('deals from one bag and conserves every letter through dumps and peels', async () => {
    const [host, guest] = await startGame();
    expect(host.room.remainingTiles).toBe(144 - 42);
    for (let i = 0; i < 5; i++) await guest.call('dump', guest.me.tiles[0].id);
    expect(guest.me.handSize).toBe(31);
    await vi.waitFor(() => expect(host.room.remainingTiles).toBe(144 - 52));

    // Only 21 tiles fit in one 25-wide row, so the host is the one to peel.
    await host.call('updateBoard', rowOf(host.me.tiles));
    expect(await host.call('peel')).toEqual({ success: true });
    await vi.waitFor(() => expect(guest.me.handSize).toBe(32));
    expect(host.me.handSize).toBe(1);
    expect(host.room.remainingTiles).toBe(144 - 54);
    expect(allLetters(host.pin)).toBe(fullSet);
  });

  it('hides opponents letters but shows live counts', async () => {
    const [host, guest] = await startGame();
    await guest.call('updateBoard', rowOf(guest.me.tiles.slice(0, 4)));
    await vi.waitFor(() => {
      const seen = host.room.players.find((p) => p.name === 'Guest0');
      expect(seen).toMatchObject({ handSize: 17, boardSize: 4, tiles: [], boardTiles: [] });
    });
  });

  it('dumps a tile that is on the board', async () => {
    const [host] = await startGame();
    const [tile] = host.me.tiles;
    await host.call('updateBoard', rowOf([tile]));
    expect(await host.call('dump', tile.id)).toEqual({ success: true });
    expect(host.me).toMatchObject({ handSize: 23, boardSize: 0 });
  });

  it('refuses dumps once the bag is nearly empty, and peeling then wins', async () => {
    const [host, guest] = await startGame();
    rooms.get(host.pin).bag.length = 1;
    expect((await host.call('dump', host.me.tiles[0].id)).success).toBe(false);
    await host.call('updateBoard', rowOf(host.me.tiles));
    await host.call('peel');
    await vi.waitFor(() => expect(guest.room.winner).toMatchObject({ name: 'Host' }));
    expect(guest.room.gameState).toBe('finished');
  });
});

describe('cheating and bad input', () => {
  it('rejects peels with tiles in hand or a disconnected board', async () => {
    const [host] = await startGame();
    expect((await host.call('peel')).success).toBe(false);
    const board = rowOf(host.me.tiles);
    board[20].position = 'cell-600';
    await host.call('updateBoard', board);
    expect((await host.call('peel')).error).toMatch(/not valid/);
  });

  it('ignores forged, duplicated and stacked tiles', async () => {
    const [host] = await startGame();
    const [a, b] = host.me.tiles;
    await host.call('updateBoard', [
      { id: a.id, position: 'cell-0', content: 'Z' },
      { id: a.id, position: 'cell-1' },
      { id: b.id, position: 'cell-0' },
      { id: 'fake', position: 'cell-2' },
      { id: b.id, position: 'cell-9999' },
      null,
    ]);
    expect(rooms.get(host.pin).players[0].boardTiles).toEqual([
      { id: a.id, content: a.letter, position: 'cell-0' },
    ]);
  });

  it('survives malformed messages', async () => {
    const [host] = await startGame();
    const events = ['createRoom', 'joinRoom', 'rejoinRoom', 'startGame', 'peel', 'dump', 'kickPlayer'];
    events.slice(1).forEach((event) => host.socket.emit(event));
    host.socket.emit('updateBoard', null);
    host.socket.emit('updateBoard', { length: 3 });
    expect((await host.call('updateBoard', 'nope')).success).toBe(false);
  });
});

describe('joining and leaving', () => {
  it('rejects duplicate names and solo starts', async () => {
    const [host, guest] = [await player(), await player()];
    const { pin } = await host.call('createRoom', 'Sam');
    expect((await host.call('startGame')).success).toBe(false);
    expect((await guest.call('joinRoom', pin, ' sam ')).error).toMatch(/taken/);
  });

  it('returns a leaver’s tiles to the bag and hands over the host', async () => {
    const [host, guest] = await startGame(3);
    await host.call('leaveRoom');
    await vi.waitFor(() => expect(guest.room.players).toHaveLength(2));
    expect(guest.room.remainingTiles).toBe(144 - 42);
    expect(guest.me.isHost).toBe(true);
    expect(allLetters(host.pin)).toBe(fullSet);
  });

  it('ends the game when only one player is left', async () => {
    const [host, guest] = await startGame();
    await guest.call('leaveRoom');
    await vi.waitFor(() => expect(host.room.winner).toMatchObject({ reason: 'forfeit' }));
  });

  it('restores hand and board after a reconnect', async () => {
    const [host, guest] = await startGame();
    await guest.call('updateBoard', rowOf(guest.me.tiles.slice(0, 5)));
    guest.socket.disconnect();
    await vi.waitFor(() =>
      expect(host.room.players.some((p) => !p.isConnected)).toBe(true)
    );
    const back = await player();
    expect(await back.call('rejoinRoom', host.pin, guest.token)).toEqual({ success: true });
    expect(back.me).toMatchObject({ name: 'Guest0', handSize: 16, boardSize: 5 });
    await new Promise((resolve) => setTimeout(resolve, GRACE + 50));
    expect(host.room.players).toHaveLength(2);
  });

  it('drops a player who never comes back', async () => {
    const [host, guest] = await startGame();
    guest.socket.disconnect();
    await vi.waitFor(() => expect(host.room.gameState).toBe('finished'));
  });

  it('kicks a player from the lobby', async () => {
    const [host, guest] = [await player(), await player()];
    const { pin } = await host.call('createRoom', 'Host');
    await guest.call('joinRoom', pin, 'Guest');
    const kicked = new Promise((resolve) => guest.socket.on('kicked', resolve));
    await vi.waitFor(() => expect(host.room.players).toHaveLength(2));
    await host.call('kickPlayer', host.room.players[1].id);
    await kicked;
    await vi.waitFor(() => expect(host.room.players).toHaveLength(1));
  });
});

describe('board rules', () => {
  const isWord = rules.loadDictionary();
  const word = (text, start, step) =>
    text.split('').map((content, i) => ({ id: `${start}${i}`, content, position: `cell-${start + i * step}` }));

  it('looks words up in the real dictionary', () => {
    for (const good of ['AA', 'CAT', 'ZZZ', 'BANANA', 'zyzzyvas']) expect(isWord(good)).toBe(good !== 'ZZZ');
    for (const bad of ['QQ', 'CATZ', 'ZZZZZZ', 'A']) expect(isWord(bad)).toBe(false);
  });

  it('accepts a crossword, and does not join words across the grid edge', () => {
    expect(rules.isBoardComplete([...word('CAT', 0, 1), ...word('OW', 25, 25)], isWord)).toBe(true);
    expect(rules.isBoardComplete([...word('CAT', 0, 1), ...word('XQ', 25, 25)], isWord)).toBe(false);
    expect(rules.isBoardComplete(word('CAT', 23, 1), isWord)).toBe(false);
  });
});
