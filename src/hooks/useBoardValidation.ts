'use client';

import { useEffect, useMemo, useState } from 'react';
import { BoardTile } from '@/utils/gameUtils';
import { wordValidator } from '@/utils/wordValidator';
import {
  areAllTilesConnected,
  extractWordsFromBoard,
  ExtractedWord,
  getIsolatedTiles,
} from '@/utils/wordExtraction';

export type DictionaryStatus = 'loading' | 'ready' | 'error';

export interface BoardValidationResult {
  dictionary: DictionaryStatus;
  isValid: boolean;
  isConnected: boolean;
  validWords: ExtractedWord[];
  invalidWords: ExtractedWord[];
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
    const validWords = isReady ? words.filter((w) => wordValidator.isValidWord(w.word)) : [];
    const invalidWords = isReady ? words.filter((w) => !wordValidator.isValidWord(w.word)) : [];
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
      isolatedTiles,
      invalidTileIds: new Set([
        ...invalidWords.flatMap((word) => word.tiles.map((tile) => tile.tileId)),
        ...isolatedTiles.map((tile) => tile.id),
      ]),
    };
  }, [tiles, dictionary]);
}
