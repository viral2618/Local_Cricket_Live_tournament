'use client';

import { useEffect } from 'react';
import { captureWebError } from '@/lib/sentry';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureWebError(error, { digest: error.digest, boundary: 'app/global-error.tsx' });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ background: '#0b1020', color: '#f3f6ff', fontFamily: 'system-ui, sans-serif', margin: 0 }}>
        <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ maxWidth: 420, width: '100%', background: '#121931', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 24, textAlign: 'center' }}>
            <h2 style={{ fontSize: 22, margin: '0 0 8px' }}>Gullycast hit an unexpected error</h2>
            <p style={{ fontSize: 14, color: 'rgba(243,246,255,0.72)', margin: '0 0 20px', lineHeight: 1.5 }}>
              Our alert monitor has been notified. Reload to get back to the live stream.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{ background: '#d9a441', color: '#0b1020', border: 'none', borderRadius: 10, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
