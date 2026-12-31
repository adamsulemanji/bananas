'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import Confetti from '@/app/components/Confetti';
import GameBoard from '@/app/components/GameBoard';
import MiniBoard from '@/app/components/MiniBoard';
import PeelShout from '@/app/components/PeelShout';
import SelectionHint from '@/app/components/SelectionHint';
import ShareButton from '@/app/components/ShareButton';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
import TileWord from '@/app/components/TileWord';
import { useBoardValidation } from '@/hooks/useBoardValidation';
import { useGameState } from '@/hooks/useGameState';
import { useTileTable } from '@/hooks/useTileTable';
import { dailyGameId, todayKey } from '@/utils/daily';
import { formatTime } from '@/utils/share';
import { playSound } from '@/utils/sounds';
import { canDump, countBag } from '@/utils/soloGame';

function SoloGame() {
  const id = useSearchParams().get('id') ?? '';
  // /game?id=daily is always today's puzzle
  const gameId = useMemo(() => (id === 'daily' ? dailyGameId(todayKey()) : id), [id]);
  const router = useRouter();
  const { status, saveFailed, pin, daily, result, game, place, dump, refill, finish, reset } =
    useGameState(gameId);
  const [gamesStarted, setGamesStarted] = useState(0);
  const [peels, setPeels] = useState(0);
  const { tiles, playerHand } = game;

  const validation = useBoardValidation(tiles);
  const table = useTileTable({
    tiles,
    playerHand,
    gameKey: `${gameId}:${gamesStarted}`,
    update: place,
    onDump: dump,
    canDump: canDump(game),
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
    if (remaining > 0) {
      refill();
      setPeels((count) => count + 1);
    } else {
      finish();
      playSound('win');
    }
  }, [isRoundComplete, remaining, refill, finish]);

  const startOver = () => {
    reset();
    setPeels(0);
    setGamesStarted((count) => count + 1);
  };

  if (status !== 'ready') {
    return <main className="table-top" />;
  }

  if (result) {
    return (
      <main className="pouch p-6 flex items-center justify-center">
        <Confetti />
        <div className="pop-in relative text-center max-w-sm">
          <h1 className="flex justify-center mb-6">
            <TileWord word="BANANAS!" size={42} />
          </h1>
          {daily ? (
            <>
              <p className="text-lg">You solved today&rsquo;s puzzle in</p>
              <p className="font-display text-5xl mb-4">{formatTime(result.seconds)}</p>
              <p className="mb-6">There&rsquo;s a new one tomorrow.</p>
            </>
          ) : (
            <>
              <p className="text-lg mb-4">
                You used up all 144 tiles in <strong>{formatTime(result.seconds)}</strong>.
              </p>
              <p className="font-display text-5xl">{result.score.toLocaleString()}</p>
              <p className="mb-6">points</p>
            </>
          )}
          <div className="mb-8">
            <MiniBoard tiles={tiles} />
          </div>
          <div className="flex justify-center gap-3">
            {daily ? (
              <ShareButton
                label="Share my time"
                text={`I solved today's Bananagrams in ${formatTime(result.seconds)}. Beat that!`}
                path="/game?id=daily"
              />
            ) : (
              <button onClick={startOver} className="btn btn-go">
                Play again
              </button>
            )}
            <button onClick={() => router.push('/')} className="btn btn-plain">
              Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="table-top table-page p-3 sm:p-5">
      <div className="table-frame w-full max-w-7xl mx-auto">
        <div className="table-bar flex justify-between items-center gap-4 mb-3 font-bold text-[#fff3d1]">
          <button onClick={() => router.push('/')} className="btn-quiet">
            Home
          </button>
          <p className={saveFailed ? 'rounded px-2 bg-[var(--tomato)]' : ''}>
            {saveFailed
              ? "Couldn't save your game"
              : daily
                ? 'Today’s puzzle'
                : `Saved as game ${pin}`}
          </p>
          {daily ? (
            <span className="w-12" />
          ) : (
            <button
              onClick={() => {
                if (window.confirm('Tip everything back in the pouch and start over?')) startOver();
              }}
              className="btn-quiet"
            >
              Start over
            </button>
          )}
        </div>

        <DndContext {...table.dndProps}>
          <div className="table-layout flex flex-col lg:flex-row gap-4">
            <div className="table-main flex-1 min-w-0">
              <TilePalette
                {...table.handProps}
                remainingTiles={remaining}
                canDump={canDump(game)}
                hasPouch={!daily}
              />
              <GameBoard {...table.boardProps} invalidTileIds={validation.invalidTileIds} />
              <SelectionHint count={table.selectedIds.length} />
            </div>
            <aside className="table-side w-full lg:w-64 space-y-3 lg:sticky lg:top-2 lg:self-start">
              <BoardValidation validation={validation} tileCount={tiles.length} />
            </aside>
          </div>
          <TileDragOverlay {...table.overlayProps} />
        </DndContext>
        {peels > 0 && <PeelShout key={peels} />}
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
