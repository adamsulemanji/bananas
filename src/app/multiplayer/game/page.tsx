'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import GameBoard from '@/app/components/GameBoard';
import SelectionHint from '@/app/components/SelectionHint';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
import TileWord from '@/app/components/TileWord';
import { useSocket } from '@/contexts/SocketContext';
import { useBoardValidation } from '@/hooks/useBoardValidation';
import { useMultiplayerGameState } from '@/hooks/useMultiplayerGameState';
import { useTileTable } from '@/hooks/useTileTable';
import { REFILL_AMOUNT } from '@/utils/config';

export default function MultiplayerGamePage() {
  const router = useRouter();
  const {
    currentRoom,
    status: connection,
    notice,
    callPeel,
    dumpTile,
    leaveRoom,
  } = useSocket();
  const isConnected = connection === 'connected';
  const { isLoaded, tiles, playerHand, drop, transpose } = useMultiplayerGameState();
  const [error, setError] = useState<string | null>(null);

  const validation = useBoardValidation(tiles);
  const dump = useCallback(
    async (tileId: string) => {
      const reply = await dumpTile(tileId);
      if (!reply.success) setError(reply.error ?? 'Could not dump that tile');
    },
    [dumpTile]
  );
  const table = useTileTable({
    tiles,
    playerHand,
    onDrop: drop,
    onTranspose: transpose,
    onDump: dump,
  });

  useEffect(() => {
    if (connection === 'idle') router.replace('/');
    else if (currentRoom?.gameState === 'waiting') {
      router.replace(`/multiplayer/lobby?pin=${currentRoom.pin}`);
    }
  }, [connection, currentRoom, router]);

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

  if (!currentRoom || !isLoaded) {
    return (
      <main className="table-top flex items-center justify-center">
        <p className="font-display text-2xl text-[#fff3d1]">Shaking up the tiles…</p>
      </main>
    );
  }

  const { winner, players, remainingTiles, you } = currentRoom;

  if (winner) {
    const won = winner.id === you;
    return (
      <main className="pouch p-6 flex items-center justify-center">
        <div className="pop-in text-center max-w-md">
          <h1 className="mb-4">
            {won ? (
              <span className="flex justify-center">
                <TileWord word="BANANAS!" size={42} />
              </span>
            ) : (
              <span className="font-display text-5xl">{winner.name} got it!</span>
            )}
          </h1>
          <p className="text-lg mb-8">
            {winner.reason === 'forfeit'
              ? 'Everyone else left, so this one goes to you.'
              : won
                ? 'You finished first. Nicely done.'
                : 'So close. Same again?'}
          </p>
          <button onClick={leave} className="btn btn-go">
            Back home
          </button>
        </div>
      </main>
    );
  }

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
    <main className="table-top p-3 sm:p-5">
      <div className="w-full max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-3">
          <p
            role="status"
            className="font-display flex-1 text-xl leading-tight"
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
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 min-w-0">
              <TilePalette
                playerHand={playerHand}
                remainingTiles={remainingTiles}
                canDump={isConnected && remainingTiles >= REFILL_AMOUNT}
              />
              <GameBoard {...table.boardProps} invalidTileIds={validation.invalidTileIds} />
              <SelectionHint count={table.selectedIds.length} />
            </div>

            <aside className="w-full lg:w-64 space-y-3 lg:sticky lg:top-2 lg:self-start">
              <ul className="note p-4 space-y-3">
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
      </div>
    </main>
  );
}
