import { INITIAL_LETTER_DISTRIBUTION } from './gameUtils';
import type { SoloGame } from './soloGame';

const DAILY_TILES = 21;

// The player's own calendar day, e.g. "2026-12-31".
export function todayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const dailyGameId = (day: string) => `daily-${day}`;

// Small seeded generator (mulberry32), so a date always gives the same tiles.
function seededRandom(seedText: string): () => number {
  let seed = 2166136261;
  for (const char of seedText) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// There's no dumping in the daily, so skip hands that would be miserable.
function isFairHand(letters: string[]): boolean {
  const count = (set: string) => letters.filter((letter) => set.includes(letter)).length;
  const vowels = count('AEIOU');
  return vowels >= 7 && vowels <= 10 && count('JQXZ') <= 1 && count('VWK') <= 2 && count('Q') === 0;
}

// The same 21 tiles for everyone on a given day, with nothing left to draw.
export function createDailyGame(day: string): SoloGame {
  const random = seededRandom(`bananas ${day}`);
  const bag = INITIAL_LETTER_DISTRIBUTION.flatMap(({ letter, count }) =>
    Array<string>(count).fill(letter)
  );
  let letters: string[];
  do {
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    letters = bag.slice(0, DAILY_TILES);
  } while (!isFairHand(letters));

  return {
    tiles: [],
    playerHand: letters.map((letter, i) => ({ id: `hand-${i + 1}`, letter })),
    letterBag: INITIAL_LETTER_DISTRIBUTION.map(({ letter }) => ({ letter, count: 0 })),
    tileCounter: DAILY_TILES + 1,
  };
}
