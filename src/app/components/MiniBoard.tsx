import { BoardTile, PlayerTile } from '@/utils/gameUtils';
import { getCellCoordinates } from '@/utils/gridUtils';

const MAX_WIDTH = 300;
const MAX_TILE = 26;

// A finished board, cropped to the words, with any leftover tiles underneath.
export default function MiniBoard({ tiles, hand = [] }: { tiles: BoardTile[]; hand?: PlayerTile[] }) {
  const cells = tiles.map((tile) => ({ ...tile, at: getCellCoordinates(tile.position) }));
  const rows = cells.map(({ at }) => at[0]);
  const cols = cells.map(({ at }) => at[1]);
  const top = Math.min(...rows);
  const left = Math.min(...cols);
  const width = Math.max(...cols) - left + 1;
  const size = Math.min(MAX_TILE, Math.floor(MAX_WIDTH / width));

  return (
    <div className="flex flex-col items-center gap-3">
      {cells.length > 0 && (
        <div
          className="grid gap-px"
          style={{ gridTemplateColumns: `repeat(${width}, ${size}px)`, gridAutoRows: size }}
        >
          {cells.map(({ id, content, at }) => (
            <span
              key={id}
              className="tile"
              style={{ gridRow: at[0] - top + 1, gridColumn: at[1] - left + 1 }}
            >
              <span className="tile-letter">{content}</span>
            </span>
          ))}
        </div>
      )}
      {hand.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1 opacity-60" aria-label="Tiles left over">
          {hand.map((tile) => (
            <span key={tile.id} className="tile" style={{ width: 20, height: 20 }}>
              <span className="tile-letter">{tile.letter}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
