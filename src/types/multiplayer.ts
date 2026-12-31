import { BoardTile, PlayerTile } from '@/utils/gameUtils';

export type { BoardTile, PlayerTile };

export interface MultiplayerPlayer {
  id: string;
  name: string;
  isHost: boolean;
  isReady: boolean;
  wins: number;
  streak: number; // wins in a row
  isConnected: boolean;
  handSize: number;
  boardSize: number;
  // Only filled in for yourself, or for everyone once the game is over
  tiles: PlayerTile[];
  boardTiles: BoardTile[];
}

export interface MultiplayerRoom {
  id: string;
  version: number; // increases with every change to the room
  pin: string;
  you: string; // the receiving player's id
  round: number;
  gameState: 'waiting' | 'playing' | 'finished';
  winner: { id: string; name: string; reason: 'finished' | 'forfeit' } | null;
  remainingTiles: number;
  players: MultiplayerPlayer[];
}

export interface ServerReply {
  success: boolean;
  error?: string;
}

export interface SeatReply extends ServerReply {
  pin?: string;
  token?: string;
}
