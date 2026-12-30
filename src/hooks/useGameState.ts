'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deserializeGameState,
  getGameSession,
  saveGameSession,
  serializeGameState,
} from '@/utils/gameSession';
import { applyDrop, applyTranspose } from '@/utils/placement';
import { createSoloGame, drawTiles, dumpTile, SoloGame } from '@/utils/soloGame';
import { REFILL_AMOUNT } from '@/utils/config';

export interface SoloResult {
  score: number;
  seconds: number;
}

interface LoadedGame {
  pin: string;
  game: SoloGame;
  result: SoloResult | null;
}

const EMPTY_GAME: SoloGame = { tiles: [], playerHand: [], letterBag: [], tileCounter: 1 };

function restoreGame(saved: unknown): SoloGame {
  if (typeof saved === 'string' && saved.length > 0) {
    try {
      const game: SoloGame = deserializeGameState(saved);
      if (game.tiles.length + game.playerHand.length > 0) return game;
    } catch (error) {
      console.error('Saved game is unreadable, starting over:', error);
    }
  }
  return createSoloGame();
}

// Loads, plays and saves one solo game. `status` is 'missing' when there is no
// saved session with this id.
export function useGameState(gameId: string) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [loaded, setLoaded] = useState<LoadedGame | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  // Play time carries over between visits rather than restarting on each load.
  const clock = useRef({ base: 0, since: 0 });
  const elapsedSeconds = () =>
    clock.current.base + Math.floor((Date.now() - clock.current.since) / 1000);

  useEffect(() => {
    const session = getGameSession(gameId);
    if (!session) {
      setStatus('missing');
      return;
    }
    clock.current = { base: session.elapsedSeconds ?? 0, since: Date.now() };
    setLoaded({
      pin: session.pin,
      game: restoreGame(session.gameState),
      result: session.isCompleted
        ? { score: session.finalScore ?? 0, seconds: session.completionTime ?? 0 }
        : null,
    });
    setStatus('ready');
  }, [gameId]);

  // Save on every change, so leaving right after a move can't lose it.
  const save = useCallback(() => {
    const session = loaded && getGameSession(gameId);
    if (!session) return;
    try {
      saveGameSession({
        ...session,
        gameState: serializeGameState(loaded.game),
        lastSaved: new Date(),
        elapsedSeconds: elapsedSeconds(),
        isCompleted: loaded.result !== null,
        finalScore: loaded.result?.score,
        completionTime: loaded.result?.seconds,
      });
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [gameId, loaded]);

  // Also save on the way out, to record time spent thinking since the last move.
  useEffect(() => {
    save();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [save]);

  const update = useCallback((change: (game: SoloGame) => SoloGame) => {
    setLoaded((prev) => {
      if (!prev) return prev;
      const game = change(prev.game);
      return game === prev.game ? prev : { ...prev, game };
    });
  }, []);

  const drop = useCallback(
    (activeId: string, overId: string, selectedIds: string[]) =>
      update((game) => applyDrop(game, activeId, overId, selectedIds)),
    [update]
  );
  const transpose = useCallback(
    (selectedIds: string[]) => update((game) => applyTranspose(game, selectedIds)),
    [update]
  );
  const dump = useCallback((id: string) => update((game) => dumpTile(game, id)), [update]);
  const refill = useCallback(() => update((game) => drawTiles(game, REFILL_AMOUNT)), [update]);

  const finish = useCallback(() => {
    const seconds = elapsedSeconds();
    const score = 10000 + Math.max(0, 3600 - seconds) * 10; // bonus for beating an hour
    setLoaded((prev) => prev && { ...prev, result: { score, seconds } });
  }, []);

  const reset = useCallback(() => {
    clock.current = { base: 0, since: Date.now() };
    const game = createSoloGame();
    setLoaded((prev) => prev && { ...prev, game, result: null });
  }, []);

  return {
    status,
    saveFailed,
    pin: loaded?.pin ?? null,
    result: loaded?.result ?? null,
    game: loaded?.game ?? EMPTY_GAME,
    drop,
    transpose,
    dump,
    refill,
    finish,
    reset,
  };
}
