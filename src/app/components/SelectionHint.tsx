// Always takes up a line, so selecting tiles doesn't shift the page.
export default function SelectionHint({ count }: { count: number }) {
  return (
    <p className="phone:hidden mt-2 text-sm font-bold text-center min-h-5" style={{ color: '#fff3d1' }}>
      {count > 1
        ? `${count} tiles picked up. Drag one to move them all, or press T to flip across/down.`
        : 'Drag tiles, tap one then a square, or click a square and type.'}
    </p>
  );
}
