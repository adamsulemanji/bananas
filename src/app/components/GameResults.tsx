'use client';

import { useEffect } from 'react';
import { MultiplayerRoom } from '@/types/multiplayer';
import { playSound } from '@/utils/sounds';
import Confetti from './Confetti';
import MiniBoard from './MiniBoard';
import TileWord from './TileWord';

interface GameResultsProps {
  room: MultiplayerRoom; // as it was when the game ended
  isRematchOn: boolean; // someone already took the room back to the lobby
  isAlone: boolean;
  error: string | null;
  onPlayAgain: () => void;
  onLeave: () => void;
}

export default function GameResults({
  room,
  isRematchOn,
  isAlone,
  error,
  onPlayAgain,
  onLeave,
}: GameResultsProps) {
  const { winner, players, you } = room;
  const won = winner?.id === you;
  useEffect(() => {
    if (won) playSound('win');
  }, [won]);
  if (!winner) return null;

  let line = 'So close. Same again?';
  if (winner.reason === 'forfeit') line = 'Everyone else left, so this one goes to you.';
  else if (won) line = 'You finished first. Nicely done.';
  const streak = players.find((player) => player.id === winner.id)?.streak ?? 0;

  return (
    <main className="pouch p-6 py-12">
      {won && <Confetti />}
      <div className="pop-in relative max-w-5xl mx-auto text-center">
        <h1 className="mb-4">
          {won ? (
            <span className="flex justify-center">
              <TileWord word="BANANAS!" size={42} />
            </span>
          ) : (
            <span className="font-display text-5xl">{winner.name} got it!</span>
          )}
        </h1>
        <p className="text-lg">{line}</p>
        {streak > 1 && <p className="font-display text-2xl mt-2">{streak} in a row!</p>}

        <div className="flex justify-center gap-3 mt-6">
          <button onClick={onPlayAgain} className="btn btn-go">
            {isAlone ? 'Back to the room' : isRematchOn ? 'Join the rematch' : 'Play again'}
          </button>
          <button onClick={onLeave} className="btn btn-plain">
            Leave
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 font-bold" style={{ color: 'var(--tomato-edge)' }}>
            {error}
          </p>
        )}

        <h2 className="font-display text-2xl mt-10 mb-4">How everyone did</h2>
        <ul className="flex flex-wrap justify-center items-start gap-4">
          {[...players]
            .sort((a, b) => Number(b.id === winner.id) - Number(a.id === winner.id) || a.handSize - b.handSize)
            .map((player) => (
              <li key={player.id} className="note p-4 min-w-52">
                <p className="font-display text-xl">{player.id === you ? 'You' : player.name}</p>
                <p className="text-sm font-bold mb-3">
                  {player.handSize === 0 ? 'Used every tile' : `${player.handSize} left over`}
                  {player.wins > 0 && ` · ${player.wins} ${player.wins === 1 ? 'win' : 'wins'}`}
                </p>
                <MiniBoard tiles={player.boardTiles} hand={player.tiles} />
              </li>
            ))}
        </ul>
      </div>
    </main>
  );
}
