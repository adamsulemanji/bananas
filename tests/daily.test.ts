import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDailyGame, todayKey } from '@/utils/daily';

const lettersFor = (day: string) =>
  createDailyGame(day).playerHand.map((tile) => tile.letter).join('');

describe('daily puzzle', () => {
  it('is the same for everyone on a day and different the next', () => {
    expect(lettersFor('2026-12-31')).toBe(lettersFor('2026-12-31'));
    expect(lettersFor('2026-12-31')).not.toBe(lettersFor('2027-01-01'));
  });

  it('always deals 21 playable letters', () => {
    for (let i = 0; i < 400; i++) {
      const letters = lettersFor(todayKey(new Date(2027, 0, 1 + i)));
      expect(letters).toHaveLength(21);
      expect(letters.match(/[AEIOU]/g)!.length).toBeGreaterThanOrEqual(7);
      expect(letters).not.toContain('Q');
    }
  });
});

describe('dictionary', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('finds exactly the words in the file', async () => {
    const text = readFileSync('public/words.txt', 'utf8');
    vi.stubGlobal('fetch', async () => new Response(text));
    const { wordValidator } = await import('@/utils/wordValidator');
    await wordValidator.load();
    const words = text.split('\n').map((word) => word.trim()).filter((word) => word.length > 1);
    expect(words.filter((word) => !wordValidator.isValidWord(word.toUpperCase()))).toEqual([]);
    const known = new Set(words);
    for (const word of ['zzzz', 'aaaa', 'qwerty', 'catx', 'zzzzzz', 'a', '']) {
      expect(wordValidator.isValidWord(word)).toBe(known.has(word));
    }
  });
});
