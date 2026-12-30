// Always takes up a line, so selecting tiles doesn't shift the page.
export default function SelectionHint({ count }: { count: number }) {
  return (
    <p className="mt-3 text-xs text-center min-h-4" style={{ color: 'var(--text2)' }}>
      {count > 0
        ? `${count} selected. Drag one to move them all, press T to transpose, Esc to clear.`
        : 'Drag across empty squares to select several tiles.'}
    </p>
  );
}
