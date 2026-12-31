'use client';

import { useEffect, useState } from 'react';
import { isMuted, playSound, setMuted } from '@/utils/sounds';

export default function MuteButton() {
  const [muted, setMutedState] = useState(false);
  useEffect(() => setMutedState(isMuted()), []);

  return (
    <button
      onClick={() => {
        setMuted(!muted);
        setMutedState(!muted);
        playSound('place');
      }}
      className="btn-quiet"
    >
      {muted ? 'Sound on' : 'Mute'}
    </button>
  );
}
