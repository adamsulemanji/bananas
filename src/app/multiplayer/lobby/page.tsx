'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ShareButton from '@/app/components/ShareButton';
import TileWord from '@/app/components/TileWord';
import { useSocket } from '@/contexts/SocketContext';
import { wordValidator } from '@/utils/wordValidator';

const describeWins = ({ wins, streak }: { wins: number; streak: number }) =>
  `${wins} ${wins === 1 ? 'win' : 'wins'}${streak > 1 ? `, ${streak} in a row!` : ''}`;

export default function MultiplayerLobby() {
  const router = useRouter();
  const { currentRoom, status, toggleReady, startGame, kickPlayer, leaveRoom } = useSocket();

  const [error, setError] = useState<string>('');
  const [isStarting, setIsStarting] = useState(false);
  const [kickingPlayer, setKickingPlayer] = useState<string | null>(null);

  // Follow the room itself, so this also covers refreshing, being kicked, and
  // opening the link without ever having joined.
  useEffect(() => {
    if (status === 'idle') router.replace('/');
    else if (currentRoom && currentRoom.gameState !== 'waiting') {
      router.replace(`/multiplayer/game?pin=${currentRoom.pin}`);
    }
  }, [status, currentRoom, router]);

  // Have the dictionary ready before the tiles are dealt.
  useEffect(() => void wordValidator.load().catch(() => {}), []);

  const handleStartGame = async () => {
    setIsStarting(true);
    setError('');

    const result = await startGame();
    if (!result.success) {
      setError(result.error || 'Failed to start game');
      setIsStarting(false);
    }
  };

  const handleKickPlayer = async (playerId: string, playerName: string) => {
    if (!window.confirm(`Kick ${playerName} out of the room?`)) {
      return;
    }

    setKickingPlayer(playerId);
    const result = await kickPlayer(playerId);
    
    if (!result.success) {
      setError(result.error || 'Failed to kick player');
      setTimeout(() => setError(''), 3000);
    }
    setKickingPlayer(null);
  };

  const handleLeaveRoom = () => {
    if (window.confirm('Leave the room?')) {
      leaveRoom();
      router.push('/');
    }
  };

  if (status !== 'connected' || !currentRoom) {
    return (
      <main className="pouch flex items-center justify-center">
        <p className="font-display text-2xl">Finding your seat…</p>
      </main>
    );
  }

  const { players, pin, you } = currentRoom;
  const me = players.find((p) => p.id === you);
  const isHost = me?.isHost ?? false;
  const allReady = players.every((p) => p.isReady || p.isHost);
  const canStart = isHost && allReady && players.length >= 2;
  const startingTiles = players.length <= 4 ? 21 : players.length <= 6 ? 15 : 11;

  let hint = 'Hang tight, the host starts the game.';
  if (players.length < 2) hint = 'You need at least one more player.';
  else if (isHost) hint = allReady ? 'Everyone’s ready!' : 'Waiting for everyone to be ready.';
  else if (!me?.isReady) hint = 'Tell the host you’re ready.';

  return (
    <main className="pouch px-5 py-10">
      <div className="max-w-lg mx-auto">
        <p className="text-lg mb-2">Get your friends to join with this code:</p>
        <h1 className="mb-5">
          <TileWord word={pin} size={72} />
        </h1>
        <div className="mb-8">
          <ShareButton
            label="Send an invite"
            text="Come play Bananagrams with me!"
            path={`/?join=${pin}`}
            className={players.length < 2 ? 'btn-go' : 'btn-plain'}
          />
        </div>

        <ul className="note divide-y-2 divide-[var(--mat-line)] mb-6 px-5">
          {players.map((player) => (
            <li key={player.id} className="flex items-center justify-between gap-3 py-3">
              <span className="font-display text-xl truncate">
                {player.name}
                {player.id === you && ' (you)'}
                {player.wins > 0 && (
                  <span className="font-[family-name:var(--font-nunito)] font-bold text-sm ml-2">
                    {describeWins(player)}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-3 shrink-0 text-sm font-bold">
                {!player.isConnected ? (
                  'dropped out…'
                ) : player.isHost ? (
                  'host'
                ) : player.isReady ? (
                  <span style={{ color: 'var(--leaf)' }}>Ready!</span>
                ) : (
                  'not ready yet'
                )}
                {isHost && player.id !== you && (
                  <button
                    onClick={() => handleKickPlayer(player.id, player.name)}
                    disabled={kickingPlayer === player.id}
                    className="btn-quiet"
                    style={{ color: 'var(--tomato)' }}
                  >
                    Kick
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>

        {error && (
          <p role="alert" className="mb-4 font-bold" style={{ color: 'var(--tomato-edge)' }}>
            {error}
          </p>
        )}

        <div className="flex items-center gap-3 mb-2">
          {isHost ? (
            <button
              onClick={handleStartGame}
              disabled={!canStart || isStarting}
              className="btn btn-go"
            >
              {isStarting ? 'Dealing…' : 'Start game'}
            </button>
          ) : (
            <button
              onClick={toggleReady}
              className={`btn ${me?.isReady ? 'btn-plain' : 'btn-go'}`}
            >
              {me?.isReady ? 'Wait, not yet' : "I'm ready"}
            </button>
          )}
          <button onClick={handleLeaveRoom} className="btn btn-plain">
            Leave
          </button>
        </div>
        <p className="font-bold mb-10">{hint}</p>

        <h2 className="font-display text-2xl mb-2">How to play</h2>
        <ul className="space-y-1.5 list-disc pl-5">
          <li>Everyone gets {startingTiles} tiles. Build your own crossword with all of them.</li>
          <li>Use your last tile and everyone, you included, draws another. That’s a peel.</li>
          <li>Two-letter words only count in a box: a filled square of four tiles.</li>
          <li>Stuck with a Q? Dump it in the pouch and take three tiles instead.</li>
          <li>When there aren’t enough tiles to go around, the first to finish wins.</li>
        </ul>
      </div>
    </main>
  );
}
