'use client';

import { useMemo, useRef } from 'react';
import GridTile from './GridTile';
import { useBoardZoom } from '@/hooks/useBoardZoom';
import { useMarqueeSelection } from '@/hooks/useMarqueeSelection';
import type { Cursor } from '@/hooks/useTileTable';
import { BoardTile } from '@/utils/gameUtils';
import { getCellCoordinates, getCellIdFromCoordinates, GRID_SIZE } from '@/utils/gridUtils';

interface GameBoardProps {
  tiles: BoardTile[];
  selectedIds: string[];
  heldId: string | null;
  activeId: string | null;
  cursor: Cursor | null;
  overTarget: string | null;
  invalidTileIds: Set<string>;
  onSelect: (ids: string[]) => void;
  onTapTile: (id: string) => void;
  onTapCell: (cellId: string) => void;
}

// Everything is placed in percentages, so it keeps its place at any zoom.
const percent = (cells: number) => `${(cells / GRID_SIZE) * 100}%`;
const area = (row: number, col: number, rows = 1, cols = 1) => ({
  top: percent(row),
  left: percent(col),
  width: percent(cols),
  height: percent(rows),
});
const cellArea = (cellId: string) => area(...getCellCoordinates(cellId));

export default function GameBoard({
  tiles,
  selectedIds,
  heldId,
  activeId,
  cursor,
  overTarget,
  invalidTileIds,
  onSelect,
  onTapTile,
  onTapCell,
}: GameBoardProps) {
  const viewRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const { zoom, zoomBy, canZoomIn, canZoomOut } = useBoardZoom(viewRef);
  const { marquee, startMarquee } = useMarqueeSelection({ gridRef, tiles, onSelect });

  // Kept apart from the highlights, so a drag doesn't redraw the tiles.
  const placedTiles = useMemo(() => {
    const selected = new Set(selectedIds);
    return tiles.map((tile) => (
      <div
        key={tile.id}
        data-cell={tile.position}
        className="absolute p-px"
        style={cellArea(tile.position)}
      >
        <GridTile
          id={tile.id}
          content={tile.content}
          isSelected={selected.has(tile.id) || tile.id === heldId}
          isInvalidWord={invalidTileIds.has(tile.id)}
          isGhost={activeId !== null && selected.has(tile.id)}
          onTap={onTapTile}
        />
      </div>
    ));
  }, [tiles, selectedIds, heldId, invalidTileIds, activeId, onTapTile]);

  const outline = useMemo(() => {
    const coords = tiles
      .filter((tile) => selectedIds.includes(tile.id))
      .map((tile) => getCellCoordinates(tile.position));
    if (coords.length === 0) return null;
    const rows = coords.map(([row]) => row);
    const cols = coords.map(([, col]) => col);
    const top = Math.min(...rows);
    const left = Math.min(...cols);
    return area(top, left, Math.max(...rows) - top + 1, Math.max(...cols) - left + 1);
  }, [tiles, selectedIds]);

  const handleClick = (event: React.MouseEvent) => {
    const rect = gridRef.current!.getBoundingClientRect();
    const cell = rect.width / GRID_SIZE;
    const row = Math.floor((event.clientY - rect.top) / cell);
    const col = Math.floor((event.clientX - rect.left) / cell);
    onTapCell(getCellIdFromCoordinates(Math.min(row, GRID_SIZE - 1), Math.min(col, GRID_SIZE - 1)));
  };

  // A click also fires at the end of a box selection; that isn't a tap.
  const pressedAt = useRef({ x: 0, y: 0 });
  const isTap = (event: React.MouseEvent) =>
    Math.hypot(event.clientX - pressedAt.current.x, event.clientY - pressedAt.current.y) < 8;

  return (
    <div className="relative">
      <div className="mat w-full overflow-hidden">
        <div ref={viewRef} className="overflow-x-auto" style={{ touchAction: 'pan-x pan-y' }}>
          <div style={{ width: `${zoom * 100}%` }}>
            <div
              ref={gridRef}
              data-grid="true"
              className="board-grid relative aspect-square select-none"
              onPointerDown={(event) => {
                pressedAt.current = { x: event.clientX, y: event.clientY };
                startMarquee(event);
              }}
              onClick={(event) => {
                if (isTap(event)) handleClick(event);
              }}
            >
              {overTarget?.startsWith('cell-') && (
                <div
                  className="absolute bg-[var(--banana)] pointer-events-none"
                  style={cellArea(overTarget)}
                />
              )}
              {placedTiles}
              {cursor && (
                <div className="board-cursor" style={cellArea(cursor.cellId)} data-cursor="true">
                  <span>{cursor.down ? '↓' : '→'}</span>
                </div>
              )}
              {outline && !marquee && !activeId && (
                <div className="board-selection" style={outline} />
              )}
              {marquee && (
                <div className="board-selection bg-[rgba(255,209,46,0.35)]" style={marquee} />
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="sticky bottom-3 flex justify-end gap-2 mt-3 pointer-events-none">
        <button
          onClick={() => zoomBy(1 / 1.35)}
          disabled={!canZoomOut}
          aria-label="Zoom out"
          className="btn btn-plain btn-small pointer-events-auto"
        >
          −
        </button>
        <button
          onClick={() => zoomBy(1.35)}
          disabled={!canZoomIn}
          aria-label="Zoom in"
          className="btn btn-plain btn-small pointer-events-auto"
        >
          +
        </button>
      </div>
    </div>
  );
}
