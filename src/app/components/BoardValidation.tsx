'use client';

import { BoardValidationResult } from '@/hooks/useBoardValidation';

interface BoardValidationProps {
  validation: BoardValidationResult;
  tileCount: number;
}

function headline({ validation, tileCount }: BoardValidationProps): string {
  const { dictionary, isValid, isConnected, invalidWords, onlyNeedsBox, isolatedTiles } = validation;
  if (dictionary === 'loading') return 'Fetching the dictionary…';
  if (dictionary === 'error') return "Can't reach the dictionary. Trying again…";
  if (tileCount === 0) return 'Click a square, then type or click your tiles';
  if (isValid) return 'Looking good!';
  if (onlyNeedsBox) return 'Two-letter words only count in a box';
  if (invalidWords.length > 0) return invalidWords.length === 1 ? "That's not a word" : 'Some of these aren’t words';
  if (isolatedTiles.length > 0) return 'A tile is all on its own';
  if (!isConnected) return 'Join your words together';
  return 'Keep going';
}

export default function BoardValidation(props: BoardValidationProps) {
  const { isValid, validWords, invalidWords } = props.validation;

  return (
    <div className="note p-4 phone:flex phone:items-baseline phone:gap-3 phone:flex-1 phone:overflow-hidden">
      <p
        className="font-display text-xl phone:text-sm leading-tight"
        style={{ color: isValid ? 'var(--leaf)' : undefined }}
      >
        {props.tileCount === 0 && props.validation.dictionary === 'ready' ? (
          <>
            <span className="phone:hidden">{headline(props)}</span>
            <span className="hidden phone:inline">Tap a square, then your letters</span>
          </>
        ) : (
          headline(props)
        )}
      </p>
      {validWords.length + invalidWords.length > 0 && (
        <ul className="flex flex-wrap phone:flex-nowrap gap-x-3 gap-y-1 mt-2 phone:mt-0 text-sm font-extrabold">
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
            <li key={`${w.direction}-${w.startPosition}`} className="phone:hidden">
              {w.word}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
