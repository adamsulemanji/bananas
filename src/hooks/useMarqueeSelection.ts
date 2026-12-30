'use client';

import { RefObject, useEffect, useState } from 'react';
import { BoardTile } from '@/utils/gameUtils';

interface Point {
  x: number;
  y: number;
}

interface UseMarqueeSelectionProps {
  gridRef: RefObject<HTMLDivElement | null>;
  tiles: BoardTile[];
  onSelect: (selectedIds: string[]) => void;
}

// Drag across empty board space to select tiles. Mouse only: on a touch screen
// the same gesture scrolls the page.
export function useMarqueeSelection({ gridRef, tiles, onSelect }: UseMarqueeSelectionProps) {
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  const isSelecting = drag !== null;

  const toGridPoint = (event: { clientX: number; clientY: number }): Point => {
    const bounds = gridRef.current!.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };

  const marquee = drag && {
    left: Math.min(drag.start.x, drag.end.x),
    top: Math.min(drag.start.y, drag.end.y),
    width: Math.abs(drag.end.x - drag.start.x),
    height: Math.abs(drag.end.y - drag.start.y),
  };

  // Listen on the window so that releasing outside the board still finishes.
  useEffect(() => {
    if (!isSelecting) return;
    const handleMove = (event: PointerEvent) => {
      const end = toGridPoint(event);
      setDrag((current) => current && { ...current, end });
    };
    const handleUp = () => {
      const bounds = gridRef.current?.getBoundingClientRect();
      if (bounds && marquee) {
        const selected = tiles.filter((tile) => {
          const cell = document.getElementById(tile.position)?.getBoundingClientRect();
          if (!cell) return false;
          const x = cell.left - bounds.left + cell.width / 2;
          const y = cell.top - bounds.top + cell.height / 2;
          return (
            x >= marquee.left &&
            x <= marquee.left + marquee.width &&
            y >= marquee.top &&
            y <= marquee.top + marquee.height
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
