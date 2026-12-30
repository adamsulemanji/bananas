// Always takes up a line, so selecting tiles doesn't shift the page.
export default function SelectionHint({ count }: { count: number }) {
  return (
    <p className="mt-4 text-sm font-bold text-center min-h-5" style={{ color: '#fff3d1' }}>
      {count > 0
        ? `${count} tiles picked up. Drag one to move them all, or press T to flip across/down.`
        : 'Tip: drag a box around tiles to move them together.'}
    </p>
  );
}
