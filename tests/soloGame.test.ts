import { describe, expect, it } from 'vitest';
import { INITIAL_LETTER_DISTRIBUTION } from '@/utils/gameUtils';
import { countBag, createSoloGame, drawTiles, dumpTile, SoloGame } from '@/utils/soloGame';

const letters = (game: SoloGame) => {
  const all = [...game.playerHand.map((t) => t.letter), ...game.tiles.map((t) => t.content)];
  game.letterBag.forEach((item) => all.push(...item.letter.repeat(item.count)));
  return all.sort().join('');
};
const fullSet = INITIAL_LETTER_DISTRIBUTION.map((i) => i.letter.repeat(i.count)).join('');

describe('solo bag', () => {
  it('starts every game from a full 144-tile bag', () => {
    for (let i = 0; i < 10; i++) {
      const game = createSoloGame();
      expect(game.playerHand).toHaveLength(21);
      expect(countBag(game.letterBag)).toBe(123);
      expect(letters(game)).toBe(fullSet);
    }
  });

  it('never loses or invents a letter when dumping', () => {
    let game = createSoloGame();
    for (let i = 0; i < 70; i++) game = dumpTile(game, game.playerHand[0].id);
    expect(letters(game)).toBe(fullSet);
    expect(new Set(game.playerHand.map((t) => t.id)).size).toBe(game.playerHand.length);
  });

  it('dumps a tile straight off the board', () => {
    const game = createSoloGame();
    const [first, ...playerHand] = game.playerHand;
    const placed = {
      ...game,
      playerHand,
      tiles: [{ id: first.id, content: first.letter, position: 'cell-0' }],
    };
    const next = dumpTile(placed, first.id);
    expect(next.tiles).toHaveLength(0);
    expect(next.playerHand).toHaveLength(23);
    expect(letters(next)).toBe(fullSet);
  });

  it('refuses a dump when fewer than three tiles remain', () => {
    const game = drawTiles(createSoloGame(), 121);
    expect(countBag(game.letterBag)).toBe(2);
    expect(dumpTile(game, game.playerHand[0].id)).toBe(game);
  });

  it('stops drawing when the bag is empty', () => {
    expect(drawTiles(createSoloGame(), 500).playerHand).toHaveLength(144);
  });
});
