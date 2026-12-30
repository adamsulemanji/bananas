'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import GameBoard from '@/app/components/GameBoard';
import SelectionHint from '@/app/components/SelectionHint';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
import TileWord from '@/app/components/TileWord';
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
    return <main className="table-top" />;
  }

  if (result) {
    return (
      <main className="pouch p-6 flex items-center justify-center">
        <div className="pop-in text-center max-w-sm">
          <h1 className="flex justify-center mb-6">
            <TileWord word="BANANAS!" size={42} />
          </h1>
          <p className="text-lg mb-6">
            You used up all 144 tiles in{' '}
            <strong>
              {Math.floor(result.seconds / 60)}m {result.seconds % 60}s
            </strong>
            .
          </p>
          <p className="font-display text-5xl">{result.score.toLocaleString()}</p>
          <p className="mb-8">points</p>
          <div className="flex justify-center gap-3">
            <button onClick={reset} className="btn btn-go">
              Play again
            </button>
            <button onClick={() => router.push('/')} className="btn btn-plain">
              Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="table-top p-3 sm:p-5">
      <div className="w-full max-w-7xl mx-auto">
        <div className="flex justify-between items-center gap-4 mb-3 font-bold text-[#fff3d1]">
          <button onClick={() => router.push('/')} className="btn-quiet">
            Home
          </button>
          <p className={saveFailed ? 'rounded px-2 bg-[var(--tomato)]' : ''}>
            {saveFailed ? "Couldn't save your game" : `Saved as game ${pin}`}
          </p>
          <button
            onClick={() => {
              if (window.confirm('Tip everything back in the pouch and start over?')) reset();
            }}
            className="btn-quiet"
          >
            Start over
          </button>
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
