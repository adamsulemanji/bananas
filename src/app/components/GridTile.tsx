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

const BEVEL = 'inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -3px 0 rgba(0,0,0,0.18)';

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

  const borderColor = isSelected ? 'var(--lime)' : isInvalidWord ? 'var(--red)' : 'var(--tile-b)';
  const glow = isSelected
    ? '0 0 0 1px var(--lime), 0 0 12px rgba(201,242,61,0.35)'
    : isInvalidWord
      ? '0 0 0 1px var(--red)'
      : '0 2px 6px rgba(0,0,0,0.45)';

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-draggable-tile="true"
      className="w-full h-full flex items-center justify-center rounded-[3px]"
      style={{
        border: `1.5px solid ${borderColor}`,
        background: isInvalidWord ? '#2a1010' : 'var(--tile-bg)',
        boxShadow: `${BEVEL}, ${glow}`,
        opacity: isGhost || isDragging ? 0.3 : 1,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none', // otherwise touch screens scroll instead of dragging
        userSelect: 'none',
      }}
    >
      <span
        style={{
          fontFamily: 'var(--font-jetbrains), monospace',
          fontWeight: 700,
          fontSize: '0.95rem',
          lineHeight: 1,
          color: isInvalidWord ? 'var(--red)' : 'var(--tile-t)',
        }}
      >
        {content.toUpperCase()}
      </span>
    </div>
  );
}
