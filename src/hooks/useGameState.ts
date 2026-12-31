'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deserializeGameState,
  generatePin,
  GameSession,
  getGameSession,
  saveGameSession,
  serializeGameState,
} from '@/utils/gameSession';
import { createDailyGame, dailyGameId, todayKey } from '@/utils/daily';
import { Placement } from '@/utils/placement';
import { createSoloGame, drawTiles, dumpTile, SoloGame } from '@/utils/soloGame';
import { REFILL_AMOUNT } from '@/utils/config';

export interface SoloResult {
  score: number;
  seconds: number;
}

interface LoadedGame {
  pin: string;
  daily?: string;
  game: SoloGame;
  result: SoloResult | null;
}

const EMPTY_GAME: SoloGame = { tiles: [], playerHand: [], letterBag: [], tileCounter: 1 };

function restoreGame(saved: unknown, daily?: string): SoloGame {
  if (typeof saved === 'string' && saved.length > 0) {
    try {
      const game: SoloGame = deserializeGameState(saved);
      if (game.tiles.length + game.playerHand.length > 0) return game;
    } catch (error) {
      console.error('Saved game is unreadable, starting over:', error);
    }
  }
  return daily ? createDailyGame(daily) : createSoloGame();
}

// Today's puzzle is created the first time it's opened.
function openSession(gameId: string): GameSession | null {
  const existing = getGameSession(gameId);
  const daily = todayKey();
  if (existing || gameId !== dailyGameId(daily)) return existing;
  const now = new Date();
  const session = { gameId, pin: generatePin(), createdAt: now, lastSaved: now, gameState: '', daily };
  saveGameSession(session);
  return session;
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
    const session = openSession(gameId);
    if (!session) {
      setStatus('missing');
      return;
    }
    clock.current = { base: session.elapsedSeconds ?? 0, since: Date.now() };
    setLoaded({
      pin: session.pin,
      daily: session.daily,
      game: restoreGame(session.gameState, session.daily),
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

  const place = useCallback(
    (change: (placement: Placement) => Placement) =>
      update((game) => {
        const placement = { tiles: game.tiles, playerHand: game.playerHand };
        const next = change(placement);
        return next === placement ? game : { ...game, ...next };
      }),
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
    daily: loaded?.daily,
    result: loaded?.result ?? null,
    game: loaded?.game ?? EMPTY_GAME,
    place,
    dump,
    refill,
    finish,
    reset,
  };
}
