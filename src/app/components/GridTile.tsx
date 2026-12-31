'use client';

import React, { memo } from 'react';
import { useDraggable } from '@dnd-kit/core';

interface GridTileProps {
  id: string;
  content: string;
  isSelected?: boolean;
  isGhost?: boolean;
  isInvalidWord?: boolean;
  onTap?: (id: string) => void;
}

// While dragging, TileDragOverlay draws the moving tile and this one stays
// behind as a ghost marking where it came from.
function GridTile({ id, content, isSelected, isGhost, isInvalidWord, onTap }: GridTileProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  const look = isSelected ? 'tile-picked' : isInvalidWord ? 'tile-wrong' : '';

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      aria-label={content}
      aria-pressed={isSelected}
      data-draggable-tile="true"
      className={`tile w-full h-full ${look}`}
      onClick={(event) => {
        event.stopPropagation(); // the board and the rack handle taps on empty space
        onTap?.(id);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onTap?.(id);
      }}
      style={{
        opacity: isGhost || isDragging ? 0.3 : 1,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none', // otherwise touch screens scroll instead of dragging
      }}
    >
      <span className="tile-letter">{content}</span>
    </div>
  );
}

export default memo(GridTile);
