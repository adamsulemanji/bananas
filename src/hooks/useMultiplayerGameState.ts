'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSocket } from '@/contexts/SocketContext';
import { applyDrop, applyTranspose, Placement, reconcile } from '@/utils/placement';

const EMPTY: Placement = { tiles: [], playerHand: [] };

// The server owns which tiles you have; this hook owns where you've put them.
// Every room update is reconciled into the local placement, and every local
// change to the board is sent back.
export function useMultiplayerGameState() {
  const { currentRoom, status, updateBoard } = useSocket();
  const isConnected = status === 'connected';
  const [local, setLocal] = useState<{ roomId: string | null; placement: Placement }>({
    roomId: null,
    placement: EMPTY,
  });

  useEffect(() => {
    const me = currentRoom?.players.find((player) => player.id === currentRoom.you);
    if (!currentRoom || !me || currentRoom.gameState === 'waiting') return;

    setLocal((prev) => {
      if (prev.roomId !== currentRoom.id) {
        // First update for this game, or a page refresh: take the server's layout.
        return {
          roomId: currentRoom.id,
          placement: { tiles: me.boardTiles, playerHand: me.tiles },
        };
      }
      const placement = reconcile(prev.placement, me);
      return placement === prev.placement ? prev : { ...prev, placement };
    });
  }, [currentRoom]);

  const { roomId, placement } = local;
  const { tiles, playerHand } = placement;

  // Runs again after a reconnect, so moves made while offline get through.
  useEffect(() => {
    if (roomId && isConnected) updateBoard(tiles);
  }, [roomId, isConnected, tiles, updateBoard]);

  const update = useCallback((change: (placement: Placement) => Placement) => {
    setLocal((prev) => {
      const next = change(prev.placement);
      return next === prev.placement ? prev : { ...prev, placement: next };
    });
  }, []);

  const drop = useCallback(
    (activeId: string, overId: string, selectedIds: string[]) =>
      update((prev) => applyDrop(prev, activeId, overId, selectedIds)),
    [update]
  );
  const transpose = useCallback(
    (selectedIds: string[]) => update((prev) => applyTranspose(prev, selectedIds)),
    [update]
  );

  return { isLoaded: roomId !== null, tiles, playerHand, drop, transpose };
}
