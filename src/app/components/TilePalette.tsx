'use client';

import React, { useMemo } from 'react';
import GridTile from './GridTile';
import MuteButton from './MuteButton';
import TrashArea from './TrashArea';
import { PlayerTile } from '../../utils/gameUtils';

interface TilePaletteProps {
  playerHand: PlayerTile[];
  remainingTiles: number;
  canDump: boolean;
  hasPouch?: boolean;
  heldId: string | null;
  overTarget: string | null;
  message: string | null;
  canUndo: boolean;
  onTapTile: (id: string) => void;
  onTapTarget: (target: string) => void;
  onShuffle: () => void;
  onSort: () => void;
  onUndo: () => void;
}

// Each tile keeps the same slight tilt for as long as it's in the hand.
const tilt = (id: string) => ((parseInt(id.replace(/\D/g, ''), 10) * 7) % 9) - 4;

// Stays on screen while the board scrolls, so tiles are always within reach.
export default function TilePalette({
  playerHand,
  remainingTiles,
  canDump,
  hasPouch = true,
  heldId,
  overTarget,
  message,
  canUndo,
  onTapTile,
  onTapTarget,
  onShuffle,
  onSort,
  onUndo,
}: TilePaletteProps) {
  const handTiles = useMemo(
    () =>
      playerHand.map((tile) => (
        <div key={tile.id} className="w-10 h-10" style={{ rotate: `${tilt(tile.id)}deg` }}>
          <div className="tile-pop w-full h-full">
            <GridTile
              id={tile.id}
              content={tile.letter}
              isSelected={tile.id === heldId}
              onTap={onTapTile}
            />
          </div>
        </div>
      )),
    [playerHand, heldId, onTapTile]
  );

  return (
    <div className="flex gap-3 mb-4 sticky top-2 z-20">
      <div
        data-drop="tile-palette"
        onClick={() => onTapTarget('tile-palette')}
        className="rack flex-1 min-w-0 px-4 pt-2 pb-2"
        style={{
          outline: overTarget === 'tile-palette' ? '3px solid var(--banana)' : undefined,
        }}
      >
        <div className="flex flex-wrap justify-between items-baseline gap-x-3 mb-1.5">
          <span className="font-display text-lg">Your tiles</span>
          <span className="text-sm font-bold" role="status">
            {message ??
              (hasPouch
                ? `${playerHand.length} here, ${remainingTiles} in the pouch`
                : `${playerHand.length} to go`)}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 min-h-10">
          {handTiles}
          {playerHand.length === 0 && (
            <p className="self-center text-sm font-bold">
              All out! Get everything into real, joined-up words.
            </p>
          )}
        </div>
        <div
          className="flex flex-wrap gap-x-4 mt-2 text-sm"
          onClick={(event) => event.stopPropagation()}
        >
          <button onClick={onShuffle} className="btn-quiet">
            Shuffle
          </button>
          <button onClick={onSort} className="btn-quiet">
            A to Z
          </button>
          <button onClick={onUndo} disabled={!canUndo} className="btn-quiet disabled:opacity-40">
            Undo
          </button>
          <MuteButton />
        </div>
      </div>
      {hasPouch && (
        <TrashArea
          canDump={canDump}
          isOver={overTarget === 'trash'}
          onTap={() => onTapTarget('trash')}
        />
      )}
    </div>
  );
}
