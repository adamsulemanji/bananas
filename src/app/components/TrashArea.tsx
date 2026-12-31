'use client';

interface TrashAreaProps {
  canDump: boolean;
  isOver: boolean;
  onTap: () => void;
}

// The banana pouch: put a tile back, get three.
export default function TrashArea({ canDump, isOver, onTap }: TrashAreaProps) {
  const isOpen = isOver && canDump;
  return (
    <div
      data-drop="trash"
      onClick={onTap}
      className="pouch-drop w-24 sm:w-36 shrink-0 flex flex-col items-center justify-center text-center p-2"
      style={{
        background: isOpen ? 'var(--banana-lite)' : 'var(--banana)',
        borderRadius: '14px 14px 34px 34px',
        boxShadow: '0 5px 0 var(--banana-edge), 0 10px 18px rgba(61,36,18,0.35)',
        transform: isOpen ? 'scale(1.06)' : undefined,
        transition: 'transform 0.12s',
      }}
    >
      <span className="font-display text-lg leading-tight">{isOpen ? 'Let go!' : 'Dump it'}</span>
      <span className="text-xs font-bold leading-tight">
        {canDump ? 'swap 1 tile for 3' : 'pouch is too empty'}
      </span>
    </div>
  );
}
