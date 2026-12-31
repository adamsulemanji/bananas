import { describe, expect, it } from 'vitest';
import {
  getCellCoordinates,
  getCellIdFromCoordinates as cell,
  growArea,
  OPENING_AREA,
} from '@/utils/gridUtils';

describe('a growing board', () => {
  it('gives every cell its own name that reads back the same', () => {
    const names = new Set<string>();
    for (let row = -50; row <= 74; row++) {
      for (let col = -50; col <= 74; col++) {
        names.add(cell(row, col));
        expect(getCellCoordinates(cell(row, col))).toEqual([row, col]);
      }
    }
    expect(names.size).toBe(125 * 125);
  });

  it('stays put while there is room', () => {
    expect(growArea(OPENING_AREA, [cell(3, 3), cell(21, 21)])).toBe(OPENING_AREA);
    expect(growArea(OPENING_AREA, [], cell(0, 24))).toBe(OPENING_AREA);
  });

  it('grows only on the side that is running out', () => {
    expect(growArea(OPENING_AREA, [cell(10, 22)])).toEqual({ top: 0, left: 0, rows: 25, cols: 30 });
    expect(growArea(OPENING_AREA, [cell(2, 10)])).toEqual({ top: -5, left: 0, rows: 30, cols: 25 });
    expect(growArea(OPENING_AREA, [], cell(10, -1))).toEqual({ top: 0, left: -5, rows: 25, cols: 30 });
  });

  it('stops at the far limits', () => {
    const area = growArea(OPENING_AREA, [cell(-50, -50), cell(74, 74)]);
    expect(area).toEqual({ top: -50, left: -50, rows: 125, cols: 125 });
    expect(growArea(area, [cell(-50, -50), cell(74, 74)])).toBe(area);
  });
});
