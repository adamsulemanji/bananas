import { BoardTile } from './gameUtils';
import { getCellCoordinates, getCellIdFromCoordinates } from './gridUtils';

export interface ExtractedWord {
  word: string;
  tiles: Array<{ tileId: string; position: string; letter: string }>;
  direction: 'horizontal' | 'vertical';
  startPosition: string;
}

// Extract all words from the board: rows first, then columns, in reading order
export function extractWordsFromBoard(tiles: BoardTile[]): ExtractedWord[] {
  const tileAt = new Map(tiles.map((tile) => [tile.position, tile]));
  const cells = tiles.map((tile) => getCellCoordinates(tile.position));

  const wordsAlong = (direction: ExtractedWord['direction']): ExtractedWord[] => {
    const [down, across] = direction === 'horizontal' ? [0, 1] : [1, 0];
    const at = (row: number, col: number) => tileAt.get(getCellIdFromCoordinates(row, col));
    return cells
      .filter(([row, col]) => !at(row - down, col - across)) // where a word could start
      .sort((a, b) => (down ? a[1] - b[1] || a[0] - b[0] : a[0] - b[0] || a[1] - b[1]))
      .flatMap(([row, col]) => {
        const run: ExtractedWord['tiles'] = [];
        for (let tile = at(row, col); tile; tile = at(row + down * run.length, col + across * run.length)) {
          run.push({ tileId: tile.id, position: tile.position, letter: tile.content });
        }
        if (run.length < 2) return [];
        const word = run.map((tile) => tile.letter).join('');
        return [{ word, tiles: run, direction, startPosition: run[0].position }];
      });
  };

  return [...wordsAlong('horizontal'), ...wordsAlong('vertical')];
}

// House rule: a two-letter word only counts in a box, meaning both its letters
// belong to a filled 2x2 square. Keep in sync with isBoxed in server/rules.js.
export function isBoxed(word: ExtractedWord, tiles: BoardTile[]): boolean {
  const filled = new Set(tiles.map((tile) => tile.position));
  const [across, down] = word.direction === 'horizontal' ? [0, 1] : [1, 0];
  return [-1, 1].some((side) =>
    word.tiles.every(({ position }) => {
      const [row, col] = getCellCoordinates(position);
      return filled.has(getCellIdFromCoordinates(row + down * side, col + across * side));
    })
  );
}

// Check if all tiles form valid connected words
export function areAllTilesConnected(tiles: BoardTile[]): boolean {
  if (tiles.length === 0) return true;
  if (tiles.length === 1) return true;
  
  const filled = new Set(tiles.map((tile) => tile.position));
  const visited = new Set<string>();
  const firstTile = tiles[0];
  
  // DFS to check connectivity
  function dfs(position: string) {
    if (visited.has(position)) return;
    visited.add(position);
    
    const [row, col] = getCellCoordinates(position);
    
    // Check all 4 directions
    const directions = [
      [-1, 0], [1, 0], [0, -1], [0, 1]
    ];
    
    for (const [dr, dc] of directions) {
      const newRow = row + dr;
      const newCol = col + dc;
      
      const newPosition = getCellIdFromCoordinates(newRow, newCol);
      if (filled.has(newPosition) && !visited.has(newPosition)) {
        dfs(newPosition);
      }
    }
  }
  
  dfs(firstTile.position);
  
  // All tiles should be visited if connected
  return visited.size === tiles.length;
}

// Get isolated tiles (tiles that aren't part of any word)
export function getIsolatedTiles(tiles: BoardTile[]): BoardTile[] {
  const words = extractWordsFromBoard(tiles);
  const tilesInWords = new Set<string>();
  
  words.forEach(word => {
    word.tiles.forEach(tile => {
      tilesInWords.add(tile.tileId);
    });
  });
  
  return tiles.filter(tile => !tilesInWords.has(tile.id));
} 