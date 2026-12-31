'use client';

import { useEffect } from 'react';
import { playSound } from '@/utils/sounds';

// Give it a new `key` for each peel, so the animation starts over.
export default function PeelShout() {
  useEffect(() => playSound('peel'), []);
  return (
    <div className="shout" aria-hidden="true">
      <span>PEEL!</span>
    </div>
  );
}
