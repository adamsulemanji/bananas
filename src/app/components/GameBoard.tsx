'use client';

import { useMemo, useRef } from 'react';
import GridCell from './GridCell';
import GridTile from './GridTile';
import { useMarqueeSelection } from '@/hooks/useMarqueeSelection';
import { BoardTile } from '@/utils/gameUtils';
import { generateGridCellIds, getCellCoordinates, GRID_SIZE } from '@/utils/gridUtils';

interface GameBoardProps {
  tiles: BoardTile[];
  selectedIds: string[];
  activeId: string | null;
  invalidTileIds: Set<string>;
  onSelect: (ids: string[]) => void;
}

const CELL_IDS = generateGridCellIds();
const percent = (cells: number) => `${(cells / GRID_SIZE) * 100}%`;

export default function GameBoard({
  tiles,
  selectedIds,
  activeId,
  invalidTileIds,
  onSelect,
}: GameBoardProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const { marquee, startMarquee } = useMarqueeSelection({ gridRef, tiles, onSelect });

  const cells = useMemo(() => {
    const tileAt = new Map(tiles.map((tile) => [tile.position, tile]));
    const selected = new Set(selectedIds);
    return CELL_IDS.map((cellId) => {
      const tile = tileAt.get(cellId);
      return (
        <GridCell key={cellId} id={cellId}>
          {tile && (
            <GridTile
              id={tile.id}
              content={tile.content}
              isSelected={selected.has(tile.id)}
              isInvalidWord={invalidTileIds.has(tile.id)}
              isGhost={activeId !== null && selected.has(tile.id)}
            />
          )}
        </GridCell>
      );
    });
  }, [tiles, selectedIds, invalidTileIds, activeId]);

  // Expressed in cells rather than pixels, so it survives resizing.
  const outline = useMemo(() => {
    const coords = tiles
      .filter((tile) => selectedIds.includes(tile.id))
      .map((tile) => getCellCoordinates(tile.position));
    if (coords.length === 0) return null;
    const rows = coords.map(([row]) => row);
    const cols = coords.map(([, col]) => col);
    const top = Math.min(...rows);
    const left = Math.min(...cols);
    return {
      top: percent(top),
      left: percent(left),
      width: percent(Math.max(...cols) - left + 1),
      height: percent(Math.max(...rows) - top + 1),
    };
  }, [tiles, selectedIds]);

  return (
    // Below a usable size the board scrolls instead of squashing its cells.
    <div className="mat w-full max-w-5xl mx-auto overflow-x-auto">
      <div
        className="p-2"
        style={{ minWidth: 700 }}
        onPointerDown={startMarquee}
      >
        <div ref={gridRef} className="relative grid grid-cols-25 select-none">
          {cells}
          {outline && !marquee && !activeId && (
            <div
              className="absolute pointer-events-none"
              style={{ ...outline, border: '2.5px dashed var(--ink)', borderRadius: 8 }}
            />
          )}
          {marquee && (
            <div
              className="absolute pointer-events-none"
              style={{
                ...marquee,
                border: '2px dashed var(--ink)',
                background: 'rgba(255, 209, 46, 0.35)',
                borderRadius: 8,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
