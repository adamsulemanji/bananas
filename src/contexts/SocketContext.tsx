'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BoardTile, MultiplayerRoom, SeatReply, ServerReply } from '@/types/multiplayer';
import { GameSocket } from '@/utils/gameSocket';

// 'connected' means connected and, if we had a seat in a room, back in it.
// 'idle' means there is no room to be connected to.
type ConnectionStatus = 'idle' | 'connecting' | 'connected';

interface SocketContextType {
  status: ConnectionStatus;
  currentRoom: MultiplayerRoom | null;
  // The latest thing worth telling the player, such as someone calling peel.
  notice: { text: string; isPeel?: boolean } | null;

  createRoom: (playerName: string) => Promise<SeatReply>;
  joinRoom: (pin: string, playerName: string) => Promise<SeatReply>;
  leaveRoom: () => void;
  toggleReady: () => void;
  startGame: () => Promise<ServerReply>;
  playAgain: () => Promise<ServerReply>;
  kickPlayer: (playerId: string) => Promise<ServerReply>;
  callPeel: (boardTiles: BoardTile[]) => Promise<ServerReply>;
  dumpTile: (tileId: string) => Promise<ServerReply>;
  updateBoard: (boardTiles: BoardTile[]) => void;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

// Per tab, so two tabs can play as two different people.
const SEAT_KEY = 'bananagrams_seat';
const CONNECT_TIMEOUT_MS = 10000;
// Slightly longer than the server holds a disconnected player's seat.
const SEAT_EXPIRY_MS = 32000;

function readSeat(): { pin: string; token: string } | null {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const socketRef = useRef<GameSocket | null>(null);
  const waitingForOpen = useRef<(() => void)[]>([]);
  const boardSeq = useRef(0);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [currentRoom, setCurrentRoom] = useState<MultiplayerRoom | null>(null);
  const [notice, setNotice] = useState<{ text: string; isPeel?: boolean } | null>(null);

  const giveUpSeat = useCallback((text?: string) => {
    sessionStorage.removeItem(SEAT_KEY);
    socketRef.current?.close();
    setCurrentRoom(null);
    setStatus('idle');
    if (text) setNotice({ text });
  }, []);

  useEffect(() => {
    const onOpen = async () => {
      const seat = readSeat();
      if (seat) {
        const reply = await socket.request('rejoinRoom', seat.pin, seat.token);
        if (!socket.isOpen) return; // dropped again; the next connection retries
        if (!reply.success) {
          giveUpSeat(reply.error);
          return;
        }
      }
      setStatus('connected');
      waitingForOpen.current.splice(0).forEach((resolve) => resolve());
    };

    const onEvent = (event: string, data: unknown) => {
      const { callerName, playerName } = (data ?? {}) as Record<string, string>;
      switch (event) {
        case 'roomUpdate': {
          const room = data as MultiplayerRoom;
          // Updates can arrive out of order. Version 0 answers a rejoin that
          // changed nothing.
          setCurrentRoom((prev) =>
            prev?.id === room.id && room.version > 0 && room.version < prev.version ? prev : room
          );
          break;
        }
        case 'peelCalled':
          setNotice({ text: `${callerName} called PEEL! Everyone draws a tile.`, isPeel: true });
          break;
        case 'playerDumped':
          setNotice({ text: `${playerName} dumped a tile.` });
          break;
        case 'playerLeft':
          setNotice({ text: `${playerName} left.` });
          break;
        case 'kicked':
          giveUpSeat('The host removed you from the room.');
          break;
        case 'replaced':
          giveUpSeat('This game was opened in another tab.');
          break;
      }
    };

    const { protocol, host } = window.location;
    const url = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;
    const socket = new GameSocket(url, { onOpen, onEvent, onClose: () => setStatus('connecting') });
    socketRef.current = socket;

    if (readSeat()) socket.connect();
    else setStatus('idle');
    return () => socket.close();
  }, [giveUpSeat]);

  // The server only clears out missing players when it hears from someone, so
  // check back once a disconnected player's time is up.
  const someoneIsGone =
    currentRoom?.gameState !== 'finished' &&
    (currentRoom?.players.some((player) => !player.isConnected) ?? false);
  useEffect(() => {
    if (!someoneIsGone) return;
    const timer = setInterval(() => void socketRef.current?.request('refresh'), SEAT_EXPIRY_MS);
    return () => clearInterval(timer);
  }, [someoneIsGone]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const actions = useMemo(() => {
    const request = (event: string, ...args: unknown[]) =>
      socketRef.current!.request(event, ...args);

    const takeSeat = async (event: string, ...args: string[]): Promise<SeatReply> => {
      const socket = socketRef.current!;
      if (!socket.isOpen) {
        setStatus('connecting');
        const opened = await new Promise<boolean>((resolve) => {
          waitingForOpen.current.push(() => resolve(true));
          setTimeout(() => resolve(false), CONNECT_TIMEOUT_MS);
          socket.connect();
        });
        if (!opened) {
          giveUpSeat();
          return { success: false, error: 'Could not reach the server' };
        }
      }
      const reply = await socket.request<SeatReply>(event, ...args);
      if (reply.success) {
        sessionStorage.setItem(SEAT_KEY, JSON.stringify({ pin: reply.pin, token: reply.token }));
      } else if (!readSeat()) {
        giveUpSeat(); // don't hold a connection open for nothing
      }
      return reply;
    };

    // Always increasing, even across refreshes, so the server can tell which
    // layout is newest.
    const nextSeq = () => (boardSeq.current = Math.max(boardSeq.current + 1, Date.now()));

    return {
      createRoom: (name: string) => takeSeat('createRoom', name),
      joinRoom: (pin: string, name: string) => takeSeat('joinRoom', pin, name),
      leaveRoom: () => {
        const left = request('leaveRoom');
        sessionStorage.removeItem(SEAT_KEY);
        setCurrentRoom(null);
        void left.then(() => {
          if (!readSeat()) giveUpSeat();
        });
      },
      toggleReady: () => void request('toggleReady'),
      startGame: () => request('startGame'),
      playAgain: () => request('playAgain'),
      kickPlayer: (playerId: string) => request('kickPlayer', playerId),
      callPeel: (boardTiles: BoardTile[]) => request('peel', boardTiles, nextSeq()),
      dumpTile: (tileId: string) => request('dump', tileId),
      updateBoard: (boardTiles: BoardTile[]) =>
        void request('updateBoard', boardTiles, nextSeq()),
    };
  }, [giveUpSeat]);

  const value = useMemo(
    () => ({ status, currentRoom, notice, ...actions }),
    [status, currentRoom, notice, actions]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};
