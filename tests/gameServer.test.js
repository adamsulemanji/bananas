import { createServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import localServer from '../server/localServer.js';
import memoryStore from '../server/memoryStore.js';
import rules from '../server/rules.js';

const GRACE = 150;
let http, game, store, clients;

beforeEach(async () => {
  http = createServer();
  store = memoryStore.createMemoryStore();
  // Any two-plus letter run counts as a word, so boards are easy to build.
  game = localServer.attachGameServer(http, { store, isWord: () => true, graceMs: GRACE });
  await new Promise((resolve) => http.listen(0, resolve));
  clients = [];
});
afterEach(() => {
  game.close();
  http.close();
});

async function player() {
  const ws = new WebSocket(`ws://localhost:${http.address().port}/ws`);
  let nextId = 1;
  const pending = new Map();
  const client = {
    ws,
    room: null,
    events: [],
    seq: 0,
    call: (event, ...args) =>
      new Promise((resolve) => {
        pending.set(nextId, resolve);
        ws.send(JSON.stringify({ id: nextId++, event, args }));
      }),
    board: (tiles) => client.call('updateBoard', tiles, ++client.seq),
    peel: (tiles) => client.call('peel', tiles, ++client.seq),
    get me() {
      return this.room.players.find((p) => p.id === this.room.you);
    },
  };
  ws.on('message', (raw) => {
    const message = JSON.parse(raw);
    if (message.event === 'roomUpdate') {
      if (!client.room || message.data.version >= client.room.version) client.room = message.data;
    } else if (message.event) client.events.push(message.event);
    else pending.get(message.reply)?.(message.result);
  });
  clients.push(client);
  await new Promise((resolve) => ws.on('open', resolve));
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
const fullSet = rules.createBag().sort().join('');
const stored = async (pin) => (await store.getRoom(pin)).room;
async function rig(pin, change) {
  const { room, version } = await store.getRoom(pin);
  change(room);
  await store.saveRoom(pin, room, version);
}
async function expectAllTilesAccountedFor(pin) {
  const room = await stored(pin);
  const held = room.players.flatMap((p) => p.tiles);
  expect([...room.bag, ...held.map((t) => t.letter)].sort().join('')).toBe(fullSet);
  expect(new Set(held.map((t) => t.id)).size).toBe(held.length);
}

describe('shared bag', () => {
  it('deals from one bag and conserves every letter through dumps and peels', async () => {
    const [host, guest] = await startGame();
    expect(host.room.remainingTiles).toBe(144 - 42);
    for (let i = 0; i < 5; i++) await guest.call('dump', guest.me.tiles[0].id);
    expect(guest.me.handSize).toBe(31);
    await vi.waitFor(() => expect(host.room.remainingTiles).toBe(144 - 52));

    expect(await host.peel(rowOf(host.me.tiles))).toEqual({ success: true });
    await vi.waitFor(() => expect(guest.me.handSize).toBe(32));
    expect(host.me.handSize).toBe(1);
    expect(host.room.remainingTiles).toBe(144 - 54);
    await expectAllTilesAccountedFor(host.pin);
  });

  it('never deals a tile twice when everyone dumps and peels at once', async () => {
    const players = await startGame(4);
    await Promise.all(
      players.flatMap((p, i) =>
        i < 2 ? [p.peel(rowOf(p.me.tiles))] : p.me.tiles.slice(0, 3).map((t) => p.call('dump', t.id))
      )
    );
    await expectAllTilesAccountedFor(players[0].pin);
    // Whichever peel lands first hands the other player a tile, so only one counts.
    expect((await stored(players[0].pin)).bag).toHaveLength(144 - 84 - 4 - 12);
  });

  it('hides opponents letters but shows live counts', async () => {
    const [host, guest] = await startGame();
    await guest.board(rowOf(guest.me.tiles.slice(0, 4)));
    await vi.waitFor(() => {
      const seen = host.room.players.find((p) => p.name === 'Guest0');
      expect(seen).toMatchObject({ handSize: 17, boardSize: 4, tiles: [], boardTiles: [] });
    });
  });

  it('dumps a tile that is on the board', async () => {
    const [host] = await startGame();
    const [tile] = host.me.tiles;
    await host.board(rowOf([tile]));
    expect(await host.call('dump', tile.id)).toEqual({ success: true });
    expect(host.me).toMatchObject({ handSize: 23, boardSize: 0 });
  });

  it('refuses dumps once the bag is nearly empty, and peeling then wins', async () => {
    const [host, guest] = await startGame();
    await rig(host.pin, (room) => (room.bag.length = 1));
    expect((await host.call('dump', host.me.tiles[0].id)).success).toBe(false);
    await host.peel(rowOf(host.me.tiles));
    await vi.waitFor(() => expect(guest.room.winner).toMatchObject({ name: 'Host' }));
    expect(guest.room.gameState).toBe('finished');
  });
});

describe('cheating and bad input', () => {
  it('rejects peels with tiles in hand or a disconnected board', async () => {
    const [host] = await startGame();
    expect((await host.peel([])).success).toBe(false);
    const board = rowOf(host.me.tiles);
    board[20].position = 'cell-600';
    expect((await host.peel(board)).error).toMatch(/not valid/);
  });

  it('ignores forged, duplicated and stacked tiles', async () => {
    const [host] = await startGame();
    const [a, b] = host.me.tiles;
    await host.board([
      { id: a.id, position: 'cell-0', content: 'Z' },
      { id: a.id, position: 'cell-1' },
      { id: b.id, position: 'cell-0' },
      { id: 'fake', position: 'cell-2' },
      { id: b.id, position: 'cell-9999' },
      null,
    ]);
    expect((await stored(host.pin)).players[0].boardTiles).toEqual([
      { id: a.id, content: a.letter, position: 'cell-0' },
    ]);
  });

  it('ignores a board that arrives after a newer one', async () => {
    const [host] = await startGame();
    const [a, b] = host.me.tiles;
    await host.call('updateBoard', rowOf([a, b]), 5);
    await host.call('updateBoard', rowOf([a]), 4);
    expect((await stored(host.pin)).players[0].boardTiles).toHaveLength(2);
  });

  it('survives malformed messages', async () => {
    const [host] = await startGame();
    ['', 'nope', 'null', '[]', '{"event":"constructor"}', '{"event":"peel","args":7}'].forEach((m) =>
      host.ws.send(m)
    );
    for (const event of ['createRoom', 'joinRoom', 'rejoinRoom', 'dump', 'kickPlayer', 'toString']) {
      const other = await player();
      expect((await other.call(event, { odd: true })).success).toBe(false);
    }
    expect((await host.call('updateBoard', { length: 3 }, 1)).success).toBe(false);
    expect((await host.call('refresh')).success).toBe(true);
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
    await expectAllTilesAccountedFor(host.pin);
  });

  it('ends the game when only one player is left, and forgets empty rooms', async () => {
    const [host, guest] = await startGame();
    await guest.call('leaveRoom');
    await vi.waitFor(() => expect(host.room.winner).toMatchObject({ reason: 'forfeit' }));
    await host.call('leaveRoom');
    expect(store.pins()).toEqual([]);
  });

  it('restores hand and board after a reconnect', async () => {
    const [host, guest] = await startGame();
    await guest.board(rowOf(guest.me.tiles.slice(0, 5)));
    guest.ws.close();
    await vi.waitFor(() => expect(host.room.players.some((p) => !p.isConnected)).toBe(true));
    const back = await player();
    expect(await back.call('rejoinRoom', host.pin, guest.token)).toEqual({ success: true });
    expect(back.me).toMatchObject({ name: 'Guest0', handSize: 16, boardSize: 5 });
    await new Promise((resolve) => setTimeout(resolve, GRACE + 50));
    await host.call('refresh');
    expect(host.room.players).toHaveLength(2);
  });

  it('hands a seat to the newest tab', async () => {
    const [host, guest] = await startGame();
    const tab = await player();
    await tab.call('rejoinRoom', host.pin, guest.token);
    await vi.waitFor(() => expect(guest.events).toContain('replaced'));
    expect((await guest.call('dump', tab.me.tiles[0].id)).success).toBe(false);
    guest.ws.close();
    expect((await tab.call('dump', tab.me.tiles[0].id)).success).toBe(true);
  });

  it('drops a player who never comes back', async () => {
    const [host, guest] = await startGame();
    guest.ws.close();
    await vi.waitFor(() => expect(host.room.players.some((p) => !p.isConnected)).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, GRACE + 20));
    await host.call('refresh');
    expect(host.room.gameState).toBe('finished');
  });

  it('kicks a player from the lobby', async () => {
    const [host, guest] = [await player(), await player()];
    const { pin } = await host.call('createRoom', 'Host');
    await guest.call('joinRoom', pin, 'Guest');
    await vi.waitFor(() => expect(host.room.players).toHaveLength(2));
    await host.call('kickPlayer', host.room.players[1].id);
    await vi.waitFor(() => expect(guest.events).toContain('kicked'));
    expect(host.room.players).toHaveLength(1);
    expect((await guest.call('toggleReady')).success).toBe(false);
  });
});

describe('board rules', () => {
  const isWord = rules.loadDictionary();
  const word = (text, start, step) =>
    text.split('').map((content, i) => ({ content, position: `cell-${start + i * step}` }));

  it('looks words up in the real dictionary', () => {
    for (const good of ['AA', 'CAT', 'BANANA', 'zyzzyvas']) expect(isWord(good)).toBe(true);
    for (const bad of ['QQ', 'CATZ', 'ZZZZZZ', 'A']) expect(isWord(bad)).toBe(false);
  });

  it('accepts a crossword, and does not join words from one row to the next', () => {
    expect(rules.isBoardComplete([...word('CAT', 0, 1), ...word('OW', 25, 25)], isWord)).toBe(true);
    expect(rules.isBoardComplete([...word('CAT', 0, 1), ...word('XQ', 25, 25)], isWord)).toBe(false);
    expect(rules.isBoardComplete(word('CAT', 23, 1), isWord)).toBe(false);
  });

  it('keeps tiles placed beyond the opening square, within reason', () => {
    const place = (position) =>
      rules.sanitizeBoard([{ id: 'a', letter: 'A' }], [{ id: 'a', position }])[0]?.position;
    for (const good of ['cell-0', 'cell-624', 'cell-0,25', 'cell--1,3', 'cell--50,74']) {
      expect(place(good)).toBe(good);
    }
    expect(place('cell-0,1')).toBe('cell-1'); // one name per cell
    for (const bad of ['cell-625', 'cell-75,0', 'cell-0,-51', 'cell-1,', 'cell-', 'cell-1,2,3']) {
      expect(place(bad)).toBeUndefined();
    }
  });
});

describe('rematch', () => {
  it('keeps the room and scores, and shows boards only once the game is over', async () => {
    const [host, guest] = await startGame();
    const winOnce = async () => {
      await rig(host.pin, (room) => (room.bag = []));
      const all = [...host.me.tiles, ...host.me.boardTiles];
      expect(host.room.players.find((p) => p.id !== host.room.you).tiles).toEqual([]);
      expect(await host.peel(rowOf(all))).toEqual({ success: true });
      await vi.waitFor(() => expect(guest.room.gameState).toBe('finished'));
    };
    await winOnce();
    expect(guest.room.players[0].boardTiles).toHaveLength(21);
    expect(guest.room.players[0]).toMatchObject({ wins: 1, streak: 1 });

    expect(await guest.call('playAgain')).toEqual({ success: true });
    await vi.waitFor(() => expect(host.room.gameState).toBe('waiting'));
    expect(await host.call('startGame')).toEqual({ success: true });
    await vi.waitFor(() => expect(guest.room.gameState).toBe('playing'));
    expect(guest.room.round).toBe(2);
    expect(guest.me.handSize).toBe(21);
    await expectAllTilesAccountedFor(host.pin);
    expect((await guest.call('playAgain')).success).toBe(false); // not mid-game

    await winOnce();
    expect(guest.room.players[0]).toMatchObject({ wins: 2, streak: 2 });
  });

  it('waits for players who are still looking at the boards', async () => {
    const [host, guest] = await startGame();
    await rig(host.pin, (room) => (room.bag = []));
    await host.peel(rowOf(host.me.tiles));
    await host.call('playAgain');
    expect((await host.call('startGame')).success).toBe(false);
    await guest.call('playAgain');
    expect(await host.call('startGame')).toEqual({ success: true });
  });
});
