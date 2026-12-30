'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';

interface GridCellProps {
  id: string;
  children: React.ReactNode;
}

export default function GridCell({ id, children }: GridCellProps) {
  const { isOver, setNodeRef } = useDroppable({ id });

  return (
    <div
      id={id}
      ref={setNodeRef}
      className="aspect-square min-w-0 p-px"
      style={{
        boxShadow: 'inset 0 0 0 0.5px var(--mat-line)',
        background: isOver ? 'var(--banana)' : 'transparent',
      }}
    >
      {children}
    </div>
  );
}
