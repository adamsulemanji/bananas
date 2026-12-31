'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import GridTile from './GridTile';
import { useBoardZoom } from '@/hooks/useBoardZoom';
import { useMarqueeSelection } from '@/hooks/useMarqueeSelection';
import type { Cursor } from '@/hooks/useTileTable';
import { BoardTile } from '@/utils/gameUtils';
import { cellAt, getCellCoordinates, GRID_SIZE, growArea, OPENING_AREA } from '@/utils/gridUtils';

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

  // The board grows as the words near an edge. It never shrinks under you, only
  // going back to its opening size once it's cleared.
  const [shown, setShown] = useState(OPENING_AREA);
  const area = growArea(
    tiles.length === 0 && !cursor ? OPENING_AREA : shown,
    tiles.map((tile) => tile.position),
    cursor?.cellId
  );
  if (area !== shown) setShown(area);

  const { zoom, zoomBy, canZoomIn, canZoomOut } = useBoardZoom(viewRef, area);
  const { marquee, startMarquee } = useMarqueeSelection({ gridRef, area, tiles, onSelect });

  // Everything is placed in percentages, so it keeps its place at any zoom.
  const box = useCallback(
    (row: number, col: number, rows = 1, cols = 1) => ({
      top: `${((row - area.top) / area.rows) * 100}%`,
      left: `${((col - area.left) / area.cols) * 100}%`,
      width: `${(cols / area.cols) * 100}%`,
      height: `${(rows / area.rows) * 100}%`,
    }),
    [area]
  );
  const cellBox = useCallback((cellId: string) => box(...getCellCoordinates(cellId)), [box]);

  // Where the board scrolls inside its frame (phones), open on the words, or on
  // the middle so there's room to build in every direction.
  const opened = useRef(false);
  useLayoutEffect(() => {
    const view = viewRef.current;
    const grid = gridRef.current;
    if (opened.current || !view || !grid) return;
    if (grid.offsetWidth <= view.clientWidth ) return;
    opened.current = true;
    const coords = tiles.map((tile) => getCellCoordinates(tile.position));
    const middle = (values: number[]) =>
      values.length ? (Math.min(...values) + Math.max(...values) + 1) / 2 : GRID_SIZE / 2;
    const cell = grid.offsetWidth / area.cols;
    view.scrollTo(
      (middle(coords.map(([, col]) => col)) - area.left) * cell - view.clientWidth / 2,
      (middle(coords.map(([row]) => row)) - area.top) * cell - view.clientHeight / 2
    );
  }, [zoom, tiles, area]);

  // Typing can run past what's on screen, so follow it.
  const cursorRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    cursorRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [cursor?.cellId]);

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
        style={cellBox(tile.position)}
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
  }, [tiles, selectedIds, heldId, invalidTileIds, activeId, onTapTile, cellBox]);

  const outline = useMemo(() => {
    const coords = tiles
      .filter((tile) => selectedIds.includes(tile.id))
      .map((tile) => getCellCoordinates(tile.position));
    if (coords.length === 0) return null;
    const rows = coords.map(([row]) => row);
    const cols = coords.map(([, col]) => col);
    const top = Math.min(...rows);
    const left = Math.min(...cols);
    return box(top, left, Math.max(...rows) - top + 1, Math.max(...cols) - left + 1);
  }, [tiles, selectedIds, box]);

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
          <div style={{ width: `${((zoom * area.cols) / GRID_SIZE) * 100}%` }}>
            <div
              ref={gridRef}
              data-grid="true"
              data-top={area.top}
              data-left={area.left}
              data-rows={area.rows}
              data-cols={area.cols}
              className="board-grid relative select-none"
              style={
                {
                  aspectRatio: `${area.cols} / ${area.rows}`,
                  '--rows': area.rows,
                  '--cols': area.cols,
                } as React.CSSProperties
              }
              onPointerDown={(event) => {
                pressedAt.current = { x: event.clientX, y: event.clientY };
                startMarquee(event);
              }}
              onClick={(event) => {
                if (isTap(event)) onTapCell(cellAt(gridRef.current!, event.clientX, event.clientY));
              }}
            >
              {overTarget?.startsWith('cell-') && (
                <div
                  className="absolute bg-[var(--banana)] pointer-events-none"
                  style={cellBox(overTarget)}
                />
              )}
              {placedTiles}
              {cursor && (
                <div
                  ref={cursorRef}
                  className="board-cursor"
                  style={cellBox(cursor.cellId)}
                  data-cursor="true"
                >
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
