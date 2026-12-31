import { describe, expect, it } from 'vitest';
import {
  applyDrop,
  applyTranspose,
  Placement,
  reconcile,
  restoreLayout,
  typeLetter,
} from '@/utils/placement';

const at = (row: number, col: number) => `cell-${row * 25 + col}`;
const tile = (id: string, row: number, col: number) => ({ id, content: id, position: at(row, col) });
const board = (...tiles: Placement['tiles']): Placement => ({ tiles, playerHand: [] });
const where = (p: Placement) => Object.fromEntries(p.tiles.map((t) => [t.id, t.position]));

describe('applyDrop', () => {
  it('places a hand tile, but not on top of another', () => {
    const start: Placement = { tiles: [tile('A', 0, 0)], playerHand: [{ id: 'B', letter: 'B' }] };
    expect(applyDrop(start, 'B', at(0, 0), [])).toBe(start);
    const next = applyDrop(start, 'B', at(0, 1), []);
    expect(where(next)).toEqual({ A: at(0, 0), B: at(0, 1) });
    expect(next.playerHand).toEqual([]);
  });

  it('swaps two board tiles', () => {
    const next = applyDrop(board(tile('A', 0, 0), tile('B', 3, 3)), 'A', at(3, 3), []);
    expect(where(next)).toEqual({ A: at(3, 3), B: at(0, 0) });
  });

  it('moves a group onto cells it already covers', () => {
    const start = board(tile('A', 0, 0), tile('B', 0, 1), tile('C', 0, 2));
    const next = applyDrop(start, 'A', at(0, 1), ['A', 'B', 'C']);
    expect(where(next)).toEqual({ A: at(0, 1), B: at(0, 2), C: at(0, 3) });
  });

  it('rejects a group move that hits another tile or leaves the grid', () => {
    const start = board(tile('A', 0, 23), tile('B', 0, 24), tile('X', 1, 24));
    expect(applyDrop(start, 'A', at(1, 23), ['A', 'B'])).toBe(start);
    const edge = board({ ...tile('A', 0, 0), position: 'cell-0,73' }, { ...tile('B', 0, 0), position: 'cell-0,74' });
    expect(applyDrop(edge, 'A', 'cell-0,74', ['A', 'B'])).toBe(edge);
  });

  it('returns a whole selection to the hand with its ids intact', () => {
    const start = board(tile('A', 0, 0), tile('B', 0, 1), tile('C', 5, 5));
    const next = applyDrop(start, 'A', 'tile-palette', ['A', 'B']);
    expect(next.playerHand.map((t) => t.id)).toEqual(['A', 'B']);
    expect(where(next)).toEqual({ C: at(5, 5) });
  });
});

describe('applyTranspose', () => {
  it('returns to the original layout when applied twice', () => {
    for (const len of [2, 3, 4, 5]) {
      const start = board(...'ABCDE'.slice(0, len).split('').map((id, i) => tile(id, 5, 5 + i)));
      const ids = start.tiles.map((t) => t.id);
      const once = applyTranspose(start, ids);
      expect(where(once).B).toBe(at(6, 5));
      expect(where(applyTranspose(once, ids))).toEqual(where(start));
    }
  });

  it('can turn past the bottom of the opening square', () => {
    const next = applyTranspose(board(tile('A', 24, 0), tile('B', 24, 1)), ['A', 'B']);
    expect(where(next)).toEqual({ A: 'cell-600', B: 'cell-25,0' });
  });

  it('does nothing when another tile is in the way', () => {
    const start = board(tile('A', 5, 5), tile('B', 5, 6), tile('X', 6, 5));
    expect(applyTranspose(start, ['A', 'B'])).toBe(start);
  });
});

describe('reconcile', () => {
  const local: Placement = { tiles: [tile('A', 0, 0)], playerHand: [{ id: 'B', letter: 'B' }] };

  it('adds dealt tiles without disturbing the local board', () => {
    // Server hasn't heard about A being placed yet.
    const next = reconcile(local, { tiles: ['A', 'B', 'C'].map((id) => ({ id, letter: id })) });
    expect(next.tiles).toBe(local.tiles);
    expect(next.playerHand.map((t) => t.id)).toEqual(['B', 'C']);
  });

  it('drops tiles the server took away and is a no-op when in sync', () => {
    expect(reconcile(local, { tiles: [{ id: 'B', letter: 'B' }] }).tiles).toEqual([]);
    expect(reconcile(local, { tiles: local.playerHand, boardTiles: local.tiles })).toBe(local);
  });
});

describe('typing and undo', () => {
  const start: Placement = {
    tiles: [{ id: 'a', content: 'A', position: 'cell-0' }],
    playerHand: [
      { id: 'b', letter: 'B' },
      { id: 'c', letter: 'C' },
    ],
  };

  it('places a typed letter, replacing what was there', () => {
    const next = typeLetter(start, 'cell-0', 'B')!;
    expect(next.tiles).toEqual([{ id: 'b', content: 'B', position: 'cell-0' }]);
    expect(next.playerHand.map((tile) => tile.id).sort()).toEqual(['a', 'c']);
  });

  it('types through a matching letter and refuses ones you lack', () => {
    expect(typeLetter(start, 'cell-0', 'A')).toBe(start);
    expect(typeLetter(start, 'cell-1', 'Z')).toBeNull();
  });

  it('restores a layout without losing new tiles or reviving dumped ones', () => {
    const now: Placement = {
      tiles: [{ id: 'b', content: 'B', position: 'cell-5' }],
      playerHand: [{ id: 'new', letter: 'N' }],
    };
    const next = restoreLayout(now, start.tiles);
    expect(next.tiles).toEqual([]); // 'a' has been dumped since
    expect(next.playerHand.map((tile) => tile.id).sort()).toEqual(['b', 'new']);
  });
});
