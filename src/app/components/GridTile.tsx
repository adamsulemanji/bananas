'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';

interface GridTileProps {
  id: string;
  content: string;
  isSelected?: boolean;
  isGhost?: boolean;
  isInvalidWord?: boolean;
}

// While dragging, TileDragOverlay draws the moving tile and this one stays
// behind as a ghost marking where it came from.
export default function GridTile({
  id,
  content,
  isSelected,
  isGhost,
  isInvalidWord,
}: GridTileProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  const look = isSelected ? 'tile-picked' : isInvalidWord ? 'tile-wrong' : '';

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-draggable-tile="true"
      className={`tile w-full h-full text-xl ${look}`}
      style={{
        opacity: isGhost || isDragging ? 0.3 : 1,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none', // otherwise touch screens scroll instead of dragging
      }}
    >
      {content.toUpperCase()}
    </div>
  );
}
