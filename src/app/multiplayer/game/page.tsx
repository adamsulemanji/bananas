'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import GameBoard from '@/app/components/GameBoard';
import GameResults from '@/app/components/GameResults';
import PeelShout from '@/app/components/PeelShout';
import SelectionHint from '@/app/components/SelectionHint';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
import { useSocket } from '@/contexts/SocketContext';
import { useBoardValidation } from '@/hooks/useBoardValidation';
import { useMultiplayerGameState } from '@/hooks/useMultiplayerGameState';
import { useTileTable } from '@/hooks/useTileTable';
import { MultiplayerRoom } from '@/types/multiplayer';
import { REFILL_AMOUNT } from '@/utils/config';

export default function MultiplayerGamePage() {
  const router = useRouter();
  const {
    currentRoom,
    status: connection,
    notice,
    callPeel,
    playAgain,
    dumpTile,
    leaveRoom,
  } = useSocket();
  const isConnected = connection === 'connected';
  const { isLoaded, gameKey, tiles, playerHand, update } = useMultiplayerGameState();
  const [error, setError] = useState<string | null>(null);
  // Kept as it was at the end, so you can go on looking at the boards after
  // someone leaves or takes the room back to the lobby.
  const [finished, setFinished] = useState<MultiplayerRoom | null>(null);

  const validation = useBoardValidation(tiles);
  const dump = useCallback(
    async (tileId: string) => {
      const reply = await dumpTile(tileId);
      if (!reply.success) setError(reply.error ?? 'Could not dump that tile');
    },
    [dumpTile]
  );
  const canDump = isConnected && (currentRoom?.remainingTiles ?? 0) >= REFILL_AMOUNT;
  const table = useTileTable({
    tiles,
    playerHand,
    gameKey,
    update,
    onDump: dump,
    canDump,
  });

  useEffect(() => {
    if (connection === 'idle') router.replace('/');
    else if (currentRoom?.gameState === 'finished') setFinished((prev) => prev ?? currentRoom);
    else if (currentRoom?.gameState === 'playing') setFinished(null);
    else if (currentRoom && !finished) {
      router.replace(`/multiplayer/lobby?pin=${currentRoom.pin}`);
    }
  }, [connection, currentRoom, finished, router]);

  // Peel as soon as the last tile lands on a valid board. This runs once per
  // finished board, and sends that board along so the server always judges the
  // layout on screen.
  const isRoundComplete =
    isConnected &&
    isLoaded &&
    currentRoom?.gameState === 'playing' &&
    playerHand.length === 0 &&
    validation.isValid;
  useEffect(() => {
    if (!isRoundComplete) return;
    callPeel(tiles).then((reply) => {
      if (reply.error) setError(reply.error);
    });
  }, [isRoundComplete, tiles, callPeel]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  const leave = () => {
    leaveRoom();
    router.push('/');
  };

  if (currentRoom && currentRoom.gameState !== 'playing' && (finished || currentRoom.winner)) {
    return (
      <GameResults
        room={finished ?? currentRoom}
        isRematchOn={currentRoom.gameState === 'waiting'}
        isAlone={currentRoom.players.length < 2}
        error={error}
        onLeave={leave}
        onPlayAgain={async () => {
          const reply = await playAgain();
          if (reply.success) router.replace(`/multiplayer/lobby?pin=${currentRoom.pin}`);
          else setError(reply.error ?? 'Could not start a rematch');
        }}
      />
    );
  }

  if (!currentRoom || !isLoaded) {
    return (
      <main className="table-top flex items-center justify-center">
        <p className="font-display text-2xl text-[#fff3d1]">Shaking up the tiles…</p>
      </main>
    );
  }

  const { players, remainingTiles, you } = currentRoom;

  const isLastRound = remainingTiles < players.length;
  const isStuck =
    playerHand.length === 0 && !validation.isValid && validation.dictionary === 'ready';

  let status = 'Use up all your tiles and everyone has to draw another.';
  if (!isConnected) status = 'Lost the connection. Getting you back in…';
  else if (error) status = error;
  else if (notice) status = notice.text;
  else if (isStuck) status = 'So close! Fix the words that aren’t right yet.';
  else if (isLastRound) status = 'The pouch is nearly empty! Next to finish wins.';
  const isWarning = !isConnected || error !== null;

  return (
    <main className="table-top table-page p-3 sm:p-5">
      <div className="table-frame w-full max-w-7xl mx-auto">
        <div className="table-bar flex items-center gap-4 mb-3">
          <p
            role="status"
            className="font-display flex-1 text-xl phone:text-base leading-tight"
            style={
              isWarning
                ? { background: 'var(--tomato)', color: '#fff', borderRadius: 10, padding: '6px 12px' }
                : { color: '#fff3d1' }
            }
          >
            {status}
          </p>
          <button
            onClick={() => {
              if (window.confirm('Leave the game? Your tiles go back in the pouch.')) leave();
            }}
            className="btn-quiet text-[#fff3d1]"
          >
            Leave
          </button>
        </div>

        <DndContext {...table.dndProps}>
          <div className="table-layout flex flex-col lg:flex-row gap-4">
            <div className="table-main flex-1 min-w-0">
              <TilePalette
                {...table.handProps}
                remainingTiles={remainingTiles}
                canDump={canDump}
              />
              <GameBoard {...table.boardProps} invalidTileIds={validation.invalidTileIds} />
              <SelectionHint count={table.selectedIds.length} />
            </div>

            <aside className="table-side w-full lg:w-64 space-y-3 lg:sticky lg:top-2 lg:self-start">
              <ul className="table-players note p-4 space-y-3">
                {players.map((player) => {
                  const isYou = player.id === you;
                  const hand = isYou ? playerHand.length : player.handSize;
                  const total = hand + (isYou ? tiles.length : player.boardSize);
                  return (
                    <li key={player.id} style={{ opacity: player.isConnected ? 1 : 0.5 }}>
                      <div className="flex justify-between items-baseline gap-2">
                        <span className="font-display text-lg truncate">
                          {isYou ? 'You' : player.name}
                        </span>
                        <span className="text-sm font-bold shrink-0">
                          {player.isConnected ? `${hand} to go` : 'dropped out…'}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full overflow-hidden bg-[var(--mat-line)]">
                        <div
                          className="h-full rounded-full bg-[var(--leaf)] transition-[width]"
                          style={{ width: `${total > 0 ? ((total - hand) / total) * 100 : 0}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <BoardValidation validation={validation} tileCount={tiles.length} />
            </aside>
          </div>
          <TileDragOverlay {...table.overlayProps} />
        </DndContext>
        {notice?.isPeel && <PeelShout key={notice.text + remainingTiles} />}
      </div>
    </main>
  );
}
