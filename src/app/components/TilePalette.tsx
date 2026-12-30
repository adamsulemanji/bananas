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

// Stays on screen while the board scrolls, so tiles are always within reach.
function TilePalette({ playerHand, remainingTiles, canDump }: TilePaletteProps) {
  const { isOver, setNodeRef } = useDroppable({ id: 'tile-palette' });

  return (
    <div className="flex gap-2 mb-3 sticky top-2 z-20">
      <div
        ref={setNodeRef}
        className="flex flex-col gap-2 flex-1 min-w-0 p-3 rounded-lg transition-colors duration-150"
        style={{
          background: isOver ? 'var(--surface2)' : 'var(--surface)',
          border: `1.5px solid ${isOver ? 'rgba(201,242,61,0.4)' : 'var(--border)'}`,
        }}
      >
        <div className="flex justify-between items-center">
          <span className="label mb-0">Your Tiles</span>
          <span
            className="text-xs font-medium"
            style={{ color: 'var(--text2)', fontFamily: 'var(--font-outfit)' }}
          >
            {isOver ? 'Release to return' : `${playerHand.length} in hand · ${remainingTiles} in bag`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {playerHand.map((tile) => (
            <div key={tile.id} className="w-9 h-9">
              <GridTile id={tile.id} content={tile.letter} />
            </div>
          ))}
          {playerHand.length === 0 && (
            <p className="text-xs py-1" style={{ color: 'var(--text2)' }}>
              {remainingTiles > 0 ? 'Hand empty. Finish a valid, connected board to draw more.' : 'Hand is empty'}
            </p>
          )}
        </div>
      </div>
      <TrashArea canDump={canDump} />
    </div>
  );
}

export default TilePalette;
