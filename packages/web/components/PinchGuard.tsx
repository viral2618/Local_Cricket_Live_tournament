'use client';

import { useEffect } from 'react';

/* iOS Safari ignores user-scalable=no (an accessibility rule), so a stray
   two-finger pinch can scale the page below its layout width — the site then
   floats at ~79% of the screen on the cream canvas while the fixed tab bar
   follows the wider visual viewport. Safari-only gesture events are the one
   hook that can cancel that pinch; touch devices only, so desktop trackpad
   zoom stays untouched. */

type GestureDoc = {
  addEventListener(type: string, listener: (e: Event) => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
};

export default function PinchGuard() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;

    const stop = (e: Event) => e.preventDefault();
    const doc: GestureDoc = document;

    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      doc.addEventListener(type, stop, { passive: false });
    }

    return () => {
      for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
        doc.removeEventListener(type, stop);
      }
    };
  }, []);

  return null;
}
