'use client';

import { useState } from 'react';
import { share } from '@/utils/share';

interface ShareButtonProps {
  label: string;
  text: string;
  path: string;
  className?: string;
}

export default function ShareButton({ label, text, path, className = 'btn-go' }: ShareButtonProps) {
  const [note, setNote] = useState<string | null>(null);

  const handleClick = async () => {
    const result = await share(text, window.location.origin + path);
    if (result === 'shared') return;
    setNote(result === 'copied' ? 'Copied!' : "Couldn't copy it");
    setTimeout(() => setNote(null), 2000);
  };

  return (
    <button onClick={handleClick} className={`btn ${className}`} aria-live="polite">
      {note ?? label}
    </button>
  );
}
