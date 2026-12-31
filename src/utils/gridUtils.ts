import { GRID_SIZE, MAX_CELL, MIN_CELL } from './config';

export { GRID_SIZE };

// Cells in the opening square are numbered, 'cell-0' to 'cell-624'. Ones beyond
// it are 'cell-row,col'. Two forms, so games saved before boards could grow
// still open.
export const getCellCoordinates = (cellId: string): [number, number] => {
  const [first, second] = cellId.replace('cell-', '').split(',').map(Number);
  if (second !== undefined) return [first, second];
  return [Math.floor(first / GRID_SIZE), first % GRID_SIZE];
};

export const getCellIdFromCoordinates = (row: number, col: number): string => {
  const isInside = row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE;
  return isInside ? `cell-${row * GRID_SIZE + col}` : `cell-${row},${col}`;
};

export const isValidCell = (row: number, col: number): boolean =>
  row >= MIN_CELL && row <= MAX_CELL && col >= MIN_CELL && col <= MAX_CELL;

// The part of the board being shown
export interface Area {
  top: number;
  left: number;
  rows: number;
  cols: number;
}

export const OPENING_AREA: Area = { top: 0, left: 0, rows: GRID_SIZE, cols: GRID_SIZE };
const ROOM = 3; // always this many free squares around the words
const GROW_BY = 5; // in steps, so the board doesn't change size on every move

// Grow the area until there's room around every tile and the cursor is on it.
// Returns the same object if it's already big enough.
export function growArea(area: Area, tileCells: string[], cursorCell?: string): Area {
  let { top, left } = area;
  let bottom = top + area.rows - 1;
  let right = left + area.cols - 1;
  const steps = (missing: number) => Math.ceil(Math.max(0, missing) / GROW_BY) * GROW_BY;
  const include = (cellId: string, room: number) => {
    const [row, col] = getCellCoordinates(cellId);
    top = Math.max(MIN_CELL, top - steps(top - (row - room)));
    left = Math.max(MIN_CELL, left - steps(left - (col - room)));
    bottom = Math.min(MAX_CELL, bottom + steps(row + room - bottom));
    right = Math.min(MAX_CELL, right + steps(col + room - right));
  };
  tileCells.forEach((cellId) => include(cellId, ROOM));
  if (cursorCell) include(cursorCell, 0);

  const rows = bottom - top + 1;
  const cols = right - left + 1;
  return rows === area.rows && cols === area.cols ? area : { top, left, rows, cols };
}

// The board element carries its area in data attributes, so anything that has
// the element can turn a point on screen into a cell.
export const cellSizeOf = (grid: HTMLElement) =>
  grid.getBoundingClientRect().width / Number(grid.dataset.cols);

export function cellAt(grid: HTMLElement, x: number, y: number): string {
  const rect = grid.getBoundingClientRect();
  const { top, left, rows, cols } = grid.dataset;
  const size = cellSizeOf(grid);
  const row = Math.min(Number(rows) - 1, Math.floor((y - rect.top) / size));
  const col = Math.min(Number(cols) - 1, Math.floor((x - rect.left) / size));
  return getCellIdFromCoordinates(Number(top) + row, Number(left) + col);
}

// Swap rows and columns within the selection. Pivots on the top-left corner so
// that transposing twice restores the original layout, and shifts the result
// back inside the grid if it would hang over the edge.
export function transposeTiles(
  selectedTiles: { id: string; position: string }[]
): Map<string, string> | null {
  if (selectedTiles.length === 0) return null;

  const cells = selectedTiles.map((tile) => {
    const [row, col] = getCellCoordinates(tile.position);
    return { id: tile.id, row, col };
  });
  const minRow = Math.min(...cells.map((cell) => cell.row));
  const minCol = Math.min(...cells.map((cell) => cell.col));
  const height = Math.max(...cells.map((cell) => cell.row)) - minRow;
  const width = Math.max(...cells.map((cell) => cell.col)) - minCol;

  const originRow = Math.min(minRow, MAX_CELL - width);
  const originCol = Math.min(minCol, MAX_CELL - height);

  return new Map(
    cells.map(({ id, row, col }) => [
      id,
      getCellIdFromCoordinates(originRow + (col - minCol), originCol + (row - minRow)),
    ])
  );
}
