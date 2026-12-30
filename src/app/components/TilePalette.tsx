'use client';

import React from 'react';
import GridTile from './GridTile';
import TrashArea from './TrashArea';
import { PlayerTile } from '../../utils/gameUtils';
import { useDroppable } from '@dnd-kit/core';

interface TilePaletteProps {
  playerHand: PlayerTile[];
  remainingTiles: number;
  canDump: boolean;
}

// Each tile keeps the same slight tilt for as long as it's in the hand.
const tilt = (id: string) => ((parseInt(id.replace(/\D/g, ''), 10) * 7) % 9) - 4;

// Stays on screen while the board scrolls, so tiles are always within reach.
function TilePalette({ playerHand, remainingTiles, canDump }: TilePaletteProps) {
  const { isOver, setNodeRef } = useDroppable({ id: 'tile-palette' });

  return (
    <div className="flex gap-3 mb-4 sticky top-2 z-20">
      <div
        ref={setNodeRef}
        className="rack flex-1 min-w-0 px-4 pt-2 pb-3"
        style={{ outline: isOver ? '3px solid var(--banana)' : undefined }}
      >
        <div className="flex justify-between items-baseline mb-1.5">
          <span className="font-display text-lg">Your tiles</span>
          <span className="text-sm font-bold">
            {playerHand.length} here, {remainingTiles} in the pouch
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 min-h-10">
          {playerHand.map((tile) => (
            <div key={tile.id} className="w-10 h-10" style={{ rotate: `${tilt(tile.id)}deg` }}>
              <div className="tile-pop w-full h-full">
                <GridTile id={tile.id} content={tile.letter} />
              </div>
            </div>
          ))}
          {playerHand.length === 0 && (
            <p className="self-center text-sm font-bold">
              All out! Get everything into real, joined-up words to keep going.
            </p>
          )}
        </div>
      </div>
      <TrashArea canDump={canDump} />
    </div>
  );
}

export default TilePalette;
