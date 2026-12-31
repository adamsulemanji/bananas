// Room state and every action on it. A room is plain JSON and nothing here does
// any I/O, so the same code runs in the local server and on Lambda.
//
// Actions change `room` in place, return the reply for the caller, and push
// anything everyone should be told onto `notices`.
const { randomUUID } = require('crypto');
const { DUMP_DRAW, createBag, isBoardComplete, sanitizeBoard, shuffle, startingTiles } =
  require('./rules');

const MAX_PLAYERS = 8;
const OK = { success: true };
const fail = (error) => ({ success: false, error });

const cleanName = (name) => (typeof name === 'string' ? name.trim().slice(0, 20) : '');

const handTiles = (player) => {
  const onBoard = new Set(player.boardTiles.map((tile) => tile.id));
  return player.tiles.filter((tile) => !onBoard.has(tile.id));
};

function newRoom(pin) {
  return {
    id: randomUUID(),
    pin,
    hostId: null,
    gameState: 'waiting', // waiting, playing, finished
    winner: null,
    bag: [],
    nextTileId: 1,
    round: 0,
    players: [],
  };
}

function deal(room, player, count) {
  for (let i = 0; i < count && room.bag.length > 0; i++) {
    player.tiles.push({ id: `t${room.nextTileId++}`, letter: room.bag.pop() });
  }
}

function finish(room, winner, reason) {
  room.gameState = 'finished';
  room.winner = { id: winner.id, name: winner.name, reason };
  if (reason === 'forfeit') return; // nobody was beaten
  for (const player of room.players) {
    player.wins += player === winner ? 1 : 0;
    player.streak = player === winner ? player.streak + 1 : 0;
  }
}

// Players have a stable id. Their connection changes whenever they refresh, so
// it is only used for delivery; `token` is the secret that reclaims a seat.
function addPlayer(room, rawName, conn) {
  const name = cleanName(rawName);
  if (!name) return fail('Please enter your name');
  if (room.gameState !== 'waiting') return fail('Game already in progress');
  if (room.players.length >= MAX_PLAYERS) return fail('Room is full (max 8 players)');
  if (room.players.some((other) => other.name.toLowerCase() === name.toLowerCase())) {
    return fail('That name is taken in this room');
  }
  const player = {
    id: randomUUID(),
    token: randomUUID(),
    conn,
    goneAt: null,
    name,
    isReady: false,
    tiles: [],
    boardTiles: [],
    boardSeq: 0,
    wins: 0,
    streak: 0,
  };
  room.players.push(player);
  room.hostId ??= player.id;
  return { success: true, pin: room.pin, token: player.token, playerId: player.id };
}

function removePlayer(room, player, notices) {
  room.players = room.players.filter((other) => other !== player);
  if (room.players.length === 0) return;
  if (room.hostId === player.id) {
    room.hostId = (room.players.find((other) => other.conn) ?? room.players[0]).id;
  }
  if (room.gameState === 'playing') {
    // Their tiles go back in the bag so everyone else can still draw them.
    room.bag.push(...player.tiles.map((tile) => tile.letter));
    shuffle(room.bag);
    if (room.players.length === 1) finish(room, room.players[0], 'forfeit');
  }
  notices.push({ event: 'playerLeft', data: { playerName: player.name } });
}

// Seats are held for a while after a disconnect: most are refreshes or blips.
function markGone(player, now) {
  player.conn = null;
  player.goneAt = now;
}

function removeExpired(room, now, graceMs, notices) {
  for (const player of [...room.players]) {
    if (!player.conn && now - player.goneAt >= graceMs) removePlayer(room, player, notices);
  }
}

// Messages can overtake each other, so an older layout never replaces a newer one.
function setBoard(player, boardTiles, seq) {
  const board = sanitizeBoard(player.tiles, boardTiles);
  if (!board || !Number.isFinite(seq)) return fail('Invalid board');
  if (seq > player.boardSeq) {
    player.boardSeq = seq;
    player.boardTiles = board;
  }
  return OK;
}

const whilePlaying =
  (action) =>
  (context, ...args) =>
    context.room.gameState === 'playing'
      ? action(context, ...args)
      : fail('No game in progress');

// Everything a seated player can do. `context` is { room, player, notices, isWord, now }.
const actions = {
  // Does nothing itself; loading the room is what clears out expired players.
  refresh: () => OK,

  leaveRoom({ room, player, notices }) {
    removePlayer(room, player, notices);
    return OK;
  },

  toggleReady({ room, player }) {
    if (room.gameState === 'waiting') player.isReady = !player.isReady;
    return OK;
  },

  startGame({ room, player }) {
    if (room.hostId !== player.id) return fail('Only the host can start the game');
    if (room.gameState !== 'waiting') return fail('The game has already started');
    if (room.players.length < 2) return fail('Need at least 2 players to start');
    if (!room.players.every((other) => other.isReady || other.id === room.hostId)) {
      return fail('Not all players are ready');
    }
    room.bag = createBag();
    room.gameState = 'playing';
    room.round++;
    const count = startingTiles(room.players.length);
    room.players.forEach((other) => deal(room, other, count));
    return OK;
  },

  // The first player to ask takes the room back to the lobby, with the same
  // people and scores. Everyone else follows when they're done looking.
  playAgain({ room, player }) {
    if (room.gameState === 'playing') return fail('The game is still going');
    if (room.gameState === 'finished') {
      room.gameState = 'waiting';
      room.winner = null;
      room.bag = [];
      for (const other of room.players) {
        other.isReady = false;
        other.tiles = [];
        other.boardTiles = [];
      }
    }
    player.isReady = true;
    return OK;
  },

  kickPlayer({ room, player, notices }, targetId) {
    if (room.hostId !== player.id) return fail('Only the host can kick players');
    if (room.gameState !== 'waiting') return fail('Cannot kick players during a game');
    const target = room.players.find((other) => other.id === targetId);
    if (!target) return fail('Player not found');
    if (target === player) return fail('You cannot kick yourself');
    removePlayer(room, target, notices);
    return OK;
  },

  updateBoard: whilePlaying(({ player }, boardTiles, seq) => setBoard(player, boardTiles, seq)),

  // Carries the board with it, in case the last updateBoard hasn't arrived yet.
  peel: whilePlaying(({ room, player, notices, isWord }, boardTiles, seq) => {
    const updated = setBoard(player, boardTiles, seq);
    if (!updated.success) return updated;
    // Normal when someone else's peel lands first: a new tile is on its way.
    if (handTiles(player).length > 0) return { success: false };
    if (!isBoardComplete(player.boardTiles, isWord)) return fail('Your board is not valid yet');

    if (room.bag.length < room.players.length) {
      finish(room, player, 'finished');
    } else {
      room.players.forEach((other) => deal(room, other, 1));
      notices.push({ event: 'peelCalled', data: { callerName: player.name } });
    }
    return OK;
  }),

  dump: whilePlaying(({ room, player, notices }, tileId) => {
    const tile = player.tiles.find((other) => other.id === tileId);
    if (!tile) return fail('Tile not found');
    if (room.bag.length < DUMP_DRAW) return fail('Not enough tiles left in the bag to dump');

    player.tiles = player.tiles.filter((other) => other !== tile);
    player.boardTiles = player.boardTiles.filter((other) => other.id !== tileId);
    // Draw first so the dumped tile can't come straight back.
    deal(room, player, DUMP_DRAW);
    room.bag.push(tile.letter);
    shuffle(room.bag);
    notices.push({ event: 'playerDumped', data: { playerName: player.name } });
    return OK;
  }),
};

// While a game is on, opponents' letters are never sent, only counts. Once it's
// over everyone gets to see everyone's board. The bag is always secret.
function roomView(room, viewer) {
  return {
    id: room.id,
    pin: room.pin,
    you: viewer.id,
    round: room.round,
    gameState: room.gameState,
    winner: room.winner,
    remainingTiles: room.bag.length,
    players: room.players.map((player) => {
      const hand = handTiles(player);
      const isVisible = player.id === viewer.id || room.gameState === 'finished';
      return {
        id: player.id,
        name: player.name,
        isHost: player.id === room.hostId,
        isReady: player.isReady,
        wins: player.wins,
        streak: player.streak,
        isConnected: player.conn !== null,
        handSize: hand.length,
        boardSize: player.boardTiles.length,
        tiles: isVisible ? hand : [],
        boardTiles: isVisible ? player.boardTiles : [],
      };
    }),
  };
}

module.exports = { actions, addPlayer, fail, markGone, newRoom, removeExpired, roomView };
