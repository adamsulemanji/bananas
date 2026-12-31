'use client';

import { RefObject, useEffect, useState } from 'react';
import { BoardTile } from '@/utils/gameUtils';
import { Area, cellSizeOf, getCellCoordinates } from '@/utils/gridUtils';

interface Point {
  x: number;
  y: number;
}

interface UseMarqueeSelectionProps {
  gridRef: RefObject<HTMLDivElement | null>;
  area: Area;
  tiles: BoardTile[];
  onSelect: (selectedIds: string[]) => void;
}

const MIN_DRAG = 5; // anything smaller is a click

// Drag across empty board space to select tiles. Mouse only: on a touch screen
// the same gesture scrolls the page.
export function useMarqueeSelection({ gridRef, area, tiles, onSelect }: UseMarqueeSelectionProps) {
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  const isSelecting = drag !== null;

  const toGridPoint = (event: { clientX: number; clientY: number }): Point => {
    const bounds = gridRef.current!.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  const box = drag && {
    left: Math.min(drag.start.x, drag.end.x),
    top: Math.min(drag.start.y, drag.end.y),
    width: Math.abs(drag.end.x - drag.start.x),
    height: Math.abs(drag.end.y - drag.start.y),
  };
  const marquee = box && Math.max(box.width, box.height) >= MIN_DRAG ? box : null;

  // Listen on the window so that releasing outside the board still finishes.
  useEffect(() => {
    if (!isSelecting) return;
    const handleMove = (event: PointerEvent) => {
      const end = toGridPoint(event);
      setDrag((current) => current && { ...current, end });
    };
    const handleUp = () => {
      if (marquee && gridRef.current) {
        const cell = cellSizeOf(gridRef.current);
        const within = (value: number, start: number, size: number) =>
          value >= start && value <= start + size;
        const selected = tiles.filter((tile) => {
          const [row, col] = getCellCoordinates(tile.position);
          return (
            within((col - area.left + 0.5) * cell, marquee.left, marquee.width) &&
            within((row - area.top + 0.5) * cell, marquee.top, marquee.height)
          );
        });
        onSelect(selected.map((tile) => tile.id));
      }
      setDrag(null);
    };
    const handleCancel = () => setDrag(null);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  });

  const startMarquee = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('[data-draggable-tile="true"]')) return;
    const point = toGridPoint(event);
    setDrag({ start: point, end: point });
  };

  return { marquee, startMarquee };
}
