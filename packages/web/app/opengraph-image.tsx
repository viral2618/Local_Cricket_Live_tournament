import { ImageResponse } from 'next/og';

export const alt = 'Gullycast – Live Local Cricket Streaming, Ball-by-Ball Scores & Nearby Turfs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #0d1226 0%, #1a2140 55%, #232c52 100%)',
          color: '#f1eee4',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top Row: Brand & Live Badge */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '14px',
                background: '#f3c53a',
                color: '#1a2140',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '26px',
                fontWeight: 900,
              }}
            >
              GC
            </div>
            <span style={{ fontSize: '34px', fontWeight: 800, letterSpacing: '-0.02em' }}>
              Gullycast
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 22px',
              borderRadius: '999px',
              background: 'rgba(232, 69, 44, 0.18)',
              border: '1.5px solid rgba(232, 69, 44, 0.6)',
              color: '#ff7d6b',
              fontSize: '18px',
              fontWeight: 700,
              letterSpacing: '0.1em',
            }}
          >
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                background: '#e8452c',
              }}
            />
            LIVE LOCAL CRICKET
          </div>
        </div>

        {/* Center Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '960px' }}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              fontSize: '68px',
              fontWeight: 900,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
            }}
          >
            <span>Your Local Cricket,</span>
            <span style={{ color: '#f3c53a' }}>Your Own Broadcast.</span>
          </div>
          <div
            style={{
              fontSize: '28px',
              color: '#c3c6d8',
              lineHeight: 1.38,
            }}
          >
            Multi-camera live streams, ball-by-ball scores, AI commentary, highlight reels, and nearby turf booking.
          </div>
        </div>

        {/* Bottom Feature Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '24px',
            borderTop: '1px solid rgba(241, 238, 228, 0.16)',
            paddingTop: '24px',
            fontSize: '20px',
            color: '#a9acc4',
          }}
        >
          <span style={{ color: '#7cd4a6', fontWeight: 700 }}>Free to Watch</span>
          <span>•</span>
          <span>Ball-by-Ball Live Scores</span>
          <span>•</span>
          <span>Multi-Cam Streams</span>
          <span>•</span>
          <span>Nearby Turfs</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
