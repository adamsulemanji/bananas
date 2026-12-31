const TILTS = [-5, 3, -2, 6, -4, 2, -6, 4, 1, -3, 5];

// A word spelled out in tiles, a bit crooked, as if put down by hand. Shrinks to
// stay on one line when the screen is narrow.
export default function TileWord({ word, size = 48 }: { word: string; size?: number }) {
  const width = `min(${size}px, calc((100vw - 60px) / ${Math.max(word.length, 6)} - 6px))`;
  return (
    <span className="flex gap-1.5" role="img" aria-label={word}>
      {word.split('').map((letter, i) => (
        <span
          key={i}
          className="tile"
          style={{
            width,
            aspectRatio: 1,
            borderRadius: '16%',
            rotate: `${TILTS[i % TILTS.length]}deg`,
          }}
        >
          <span className="tile-letter">{letter}</span>
        </span>
      ))}
    </span>
  );
}
