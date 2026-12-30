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
import { io, Socket } from 'socket.io-client';
import { BoardTile, MultiplayerRoom, SeatReply, ServerReply } from '@/types/multiplayer';

interface SocketContextType {
  // True once connected and, if we had a seat in a room, sitting in it again.
  isConnected: boolean;
  currentRoom: MultiplayerRoom | null;
  // The latest thing worth telling the player, such as someone calling peel.
  notice: { text: string } | null;

  createRoom: (playerName: string) => Promise<SeatReply>;
  joinRoom: (pin: string, playerName: string) => Promise<SeatReply>;
  leaveRoom: () => void;
  toggleReady: () => void;
  startGame: () => Promise<ServerReply>;
  kickPlayer: (playerId: string) => Promise<ServerReply>;
  callPeel: () => Promise<ServerReply>;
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
const REPLY_TIMEOUT_MS = 8000;

function readSeat(): { pin: string; token: string } | null {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<MultiplayerRoom | null>(null);
  const [notice, setNotice] = useState<{ text: string } | null>(null);

  const request = useCallback(async (event: string, ...args: unknown[]): Promise<SeatReply> => {
    const socket = socketRef.current;
    // Don't let socket.io queue moves while offline and replay them later.
    if (!socket?.connected) return { success: false, error: 'Not connected to server' };
    try {
      return await socket.timeout(REPLY_TIMEOUT_MS).emitWithAck(event, ...args);
    } catch {
      return { success: false, error: 'The server did not respond' };
    }
  }, []);

  const forgetSeat = useCallback(() => {
    sessionStorage.removeItem(SEAT_KEY);
    setCurrentRoom(null);
  }, []);

  useEffect(() => {
    // Defaults to whichever host served the page.
    const socket = io(process.env.NEXT_PUBLIC_SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', async () => {
      const seat = readSeat();
      if (seat) {
        const reply = await request('rejoinRoom', seat.pin, seat.token);
        if (!socket.connected) return; // dropped again; the next connect retries
        if (!reply.success) {
          forgetSeat();
          setNotice({ text: reply.error ?? 'Could not rejoin your game' });
        }
      }
      setIsConnected(true);
    });
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('roomUpdate', setCurrentRoom);
    socket.on('peelCalled', ({ callerName }) =>
      setNotice({ text: `${callerName} called PEEL! Everyone draws a tile.` })
    );
    socket.on('playerDumped', ({ playerName }) =>
      setNotice({ text: `${playerName} dumped a tile.` })
    );
    socket.on('playerLeft', ({ playerName }) => setNotice({ text: `${playerName} left.` }));
    socket.on('kicked', () => {
      forgetSeat();
      setNotice({ text: 'The host removed you from the room.' });
    });
    socket.on('replaced', () => {
      forgetSeat();
      setNotice({ text: 'This game was opened in another tab.' });
    });

    return () => {
      socket.disconnect();
    };
  }, [request, forgetSeat]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const actions = useMemo(() => {
    const takeSeat = async (event: string, ...args: string[]) => {
      const reply = await request(event, ...args);
      if (reply.success) {
        sessionStorage.setItem(SEAT_KEY, JSON.stringify({ pin: reply.pin, token: reply.token }));
      }
      return reply;
    };
    return {
      createRoom: (name: string) => takeSeat('createRoom', name),
      joinRoom: (pin: string, name: string) => takeSeat('joinRoom', pin, name),
      leaveRoom: () => {
        void request('leaveRoom');
        forgetSeat();
      },
      toggleReady: () => void request('toggleReady'),
      startGame: () => request('startGame'),
      kickPlayer: (playerId: string) => request('kickPlayer', playerId),
      callPeel: () => request('peel'),
      dumpTile: (tileId: string) => request('dump', tileId),
      updateBoard: (boardTiles: BoardTile[]) => void request('updateBoard', boardTiles),
    };
  }, [request, forgetSeat]);

  const value = useMemo(
    () => ({ isConnected, currentRoom, notice, ...actions }),
    [isConnected, currentRoom, notice, actions]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};
