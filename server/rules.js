// Pure game rules for the multiplayer server: the bag, the deal, and what
// counts as a finished board.
const fs = require('fs');
const path = require('path');

// Boards open 25x25 and grow. Keep in sync with src/utils/config.ts.
const OPENING_SIZE = 25;
const MIN_CELL = -50;
const MAX_CELL = 74;
const GRID_SIZE = MAX_CELL - MIN_CELL + 1;
const DUMP_DRAW = 3;

const LETTER_COUNTS = {
  A: 13, B: 3, C: 3, D: 6, E: 18, F: 3, G: 4, H: 3, I: 12, J: 2, K: 2, L: 5, M: 3,
  N: 8, O: 11, P: 3, Q: 2, R: 9, S: 6, T: 9, U: 6, V: 3, W: 3, X: 2, Y: 3, Z: 2,
};

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function createBag() {
  return shuffle(
    Object.entries(LETTER_COUNTS).flatMap(([letter, count]) => Array(count).fill(letter))
  );
}

function startingTiles(playerCount) {
  if (playerCount <= 4) return 21;
  if (playerCount <= 6) return 15;
  return 11;
}

// Where a cell is on the whole board, or -1. Cells in the opening square are
// numbered, 'cell-0' to 'cell-624', and ones beyond it are 'cell-row,col'.
function cellIndex(position) {
  const match = /^cell-(?:(\d{1,3})|(-?\d{1,2}),(-?\d{1,2}))$/.exec(position);
  if (!match) return -1;
  const number = Number(match[1]);
  if (number >= OPENING_SIZE * OPENING_SIZE) return -1;
  const [row, col] = match[1]
    ? [Math.floor(number / OPENING_SIZE), number % OPENING_SIZE]
    : [Number(match[2]), Number(match[3])];
  if ([row, col].some((n) => n < MIN_CELL || n > MAX_CELL)) return -1;
  return (row - MIN_CELL) * GRID_SIZE + (col - MIN_CELL);
}

function cellId(index) {
  const row = Math.floor(index / GRID_SIZE) + MIN_CELL;
  const col = (index % GRID_SIZE) + MIN_CELL;
  const isInside = [row, col].every((n) => n >= 0 && n < OPENING_SIZE);
  return isInside ? `cell-${row * OPENING_SIZE + col}` : `cell-${row},${col}`;
}

// Keep only tiles the player really owns, one per cell, using the server's own
// record of each letter. Clients choose positions and nothing else.
function sanitizeBoard(ownedTiles, boardTiles) {
  if (!Array.isArray(boardTiles)) return null;
  const letters = new Map(ownedTiles.map((tile) => [tile.id, tile.letter]));
  const usedCells = new Set();
  const board = [];
  for (const tile of boardTiles) {
    const letter = letters.get(tile?.id);
    const index = cellIndex(tile?.position);
    if (!letter || index < 0 || usedCells.has(index)) continue;
    letters.delete(tile.id);
    usedCells.add(index);
    board.push({ id: tile.id, content: letter, position: cellId(index) });
  }
  return board;
}

// House rule: a two-letter word only counts in a box, meaning both its letters
// belong to a filled 2x2 square. `step` is 1 for across, GRID_SIZE for down.
// Keep in sync with isBoxed in src/utils/wordExtraction.ts.
function isBoxed(grid, start, step) {
  const has = (row, col) =>
    row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE && grid.has(row * GRID_SIZE + col);
  const row = Math.floor(start / GRID_SIZE);
  const col = start % GRID_SIZE;
  return [-1, 1].some((side) =>
    step === 1
      ? has(row + side, col) && has(row + side, col + 1)
      : has(row, col + side) && has(row + 1, col + side)
  );
}

// A finished board is one connected crossword of real words.
function isBoardComplete(board, isWord) {
  if (board.length < 2) return false;
  const grid = new Map(board.map((tile) => [cellIndex(tile.position), tile.content]));

  const neighbours = (index) => {
    const col = index % GRID_SIZE;
    return [
      index - GRID_SIZE,
      index + GRID_SIZE,
      col > 0 ? index - 1 : -1,
      col < GRID_SIZE - 1 ? index + 1 : -1,
    ].filter((next) => grid.has(next));
  };
  const queue = [grid.keys().next().value];
  const seen = new Set(queue);
  while (queue.length > 0) {
    for (const next of neighbours(queue.pop())) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  if (seen.size !== grid.size) return false;

  for (let line = 0; line < GRID_SIZE; line++) {
    for (const [first, step] of [[line * GRID_SIZE, 1], [line, GRID_SIZE]]) {
      let word = '';
      // One past the end, so a word touching the edge is checked too
      for (let i = 0; i <= GRID_SIZE; i++) {
        const letter = i < GRID_SIZE ? grid.get(first + i * step) : undefined;
        if (letter) {
          word += letter;
          continue;
        }
        if (word.length > 1 && !isWord(word)) return false;
        if (word.length === 2 && !isBoxed(grid, first + (i - 2) * step, step)) return false;
        word = '';
      }
    }
  }
  return true;
}

// Binary search over the raw (sorted) word file. Building a Set of 170k strings
// would cost several times the memory, and the production box is tiny.
function loadDictionary(file = path.join(__dirname, '..', 'public', 'words.txt')) {
  const data = fs.readFileSync(file);
  return (word) => {
    const target = word.toLowerCase();
    let low = 0;
    let high = data.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      const start = mid === 0 ? 0 : data.lastIndexOf(10, mid - 1) + 1;
      const newline = data.indexOf(10, mid);
      const end = newline === -1 ? data.length : newline;
      const candidate = data.toString('latin1', start, end).trim();
      if (candidate === target) return true;
      if (candidate < target) low = end + 1;
      else high = start;
    }
    return false;
  };
}

module.exports = {
  DUMP_DRAW,
  createBag,
  isBoardComplete,
  loadDictionary,
  sanitizeBoard,
  shuffle,
  startingTiles,
};
