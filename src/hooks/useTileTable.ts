'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CollisionDetection,
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { Placement } from '@/utils/placement';

interface UseTileTableParams extends Placement {
  onDrop: (activeId: string, overId: string, selectedIds: string[]) => void;
  onTranspose: (selectedIds: string[]) => void;
  onDump: (tileId: string) => void;
}

// Drop where the pointer is; letting go away from every target cancels the move.
const dropTargetUnderPointer: CollisionDetection = (args) => {
  const { droppableContainers, pointerCoordinates: pointer } = args;

  // The hand and dump area float over the board as the page scrolls, so they win
  // over cells hidden beneath them. dnd-kit assumes targets scroll with the page,
  // so floating ones have to be measured live.
  if (pointer) {
    const floating = droppableContainers.find(({ id, disabled, node }) => {
      if (disabled || !node.current || String(id).startsWith('cell-')) return false;
      const { left, right, top, bottom } = node.current.getBoundingClientRect();
      return pointer.x >= left && pointer.x <= right && pointer.y >= top && pointer.y <= bottom;
    });
    if (floating) return [{ id: floating.id }];
  }

  // The overlap check only covers the hairline gaps between cells.
  const cells = {
    ...args,
    droppableContainers: droppableContainers.filter(({ id }) => String(id).startsWith('cell-')),
  };
  const underPointer = pointerWithin(cells);
  return underPointer.length > 0 ? underPointer : rectIntersection(cells);
};

// Only scroll right at the edge, so hovering over the hand doesn't move the board.
const AUTO_SCROLL = { threshold: { x: 0.1, y: 0.04 } };

// Selection, dragging and keyboard control shared by the solo and multiplayer tables.
export function useTileTable({
  tiles,
  playerHand,
  onDrop,
  onTranspose,
  onDump,
}: UseTileTableParams) {
  const [selection, setSelection] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Tiles can leave the board while selected, so never expose stale ids.
  const selectedIds = useMemo(
    () => selection.filter((id) => tiles.some((tile) => tile.id === id)),
    [selection, tiles]
  );

  const sensors = useSensors(
    // Require a little movement so that a click never picks a tile up.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  useEffect(() => {
    if (selectedIds.length === 0 || activeId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 't') onTranspose(selectedIds);
      if (event.key === 'Escape') setSelection([]);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, activeId, onTranspose]);

  const endDrag = () => {
    setActiveId(null);
    setSelection([]);
  };

  return {
    selectedIds,
    dndProps: {
      sensors,
      collisionDetection: dropTargetUnderPointer,
      autoScroll: AUTO_SCROLL,
      onDragStart: ({ active }: DragStartEvent) => {
        const id = String(active.id);
        setActiveId(id);
        if (!selectedIds.includes(id)) setSelection([]);
      },
      onDragEnd: ({ active, over }: DragEndEvent) => {
        const id = String(active.id);
        endDrag();
        if (!over) return;
        if (over.id !== 'trash') onDrop(id, String(over.id), selectedIds);
        else if (selectedIds.length <= 1) onDump(id); // dumping is one tile at a time
      },
      onDragCancel: endDrag,
    },
    boardProps: { tiles, selectedIds, activeId, onSelect: setSelection },
    overlayProps: { tiles, playerHand, selectedIds, activeId },
  };
}
