'use client';

import { BoardValidationResult } from '@/hooks/useBoardValidation';

interface BoardValidationProps {
  validation: BoardValidationResult;
  tileCount: number;
}

const chipStyle = (valid: boolean): React.CSSProperties => ({
  fontFamily: 'var(--font-jetbrains)',
  fontSize: '0.7rem',
  fontWeight: 600,
  padding: '2px 8px',
  borderRadius: '4px',
  background: valid ? 'var(--green-bg)' : 'var(--red-bg)',
  border: `1px solid ${valid ? 'rgba(56,201,138,0.3)' : 'rgba(240,84,84,0.3)'}`,
  color: valid ? 'var(--green)' : 'var(--red)',
});

export default function BoardValidation({ validation, tileCount }: BoardValidationProps) {
  const { dictionary, isValid, isConnected, validWords, invalidWords, isolatedTiles } = validation;

  let message: string | null = null;
  if (dictionary === 'loading') message = 'Loading dictionary…';
  else if (dictionary === 'error') message = 'Could not load the dictionary. Retrying…';
  else if (tileCount === 0) message = 'Place tiles to begin';

  if (message) {
    return (
      <div
        className="px-3 py-2 rounded-lg text-xs font-medium"
        style={{
          background: 'var(--surface)',
          color: 'var(--text2)',
          border: '1.5px solid var(--border)',
        }}
      >
        {message}
      </div>
    );
  }

  return (
    <div
      className="p-3 rounded-lg space-y-2"
      style={{
        background: 'var(--surface)',
        border: `1.5px solid ${
          isValid
            ? 'rgba(56,201,138,0.35)'
            : invalidWords.length > 0
              ? 'rgba(240,84,84,0.35)'
              : 'var(--border)'
        }`,
      }}
    >
      <span
        className="block text-xs font-bold uppercase tracking-widest"
        style={{ color: isValid ? 'var(--green)' : 'var(--red)' }}
      >
        {isValid ? 'Board Valid' : 'Board Invalid'}
      </span>
      {!isConnected && (
        <p className="text-xs" style={{ color: 'var(--red)' }}>
          Tiles must all be connected
        </p>
      )}
      {isolatedTiles.length > 0 && (
        <p className="text-xs" style={{ color: '#f5c842' }}>
          {isolatedTiles.length} isolated tile{isolatedTiles.length > 1 ? 's' : ''}
        </p>
      )}
      {validWords.length + invalidWords.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {invalidWords.map((w) => (
            <span key={`${w.direction}-${w.startPosition}`} style={chipStyle(false)}>
              {w.word}
            </span>
          ))}
          {validWords.map((w) => (
            <span key={`${w.direction}-${w.startPosition}`} style={chipStyle(true)}>
              {w.word}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
