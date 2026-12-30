'use client';

import { DragOverlay } from '@dnd-kit/core';
import GridTile from './GridTile';
import { Placement } from '@/utils/placement';
import { getCellCoordinates } from '@/utils/gridUtils';

interface TileDragOverlayProps extends Placement {
  selectedIds: string[];
  activeId: string | null;
}

function cellStep(): number {
  const left = (id: string) => document.getElementById(id)?.getBoundingClientRect().left ?? 0;
  return left('cell-1') - left('cell-0');
}

// The overlay box already sits exactly over the tile being dragged, so the rest
// of a selection only needs whole-cell offsets from it.
export default function TileDragOverlay({
  tiles,
  playerHand,
  selectedIds,
  activeId,
}: TileDragOverlayProps) {
  const active = tiles.find((tile) => tile.id === activeId);
  const letter = active?.content ?? playerHand.find((tile) => tile.id === activeId)?.letter;

  let content: React.ReactNode = null;
  if (activeId && letter) {
    const group = active
      ? tiles.filter((tile) => tile.id !== activeId && selectedIds.includes(tile.id))
      : [];
    const [activeRow, activeCol] = active ? getCellCoordinates(active.position) : [0, 0];
    const step = group.length > 0 ? cellStep() : 0;

    content = (
      <div className="relative w-full h-full" data-drag-overlay="true">
        <GridTile id={activeId} content={letter} isSelected />
        {group.map((tile) => {
          const [row, col] = getCellCoordinates(tile.position);
          return (
            <div
              key={tile.id}
              className="absolute w-full h-full"
              style={{ left: (col - activeCol) * step, top: (row - activeRow) * step }}
            >
              <GridTile id={tile.id} content={tile.content} isSelected />
            </div>
          );
        })}
      </div>
    );
  }

  return <DragOverlay dropAnimation={null}>{content}</DragOverlay>;
}
