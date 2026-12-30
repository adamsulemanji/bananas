'use client';

import { BoardValidationResult } from '@/hooks/useBoardValidation';

interface BoardValidationProps {
  validation: BoardValidationResult;
  tileCount: number;
}

function headline({ validation, tileCount }: BoardValidationProps): string {
  const { dictionary, isValid, isConnected, invalidWords, isolatedTiles } = validation;
  if (dictionary === 'loading') return 'Fetching the dictionary…';
  if (dictionary === 'error') return "Can't reach the dictionary. Trying again…";
  if (tileCount === 0) return 'Drag a tile over to get started';
  if (isValid) return 'Looking good!';
  if (invalidWords.length > 0) return invalidWords.length === 1 ? "That's not a word" : 'Some of these aren’t words';
  if (isolatedTiles.length > 0) return 'A tile is all on its own';
  if (!isConnected) return 'Join your words together';
  return 'Keep going';
}

export default function BoardValidation(props: BoardValidationProps) {
  const { isValid, validWords, invalidWords } = props.validation;

  return (
    <div className="note p-4">
      <p
        className="font-display text-xl leading-tight"
        style={{ color: isValid ? 'var(--leaf)' : undefined }}
      >
        {headline(props)}
      </p>
      {validWords.length + invalidWords.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-sm font-extrabold">
          {invalidWords.map((w) => (
            <li
              key={`${w.direction}-${w.startPosition}`}
              className="line-through decoration-2"
              style={{ color: 'var(--tomato)' }}
            >
              {w.word}
            </li>
          ))}
          {validWords.map((w) => (
            <li key={`${w.direction}-${w.startPosition}`}>{w.word}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
