'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  generateGameId,
  getGameSession,
  generatePin,
  saveGameSession,
  getGameSessionByPin,
  getRecentSessions,
  GameSession,
} from '../utils/gameSession';
import GameManagement from './components/GameManagement';
import TileWord from './components/TileWord';
import { useSocket } from '@/contexts/SocketContext';
import { dailyGameId, todayKey } from '@/utils/daily';
import { formatTime } from '@/utils/share';

export default function LandingPage() {
  const router = useRouter();
  const [restorePin, setRestorePin] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [recentGames, setRecentGames] = useState<GameSession[]>([]);
  const [isCreatingGame, setIsCreatingGame] = useState(false);
  const [showGameManagement, setShowGameManagement] = useState(false);

  const [showMultiplayerModal, setShowMultiplayerModal] = useState(false);
  const [multiplayerMode, setMultiplayerMode] = useState<'create' | 'join' | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [joinPin, setJoinPin] = useState('');
  const [multiplayerError, setMultiplayerError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const { createRoom, joinRoom, leaveRoom, currentRoom, notice, status } = useSocket();
  const [dailyTime, setDailyTime] = useState<number | null>(null);

  useEffect(() => {
    setRecentGames(getRecentSessions(3));
    setDailyTime(getGameSession(dailyGameId(todayKey()))?.completionTime ?? null);
  }, []);

  // Invite links look like /?join=1234. Anyone already in a room is offered
  // their seat back instead.
  useEffect(() => {
    const pin = new URLSearchParams(window.location.search).get('join');
    if (!pin || status === 'connecting') return;
    window.history.replaceState(null, '', '/');
    if (status === 'idle') {
      setJoinPin(pin.replace(/\D/g, '').slice(0, 4));
      setMultiplayerMode('join');
      setShowMultiplayerModal(true);
    }
  }, [status]);

  const handleStartNewGame = async () => {
    setIsCreatingGame(true);
    const gameId = generateGameId();
    const pin = generatePin();
    saveGameSession({ gameId, pin, createdAt: new Date(), lastSaved: new Date(), gameState: '' });
    router.push(`/game?id=${gameId}`);
  };

  const handleRestoreGame = (e: React.FormEvent) => {
    e.preventDefault();
    setRestoreError(null);
    if (restorePin.length !== 4) { setRestoreError('The code is 4 digits'); return; }
    const session = getGameSessionByPin(restorePin);
    if (session) { router.push(`/game?id=${session.gameId}`); }
    else { setRestoreError('No saved game with that number on this device'); }
  };

  const handleCreateMultiplayerRoom = async () => {
    if (!playerName.trim()) { setMultiplayerError('Please enter your name'); return; }
    setIsProcessing(true); setMultiplayerError('');
    const result = await createRoom(playerName);
    if (result.success && result.pin) { router.push(`/multiplayer/lobby?pin=${result.pin}`); }
    else { setMultiplayerError(result.error || 'Failed to create room'); setIsProcessing(false); }
  };

  const handleJoinMultiplayerRoom = async () => {
    if (!playerName.trim()) { setMultiplayerError('Please enter your name'); return; }
    if (joinPin.length !== 4) { setMultiplayerError('The code is 4 digits'); return; }
    setIsProcessing(true); setMultiplayerError('');
    const result = await joinRoom(joinPin, playerName);
    if (result.success) { router.push(`/multiplayer/lobby?pin=${joinPin}`); }
    else { setMultiplayerError(result.error || 'Failed to join room'); setIsProcessing(false); }
  };

  const formatDate = (date: Date) => {
    const d = new Date(date);
    const diffMins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
    return d.toLocaleDateString();
  };

  const closeModal = () => {
    setShowMultiplayerModal(false);
    setMultiplayerMode(null);
    setMultiplayerError('');
    setPlayerName('');
    setJoinPin('');
    setIsProcessing(false);
  };

  const openModal = (mode: 'create' | 'join') => {
    setMultiplayerMode(mode);
    setShowMultiplayerModal(true);
  };

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (multiplayerMode === 'create') handleCreateMultiplayerRoom();
    else handleJoinMultiplayerRoom();
  };

  return (
    <main className="pouch px-5 py-8 sm:py-20">
      <div className="max-w-xl mx-auto">
        <h1 aria-label="Bananagrams" className="space-y-2 mb-6">
          <TileWord word="BANANA" size={56} />
          <span className="block pl-[8vw] sm:pl-24">
            <TileWord word="GRAMS" size={56} />
          </span>
        </h1>
        <p className="text-lg sm:text-xl mb-6 sm:mb-8">
          Grab your tiles, build a crossword, and use up every letter before your friends do.
        </p>

        {notice && (
          <p role="status" className="note px-4 py-3 mb-5 font-bold">
            {notice.text}
          </p>
        )}

        {/* Still seated, e.g. after using the browser's back button */}
        {currentRoom && !isProcessing && (
          <div className="note p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
            <p>
              Your seat in room <strong>{currentRoom.pin}</strong> is still warm.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => router.push(`/multiplayer/lobby?pin=${currentRoom.pin}`)}
                className="btn btn-go"
              >
                Return
              </button>
              <button onClick={leaveRoom} className="btn btn-plain">
                Leave
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:flex gap-3 mb-8 sm:mb-12">
          <button onClick={() => openModal('create')} className="btn btn-go phone:col-span-2">
            Start a room
          </button>
          <button onClick={() => openModal('join')} className="btn btn-plain">
            Join a room
          </button>
          <button onClick={handleStartNewGame} disabled={isCreatingGame} className="btn btn-plain">
            Play solo
          </button>
        </div>

        <div className="note p-4 mb-8 sm:mb-12 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl">Today&rsquo;s puzzle</h2>
            <p>
              {dailyTime === null
                ? 'The same 21 tiles for everyone. How fast are you?'
                : `You got it in ${formatTime(dailyTime)}. New one tomorrow!`}
            </p>
          </div>
          <button onClick={() => router.push('/game?id=daily')} className="btn btn-go shrink-0">
            {dailyTime === null ? 'Play' : 'See it'}
          </button>
        </div>

        <h2 className="font-display text-2xl mb-3">Pick up a solo game</h2>
        {recentGames.length > 0 && (
          <ul className="note divide-y-2 divide-[var(--mat-line)] mb-4">
            {recentGames.map((game) => (
              <li key={game.gameId}>
                <button
                  onClick={() => router.push(`/game?id=${game.gameId}`)}
                  className="w-full px-5 py-3 flex items-baseline justify-between text-left hover:underline"
                >
                  <span className="font-display text-xl">Game {game.pin}</span>
                  <span className="text-sm">
                    {game.isCompleted ? 'finished ' : ''}
                    {formatDate(game.lastSaved)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={handleRestoreGame} className="flex gap-3">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Game number"
            value={restorePin}
            onChange={(e) => {
              setRestorePin(e.target.value.replace(/\D/g, '').slice(0, 4));
              setRestoreError(null);
            }}
            placeholder="0000"
            className="field field-pin"
            style={{ width: 150 }}
          />
          <button type="submit" className="btn btn-plain">
            Open game
          </button>
        </form>
        {restoreError && (
          <p role="alert" className="mt-2 font-bold" style={{ color: 'var(--tomato-edge)' }}>
            {restoreError}
          </p>
        )}

        <button
          onClick={() => setShowGameManagement(!showGameManagement)}
          className="btn-quiet mt-8"
        >
          {showGameManagement ? 'Hide saved games' : 'Manage saved games'}
        </button>
        {showGameManagement && (
          <GameManagement onChange={() => setRecentGames(getRecentSessions(3))} />
        )}
      </div>

      {showMultiplayerModal && (
        <div
          className="fixed inset-0 flex items-start pt-[12vh] sm:items-center sm:pt-4 justify-center p-4 z-50 overflow-y-auto"
          style={{ background: 'rgba(61,36,18,0.6)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeModal();
          }}
        >
          <form
            onSubmit={handleModalSubmit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="room-dialog-title"
            className="note pop-in w-full max-w-sm p-6 space-y-4"
          >
            <h2 id="room-dialog-title" className="font-display text-3xl">
              {multiplayerMode === 'create' ? 'Start a room' : 'Join a room'}
            </h2>
            <label className="block">
              <span className="block mb-1 font-bold">What should we call you?</span>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Your name"
                className="field"
                maxLength={20}
                autoFocus
              />
            </label>
            {multiplayerMode === 'join' && (
              <label className="block">
                <span className="block mb-1 font-bold">Room code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="0000"
                  className="field field-pin"
                />
              </label>
            )}
            {multiplayerError && (
              <p role="alert" className="font-bold" style={{ color: 'var(--tomato)' }}>
                {multiplayerError}
              </p>
            )}
            <div className="flex gap-3 pt-1">
              <button type="submit" disabled={isProcessing} className="btn btn-go">
                {isProcessing ? 'One sec…' : "Let's go"}
              </button>
              <button type="button" onClick={closeModal} className="btn btn-plain">
                Never mind
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
