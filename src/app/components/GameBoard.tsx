'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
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
  onHoldTile: (id: string) => void;
  onFlip: () => void;
}

const HOLD_MS = 400;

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
  onHoldTile,
  onFlip,
}: GameBoardProps) {
  const viewRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const { zoom, zoomBy, canZoomIn, canZoomOut } = useBoardZoom(viewRef);
  const { marquee, startMarquee } = useMarqueeSelection({ gridRef, tiles, onSelect });

  // Where the board scrolls inside its frame (phones), open on the words, or on
  // the middle so there's room to build in every direction.
  const opened = useRef(false);
  useLayoutEffect(() => {
    const view = viewRef.current;
    const grid = gridRef.current;
    if (opened.current || !view || !grid) return;
    if (grid.offsetWidth <= view.clientWidth || zoom === 1) return;
    opened.current = true;
    const coords = tiles.map((tile) => getCellCoordinates(tile.position));
    const middle = (values: number[]) =>
      values.length ? (Math.min(...values) + Math.max(...values) + 1) / 2 : GRID_SIZE / 2;
    const cell = grid.offsetWidth / GRID_SIZE;
    view.scrollTo(
      middle(coords.map(([, col]) => col)) * cell - view.clientWidth / 2,
      middle(coords.map(([row]) => row)) * cell - view.clientHeight / 2
    );
  }, [zoom, tiles]);

  // Pressing and holding a tile picks up its whole word. The tap that comes
  // when the finger lifts is swallowed, or it would let go again.
  const hold = useRef<{ timer?: ReturnType<typeof setTimeout>; x: number; y: number; held: boolean }>(
    { x: 0, y: 0, held: false }
  );
  const holdHandlers = {
    onPointerDownCapture: (event: React.PointerEvent) => {
      clearTimeout(hold.current.timer);
      hold.current = { x: event.clientX, y: event.clientY, held: false };
      const tile = (event.target as HTMLElement).closest<HTMLElement>('[data-tile-id]');
      if (event.pointerType !== 'touch' || !tile) return;
      hold.current.timer = setTimeout(() => {
        hold.current.held = true;
        navigator.vibrate?.(15);
        onHoldTile(tile.dataset.tileId!);
      }, HOLD_MS);
    },
    onPointerMoveCapture: (event: React.PointerEvent) => {
      const { x, y, timer } = hold.current;
      if (Math.hypot(event.clientX - x, event.clientY - y) >= 5) clearTimeout(timer);
    },
    onPointerUpCapture: () => clearTimeout(hold.current.timer),
    onPointerCancelCapture: () => clearTimeout(hold.current.timer),
    onClickCapture: (event: React.MouseEvent) => {
      if (hold.current.held) event.stopPropagation();
      hold.current.held = false;
    },
    onContextMenu: (event: React.MouseEvent) => {
      if (hold.current.timer) event.preventDefault();
    },
  };

  // Kept apart from the highlights, so a drag doesn't redraw the tiles.
  const placedTiles = useMemo(() => {
    const selected = new Set(selectedIds);
    return tiles.map((tile) => (
      <div
        key={tile.id}
        data-cell={tile.position}
        data-tile-id={tile.id}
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
    <div className="table-board relative">
      <div className="mat w-full overflow-hidden">
        <div
          ref={viewRef}
          data-board-view="true"
          className="board-view overflow-x-auto"
          style={{ touchAction: 'pan-x pan-y' }}
          {...holdHandlers}
        >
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
      <div className="sticky phone:absolute bottom-3 phone:left-3 flex justify-end gap-2 mt-3 pointer-events-none">
        {selectedIds.length > 1 && (
          <button onClick={onFlip} className="btn btn-go btn-small pointer-events-auto">
            Flip
          </button>
        )}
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
