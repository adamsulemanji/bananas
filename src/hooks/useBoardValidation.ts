'use client';

import { useEffect, useMemo, useState } from 'react';
import { BoardTile } from '@/utils/gameUtils';
import { wordValidator } from '@/utils/wordValidator';
import {
  areAllTilesConnected,
  extractWordsFromBoard,
  ExtractedWord,
  getIsolatedTiles,
  isBoxed,
} from '@/utils/wordExtraction';

export type DictionaryStatus = 'loading' | 'ready' | 'error';

export interface BoardValidationResult {
  dictionary: DictionaryStatus;
  isValid: boolean;
  isConnected: boolean;
  validWords: ExtractedWord[];
  invalidWords: ExtractedWord[]; // not in the dictionary, or a two-letter word outside a box
  onlyNeedsBox: boolean; // every invalid word is real, just too short where it is
  isolatedTiles: BoardTile[];
  invalidTileIds: Set<string>;
}

const RETRY_MS = 5000;

export function useDictionary(): DictionaryStatus {
  const [status, setStatus] = useState<DictionaryStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout>;
    const load = () =>
      wordValidator.load().then(
        () => !cancelled && setStatus('ready'),
        (error) => {
          console.error('Failed to load dictionary:', error);
          if (cancelled) return;
          setStatus('error');
          retry = setTimeout(load, RETRY_MS);
        }
      );
    load();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, []);

  return status;
}

// Computed during render, so the result always describes the tiles on screen.
// Auto-draw, auto-peel and win checks rely on it never lagging behind a move.
export function useBoardValidation(tiles: BoardTile[]): BoardValidationResult {
  const dictionary = useDictionary();

  return useMemo(() => {
    const words = extractWordsFromBoard(tiles);
    const isReady = dictionary === 'ready';
    const isReal = (w: ExtractedWord) => wordValidator.isValidWord(w.word);
    const isAllowed = (w: ExtractedWord) => isReal(w) && (w.word.length > 2 || isBoxed(w, tiles));
    const validWords = isReady ? words.filter(isAllowed) : [];
    const invalidWords = isReady ? words.filter((w) => !isAllowed(w)) : [];
    const isolatedTiles = getIsolatedTiles(tiles);
    const isConnected = areAllTilesConnected(tiles);

    return {
      dictionary,
      isValid:
        isReady &&
        words.length > 0 &&
        invalidWords.length === 0 &&
        isolatedTiles.length === 0 &&
        isConnected,
      isConnected,
      validWords,
      invalidWords,
      onlyNeedsBox: invalidWords.length > 0 && invalidWords.every(isReal),
      isolatedTiles,
      invalidTileIds: new Set([
        ...invalidWords.flatMap((word) => word.tiles.map((tile) => tile.tileId)),
        ...isolatedTiles.map((tile) => tile.id),
      ]),
    };
  }, [tiles, dictionary]);
}
