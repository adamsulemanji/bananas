'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';

// The banana pouch: put a tile back, get three.
function TrashArea({ canDump }: { canDump: boolean }) {
  const { isOver, setNodeRef } = useDroppable({ id: 'trash', disabled: !canDump });

  return (
    <div
      ref={setNodeRef}
      className="w-24 sm:w-36 shrink-0 flex flex-col items-center justify-center text-center p-2"
      style={{
        background: isOver ? 'var(--banana-lite)' : 'var(--banana)',
        borderRadius: '14px 14px 34px 34px',
        boxShadow: '0 5px 0 var(--banana-edge), 0 10px 18px rgba(61,36,18,0.35)',
        transform: isOver ? 'scale(1.06)' : undefined,
        transition: 'transform 0.12s',
      }}
    >
      <span className="font-display text-lg leading-tight">
        {isOver ? 'Let go!' : 'Dump it'}
      </span>
      <span className="text-xs font-bold leading-tight">
        {canDump ? 'swap 1 tile for 3' : 'pouch is too empty'}
      </span>
    </div>
  );
}

export default TrashArea;
