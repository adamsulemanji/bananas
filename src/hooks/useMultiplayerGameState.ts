'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSocket } from '@/contexts/SocketContext';
import { Placement, reconcile } from '@/utils/placement';

const EMPTY: Placement = { tiles: [], playerHand: [] };
// Quick runs of moves, like typing a word, go to the server as one update.
const SEND_DELAY_MS = 150;

// The server owns which tiles you have; this hook owns where you've put them.
// Every room update is reconciled into the local placement, and every local
// change to the board is sent back.
export function useMultiplayerGameState() {
  const { currentRoom, status, updateBoard } = useSocket();
  const isPlaying = currentRoom?.gameState === 'playing';
  const canSend = status === 'connected' && isPlaying;
  const gameKey = currentRoom ? `${currentRoom.id}:${currentRoom.round}` : '';
  const [local, setLocal] = useState<{ gameKey: string; placement: Placement }>({
    gameKey: '',
    placement: EMPTY,
  });

  useEffect(() => {
    const me = currentRoom?.players.find((player) => player.id === currentRoom.you);
    if (!me || !isPlaying) return;

    setLocal((prev) => {
      if (prev.gameKey !== gameKey) {
        // First update for this game, or a page refresh: take the server's layout.
        return { gameKey, placement: { tiles: me.boardTiles, playerHand: me.tiles } };
      }
      const placement = reconcile(prev.placement, me);
      return placement === prev.placement ? prev : { ...prev, placement };
    });
  }, [currentRoom, isPlaying, gameKey]);

  // False until the tiles are this round's, so a finished board from the last
  // round can never count towards the next one.
  const isLoaded = gameKey !== '' && local.gameKey === gameKey;
  const { tiles, playerHand } = local.placement;

  // Runs again after a reconnect, so moves made while offline get through.
  useEffect(() => {
    if (!isLoaded || !canSend) return;
    let sent = false;
    const send = () => {
      if (!sent) updateBoard(tiles);
      sent = true;
    };
    const timer = setTimeout(send, SEND_DELAY_MS);
    window.addEventListener('pagehide', send); // don't lose a move to a refresh
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', send);
    };
  }, [isLoaded, canSend, tiles, updateBoard]);

  const update = useCallback((change: (placement: Placement) => Placement) => {
    setLocal((prev) => {
      const next = change(prev.placement);
      return next === prev.placement ? prev : { ...prev, placement: next };
    });
  }, []);

  return { isLoaded, gameKey, tiles, playerHand, update };
}
