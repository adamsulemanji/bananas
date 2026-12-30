'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getRecentSessions,
  deleteGameSession,
  clearAllSessions,
  exportGameState,
  importGameState,
  GameSession,
} from '@/utils/gameSession';

export default function GameManagement({ onChange }: { onChange: () => void }) {
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [message, setMessage] = useState('');

  const refresh = useCallback(() => setSessions(getRecentSessions(Infinity)), []);
  useEffect(refresh, [refresh]);

  const changed = () => {
    refresh();
    onChange();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const session = importGameState(await file.text());
      setMessage(`Added as game ${session.pin}.`);
      changed();
    } catch {
      setMessage("That file isn't a saved game.");
    }
    input.value = ''; // so the same file can be picked again
  };

  return (
    <div className="note mt-4 p-5">
      {sessions.length === 0 && <p>No saved games yet.</p>}
      <ul className="divide-y-2 divide-[var(--mat-line)]">
        {sessions.map((session) => (
          <li key={session.gameId} className="py-3 flex flex-wrap justify-between gap-x-4 gap-y-1">
            <span>
              <span className="font-display text-lg">Game {session.pin}</span>{' '}
              <span className="text-sm">{session.lastSaved.toLocaleString()}</span>
            </span>
            <span className="flex gap-4 text-sm">
              <button onClick={() => exportGameState(session.gameId)} className="btn-quiet">
                Export
              </button>
              <button
                onClick={() => {
                  if (window.confirm(`Delete game ${session.pin}?`)) {
                    deleteGameSession(session.gameId);
                    changed();
                  }
                }}
                className="btn-quiet"
                style={{ color: 'var(--tomato)' }}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3 mt-4">
        <label className="btn btn-plain cursor-pointer">
          Import a game
          <input type="file" accept=".json" onChange={handleImport} className="sr-only" />
        </label>
        {sessions.length > 0 && (
          <button
            onClick={() => {
              if (window.confirm('Delete every saved game? There is no undo.')) {
                clearAllSessions();
                changed();
              }
            }}
            className="btn btn-stop"
          >
            Delete all
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="mt-3 font-bold">
          {message}
        </p>
      )}
    </div>
  );
}
