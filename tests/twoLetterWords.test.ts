import { describe, expect, it } from 'vitest';
import rules from '../server/rules.js';
import { areAllTilesConnected, extractWordsFromBoard, isBoxed } from '@/utils/wordExtraction';

const anyWord = () => true;
// Draw a board with spaces for gaps, anywhere on the 25x25 grid.
const board = (rows: string[], top = 0, left = 0) =>
  rows.flatMap((line, row) =>
    [...line].flatMap((content, col) =>
      content === ' '
        ? []
        : [{ id: `${row}-${col}`, content, position: `cell-${(top + row) * 25 + left + col}` }]
    )
  );
const server = (tiles: ReturnType<typeof board>) => rules.isBoardComplete(tiles, anyWord);
const client = (tiles: ReturnType<typeof board>) =>
  areAllTilesConnected(tiles) &&
  extractWordsFromBoard(tiles).every((w) => w.word.length > 2 || isBoxed(w, tiles));

describe('two-letter words', () => {
  it.each([
    ['alone, across', ['AT'], false],
    ['alone, down', ['A', 'T'], false],
    ['hanging off a longer word', ['CAT', 'O  '], false],
    ['in a box', ['AT', 'TO'], true],
    ['made by stacking longer words', ['CATS ', ' TOES'], true],
    ['a box under a longer word', ['CAT', 'OX '], true],
    ['L shape', ['AT', 'T '], false],
    ['longer words need no box', ['CAT'], true],
  ])('%s', (_name, rows, allowed) => {
    // every corner of the grid, where neighbours could wrap to another row
    for (const top of [0, 25 - rows.length]) {
      for (const left of [0, 25 - rows[0].length]) {
        expect(server(board(rows, top, left))).toBe(allowed);
        expect(client(board(rows, top, left))).toBe(allowed);
      }
    }
  });

  it('is judged the same by the browser and the server', () => {
    let allowed = 0;
    for (let i = 0; i < 4000; i++) {
      const rows = Array.from({ length: 4 }, () =>
        Array.from({ length: 4 }, () => (Math.random() < 0.7 ? 'A' : ' ')).join('')
      );
      const tiles = board(rows, i % 2 ? 21 : 0, i % 3 ? 21 : 0);
      if (tiles.length < 2) continue;
      expect(server(tiles), rows.join('/')).toBe(client(tiles));
      allowed += Number(server(tiles));
    }
    expect(allowed).toBeGreaterThan(100);
  });
});
