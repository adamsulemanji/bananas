'use client';

import { useState } from 'react';

const COLOURS = ['#fffdf2', '#2f7a3d', '#c8371f', '#8a5426', '#fff3d1'];

// A shower of tile-shaped confetti. Hidden for anyone who prefers less motion.
export default function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 60 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: COLOURS[i % COLOURS.length],
      animationDelay: `${Math.random() * 1.2}s`,
      animationDuration: `${2.2 + Math.random() * 1.8}s`,
      rotate: `${Math.random() * 360}deg`,
    }))
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((style, i) => (
        <span key={i} style={style} />
      ))}
    </div>
  );
}
