'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import GameBoard from '@/app/components/GameBoard';
import SelectionHint from '@/app/components/SelectionHint';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
import { useBoardValidation } from '@/hooks/useBoardValidation';
import { useGameState } from '@/hooks/useGameState';
import { useTileTable } from '@/hooks/useTileTable';
import { canDump, countBag } from '@/utils/soloGame';

function SoloGame() {
  const gameId = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const { status, saveFailed, pin, result, game, drop, transpose, dump, refill, finish, reset } =
    useGameState(gameId);
  const { tiles, playerHand } = game;

  const validation = useBoardValidation(tiles);
  const table = useTileTable({
    tiles,
    playerHand,
    onDrop: drop,
    onTranspose: transpose,
    onDump: dump,
  });
  const remaining = countBag(game.letterBag);

  useEffect(() => {
    if (status === 'missing') router.replace('/');
  }, [status, router]);

  // Placing the last tile on a valid board draws more, or wins once the bag is empty.
  const isRoundComplete =
    status === 'ready' && !result && playerHand.length === 0 && validation.isValid;
  useEffect(() => {
    if (!isRoundComplete) return;
    if (remaining > 0) refill();
    else finish();
  }, [isRoundComplete, remaining, refill, finish]);

  if (status !== 'ready') {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p style={{ color: 'var(--text2)' }}>Loading game…</p>
      </main>
    );
  }

  if (result) {
    return (
      <main className="min-h-screen p-4 flex items-center justify-center bg-texture">
        <div
          className="text-center animate-fadeIn p-10 max-w-sm mx-auto rounded-xl"
          style={{ background: 'var(--surface)', border: '1.5px solid var(--border2)' }}
        >
          <h1 className="text-4xl font-black mb-3 tracking-tight" style={{ color: 'var(--lime)' }}>
            You won!
          </h1>
          <p className="text-base mb-6" style={{ color: 'var(--text2)' }}>
            Puzzle complete.
          </p>
          <div
            className="rounded-lg p-5 mb-6"
            style={{ background: 'var(--surface2)', border: '1.5px solid var(--border)' }}
          >
            <div className="text-3xl font-bold mb-1">{result.score.toLocaleString()}</div>
            <div className="text-sm" style={{ color: 'var(--text2)' }}>
              {Math.floor(result.seconds / 60)}m {result.seconds % 60}s
            </div>
          </div>
          <div className="space-y-2">
            <button onClick={reset} className="btn-primary">
              Play Again
            </button>
            <button onClick={() => router.push('/')} className="btn-secondary">
              Back to Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-4 bg-texture">
      <div className="w-full max-w-7xl mx-auto">
        <div
          className="flex justify-between items-center mb-4 py-3"
          style={{ borderBottom: '1.5px solid var(--border)' }}
        >
          <h1 className="text-base font-bold tracking-tight">Bananagrams</h1>
          <div className="flex items-center gap-4 text-xs" style={{ color: 'var(--text2)' }}>
            <span
              className="text-sm font-bold tracking-widest"
              style={{ fontFamily: 'var(--font-jetbrains)' }}
            >
              {pin}
            </span>
            <span style={saveFailed ? { color: 'var(--red)' } : undefined}>
              {saveFailed ? 'Save error' : 'Saved'}
            </span>
            <button
              onClick={() => {
                if (window.confirm('Reset the game? This will clear all tiles and start fresh.')) {
                  reset();
                }
              }}
              className="font-semibold uppercase tracking-wider cursor-pointer"
            >
              Reset
            </button>
            <button
              onClick={() => router.push('/')}
              className="font-semibold uppercase tracking-wider cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>

        <DndContext {...table.dndProps}>
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 min-w-0">
              <TilePalette
                playerHand={playerHand}
                remainingTiles={remaining}
                canDump={canDump(game)}
              />
              <GameBoard {...table.boardProps} invalidTileIds={validation.invalidTileIds} />
              <SelectionHint count={table.selectedIds.length} />
            </div>
            <aside className="w-full lg:w-64 space-y-3 lg:sticky lg:top-2 lg:self-start">
              <BoardValidation validation={validation} tileCount={tiles.length} />
            </aside>
          </div>
          <TileDragOverlay {...table.overlayProps} />
        </DndContext>
      </div>
    </main>
  );
}

export default function GamePage() {
  return (
    <Suspense>
      <SoloGame />
    </Suspense>
  );
}
