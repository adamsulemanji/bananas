import { REFILL_AMOUNT, INITIAL_HAND_SIZE } from './config';
import {
  BoardTile,
  INITIAL_LETTER_DISTRIBUTION,
  LetterDistributionItem,
  PlayerTile,
} from './gameUtils';

export interface SoloGame {
  tiles: BoardTile[];
  playerHand: PlayerTile[];
  letterBag: LetterDistributionItem[];
  tileCounter: number;
}

export const countBag = (bag: LetterDistributionItem[]): number =>
  bag.reduce((sum, item) => sum + item.count, 0);

// Every function here returns a new game and never mutates its input, so the
// bag, the hand and the board always change together.
export function drawTiles(game: SoloGame, count: number): SoloGame {
  const letterBag = game.letterBag.map((item) => ({ ...item }));
  const drawn: PlayerTile[] = [];
  let tileCounter = game.tileCounter;

  while (drawn.length < count) {
    const remaining = countBag(letterBag);
    if (remaining === 0) break;

    let pick = Math.floor(Math.random() * remaining);
    const item = letterBag.find((entry) => {
      pick -= entry.count;
      return pick < 0;
    })!;
    item.count--;
    drawn.push({ id: `hand-${tileCounter++}`, letter: item.letter });
  }

  return { ...game, letterBag, tileCounter, playerHand: [...game.playerHand, ...drawn] };
}

export function createSoloGame(): SoloGame {
  return drawTiles(
    { tiles: [], playerHand: [], letterBag: INITIAL_LETTER_DISTRIBUTION, tileCounter: 1 },
    INITIAL_HAND_SIZE
  );
}

export const canDump = (game: SoloGame): boolean => countBag(game.letterBag) >= REFILL_AMOUNT;

// Swap one tile (from the hand or the board) for three new ones. The three are
// drawn before the old tile goes back, so you can't be handed it straight back.
export function dumpTile(game: SoloGame, tileId: string): SoloGame {
  const letter =
    game.playerHand.find((tile) => tile.id === tileId)?.letter ??
    game.tiles.find((tile) => tile.id === tileId)?.content;
  if (!letter || !canDump(game)) return game;

  const next = drawTiles(
    {
      ...game,
      playerHand: game.playerHand.filter((tile) => tile.id !== tileId),
      tiles: game.tiles.filter((tile) => tile.id !== tileId),
    },
    REFILL_AMOUNT
  );
  return {
    ...next,
    letterBag: next.letterBag.map((item) =>
      item.letter === letter ? { ...item, count: item.count + 1 } : item
    ),
  };
}
