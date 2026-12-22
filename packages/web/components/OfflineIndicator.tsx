'use client';

import { useEffect, useState } from 'react';

/**
 * Non-intrusive offline connectivity toast displayed whenever the device loses network.
 */
export default function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[92px] lg:bottom-5 left-4 z-[9200] inline-flex items-center gap-2 rounded-full bg-[#09111c] border border-amber-400/50 text-amber-100 px-3.5 py-1.5 text-[12px] font-medium shadow-xl"
    >
      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
      <span>You&rsquo;re offline — showing cached data</span>
    </div>
  );
}
