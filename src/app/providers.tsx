'use client';

import { SocketProvider } from '@/contexts/SocketContext';
import { useDictionary } from '@/hooks/useBoardValidation';

function DictionaryPreloader() {
  useDictionary();
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SocketProvider>
      <DictionaryPreloader />
      {children}
    </SocketProvider>
  );
}
