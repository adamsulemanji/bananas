'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DndContext } from '@dnd-kit/core';
import BoardValidation from '@/app/components/BoardValidation';
import GameBoard from '@/app/components/GameBoard';
import SelectionHint from '@/app/components/SelectionHint';
import TileDragOverlay from '@/app/components/TileDragOverlay';
import TilePalette from '@/app/components/TilePalette';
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
      <main className="min-h-screen flex items-center justify-center">
        <p style={{ color: 'var(--text2)' }}>Loading game…</p>
      </main>
    );
  }

  const { winner, players, remainingTiles, you } = currentRoom;

  if (winner) {
    const won = winner.id === you;
    return (
      <main className="min-h-screen p-4 flex items-center justify-center bg-texture">
        <div className="card animate-fadeIn text-center p-10 max-w-sm w-full">
          <h1 className="text-4xl font-black mb-3" style={{ color: 'var(--lime)' }}>
            {won ? 'You won!' : `${winner.name} won!`}
          </h1>
          <p className="mb-6" style={{ color: 'var(--text2)' }}>
            {winner.reason === 'forfeit'
              ? 'Everyone else left the game.'
              : won
                ? 'You finished your board first.'
                : 'Better luck next time.'}
          </p>
          <button onClick={leave} className="btn-primary">
            Back to Home
          </button>
        </div>
      </main>
    );
  }

  const isLastRound = remainingTiles < players.length;
  const isStuck =
    playerHand.length === 0 && !validation.isValid && validation.dictionary === 'ready';

  let status = 'Use every tile in one connected crossword to call PEEL.';
  if (!isConnected) status = 'Connection lost. Reconnecting…';
  else if (error) status = error;
  else if (notice) status = notice.text;
  else if (isStuck) status = 'Fix the invalid or disconnected words to PEEL.';
  else if (isLastRound) status = 'Last round! The next player to finish wins.';
  const isWarning = !isConnected || error !== null;

  return (
    <main className="min-h-screen p-4 bg-texture">
      <div className="w-full max-w-7xl mx-auto">
        <div
          className="flex justify-between items-center mb-3 py-3"
          style={{ borderBottom: '1.5px solid var(--border)' }}
        >
          <h1 className="text-base font-bold tracking-tight">Bananagrams</h1>
          <button
            onClick={() => {
              if (window.confirm('Leave the game? Your tiles go back in the bag.')) leave();
            }}
            className="text-xs font-semibold uppercase tracking-wider cursor-pointer"
            style={{ color: 'var(--text2)' }}
          >
            Leave
          </button>
        </div>

        <p
          role="status"
          className="mb-3 px-3 py-2 rounded-lg text-sm"
          style={{
            background: isWarning ? 'var(--red-bg)' : 'var(--lime-bg)',
            color: isWarning ? 'var(--red)' : 'var(--lime)',
          }}
        >
          {status}
        </p>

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
              <div className="card p-4">
                <p className="label">Players</p>
                <ul className="space-y-2">
                  {players.map((player) => {
                    const isYou = player.id === you;
                    const hand = isYou ? playerHand.length : player.handSize;
                    const board = isYou ? tiles.length : player.boardSize;
                    return (
                      <li
                        key={player.id}
                        className="flex justify-between text-sm"
                        style={{ opacity: player.isConnected ? 1 : 0.5 }}
                      >
                        <span className="font-semibold truncate">
                          {player.name}
                          {isYou && ' (you)'}
                        </span>
                        <span className="shrink-0" style={{ color: 'var(--text2)' }}>
                          {player.isConnected ? `${hand} hand · ${board} board` : 'Reconnecting…'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <BoardValidation validation={validation} tileCount={tiles.length} />
            </aside>
          </div>
          <TileDragOverlay {...table.overlayProps} />
        </DndContext>
      </div>
    </main>
  );
}
