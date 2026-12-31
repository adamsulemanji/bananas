import { BoardTile, PlayerTile } from './gameUtils';
import {
  getCellCoordinates,
  getCellIdFromCoordinates,
  isValidCell,
  transposeTiles,
} from './gridUtils';

export interface Placement {
  tiles: BoardTile[];
  playerHand: PlayerTile[];
}

// Move several board tiles at once. Returns null if any would land on a tile
// that isn't itself moving.
function relocate(tiles: BoardTile[], moves: Map<string, string>): BoardTile[] | null {
  const destinations = new Set(moves.values());
  if (tiles.some((tile) => !moves.has(tile.id) && destinations.has(tile.position))) return null;
  return tiles.map((tile) => {
    const position = moves.get(tile.id);
    return position ? { ...tile, position } : tile;
  });
}

function dropOnHand<T extends Placement>(placement: T, ids: Set<string>): T {
  const returning = placement.tiles.filter((tile) => ids.has(tile.id));
  if (returning.length === 0) return placement;
  return {
    ...placement,
    tiles: placement.tiles.filter((tile) => !ids.has(tile.id)),
    playerHand: [
      ...placement.playerHand,
      ...returning.map(({ id, content }) => ({ id, letter: content })),
    ],
  };
}

// Apply a drop onto the hand or a board cell. An illegal drop returns the same
// object, leaving everything where it was.
export function applyDrop<T extends Placement>(
  placement: T,
  activeId: string,
  overId: string,
  selectedIds: string[]
): T {
  const { tiles, playerHand } = placement;
  const boardTile = tiles.find((tile) => tile.id === activeId);
  const movingIds = new Set(boardTile && selectedIds.includes(activeId) ? selectedIds : [activeId]);

  if (overId === 'tile-palette') return dropOnHand(placement, movingIds);
  if (!overId.startsWith('cell-')) return placement;

  const occupant = tiles.find((tile) => tile.position === overId);

  if (!boardTile) {
    const handTile = playerHand.find((tile) => tile.id === activeId);
    if (!handTile || occupant) return placement;
    return {
      ...placement,
      tiles: [...tiles, { id: handTile.id, content: handTile.letter, position: overId }],
      playerHand: playerHand.filter((tile) => tile.id !== activeId),
    };
  }

  if (overId === boardTile.position) return placement;

  const moves = new Map<string, string>();
  const moving = tiles.filter((tile) => movingIds.has(tile.id));
  if (moving.length === 1) {
    moves.set(activeId, overId);
    if (occupant) moves.set(occupant.id, boardTile.position); // swap
  } else {
    const [fromRow, fromCol] = getCellCoordinates(boardTile.position);
    const [toRow, toCol] = getCellCoordinates(overId);
    for (const tile of moving) {
      const [tileRow, tileCol] = getCellCoordinates(tile.position);
      const row = tileRow + toRow - fromRow;
      const col = tileCol + toCol - fromCol;
      if (!isValidCell(row, col)) return placement;
      moves.set(tile.id, getCellIdFromCoordinates(row, col));
    }
  }

  const moved = relocate(tiles, moves);
  return moved ? { ...placement, tiles: moved } : placement;
}

export function applyTranspose<T extends Placement>(placement: T, selectedIds: string[]): T {
  const moves = transposeTiles(placement.tiles.filter((tile) => selectedIds.includes(tile.id)));
  const moved = moves && relocate(placement.tiles, moves);
  return moved ? { ...placement, tiles: moved } : placement;
}

// Put a typed letter on a cell, using a matching tile from the hand and sending
// back whatever was there. A cell already showing that letter is left alone, so
// you can type straight through a crossing word. Null if you don't have it.
export function typeLetter<T extends Placement>(placement: T, cellId: string, letter: string): T | null {
  const occupant = placement.tiles.find((tile) => tile.position === cellId);
  if (occupant?.content === letter) return placement;
  const tile = placement.playerHand.find((candidate) => candidate.letter === letter);
  if (!tile) return null;
  const cleared = occupant ? applyDrop(placement, occupant.id, 'tile-palette', []) : placement;
  return applyDrop(cleared, tile.id, cellId, []);
}

// Go back to an earlier board layout using whichever tiles are still around;
// tiles drawn since then stay in the hand.
export function restoreLayout<T extends Placement>(placement: T, layout: BoardTile[]): T {
  const all = [
    ...placement.playerHand,
    ...placement.tiles.map(({ id, content }) => ({ id, letter: content })),
  ];
  const owned = new Set(all.map((tile) => tile.id));
  const tiles = layout.filter((tile) => owned.has(tile.id));
  const placed = new Set(tiles.map((tile) => tile.id));
  return { ...placement, tiles, playerHand: all.filter((tile) => !placed.has(tile.id)) };
}

// Bring local tiles in line with what the server says this player owns. The
// server decides which tiles exist; the player decides where they are, so tiles
// already on the local board stay put.
export function reconcile(
  local: Placement,
  server: { tiles: PlayerTile[]; boardTiles?: BoardTile[] }
): Placement {
  const owned = new Map<string, string>();
  server.tiles.forEach((tile) => owned.set(tile.id, tile.letter));
  server.boardTiles?.forEach((tile) => owned.set(tile.id, tile.content));

  const tiles = local.tiles.filter((tile) => owned.has(tile.id));
  const kept = local.playerHand.filter((tile) => owned.has(tile.id));
  [...tiles, ...kept].forEach((tile) => owned.delete(tile.id));

  if (
    owned.size === 0 &&
    tiles.length === local.tiles.length &&
    kept.length === local.playerHand.length
  ) {
    return local;
  }
  return {
    tiles: tiles.length === local.tiles.length ? local.tiles : tiles,
    playerHand: [...kept, ...Array.from(owned, ([id, letter]) => ({ id, letter }))],
  };
}
