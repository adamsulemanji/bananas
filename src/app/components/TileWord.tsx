const TILTS = [-5, 3, -2, 6, -4, 2, -6, 4, 1, -3, 5];

// A word spelled out in tiles, a bit crooked, as if put down by hand.
export default function TileWord({ word, size = 48 }: { word: string; size?: number }) {
  return (
    <span className="flex flex-wrap gap-1.5" role="img" aria-label={word}>
      {word.split('').map((letter, i) => (
        <span
          key={i}
          className="tile"
          style={{
            width: size,
            height: size,
            fontSize: size * 0.62,
            borderRadius: size * 0.16,
            rotate: `${TILTS[i % TILTS.length]}deg`,
          }}
        >
          {letter}
        </span>
      ))}
    </span>
  );
}
