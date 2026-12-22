import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const runtime = 'nodejs';

const API_BASE = (() => {
  const raw = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
})();

async function fetchMatch(id: string) {
  try {
    const res = await fetch(`${API_BASE}/api/matches/${encodeURIComponent(id)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const match = await fetchMatch(id);

  const rawTitle = match?.title ? String(match.title) : 'Gully Cricket Live';
  const teams = rawTitle.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const teamA = teams?.[1]?.trim() || rawTitle;
  const teamB = teams?.[2]?.trim() || '';
  const venue = match?.venue ? String(match.venue) : 'Local Ground · Free Broadcast';
  const status = String(match?.status || 'live').toLowerCase();
  const score = match?.live_score;
  const hasScore = score && typeof score.runs === 'number' && (score.runs > 0 || score.battingTeam);

  const statusText =
    status === 'live' ? 'LIVE NOW' : status === 'completed' ? 'FINAL SCORE' : 'UPCOMING MATCH';
  const statusBg =
    status === 'live' ? '#dc2626' : status === 'completed' ? '#15803d' : '#b45309';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #0b1326 0%, #142038 55%, #0f1a2e 100%)',
          color: '#f5f7fb',
          padding: '54px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top broadcast bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '14px',
                height: '14px',
                borderRadius: '999px',
                background: '#e5a93c',
                display: 'flex',
              }}
            />
            <span
              style={{
                fontSize: '24px',
                fontWeight: 800,
                letterSpacing: '0.12em',
                color: '#e5a93c',
              }}
            >
              GULLYCAST
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 22px',
              borderRadius: '999px',
              background: statusBg,
              color: '#ffffff',
              fontSize: '20px',
              fontWeight: 800,
              letterSpacing: '0.08em',
            }}
          >
            {statusText}
          </div>
        </div>

        {/* Center matchup + score */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {teamB ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', fontSize: '62px', fontWeight: 900, lineHeight: 1.06 }}>
                {teamA}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
                <span style={{ fontSize: '28px', fontWeight: 700, color: '#e5a93c' }}>VS</span>
                <span style={{ fontSize: '58px', fontWeight: 900, lineHeight: 1.06, color: '#dbe6ff' }}>
                  {teamB}
                </span>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', fontSize: '62px', fontWeight: 900, lineHeight: 1.08 }}>
              {teamA}
            </div>
          )}

          {hasScore && (
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: '16px',
                marginTop: '8px',
                padding: '14px 24px',
                borderRadius: '14px',
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.16)',
                alignSelf: 'flex-start',
              }}
            >
              <span style={{ fontSize: '24px', fontWeight: 700, color: '#9fb3d9' }}>
                {score.battingTeam || teamA}
              </span>
              <span style={{ fontSize: '42px', fontWeight: 900, color: '#ffffff' }}>
                {score.runs}/{score.wickets ?? 0}
              </span>
              <span style={{ fontSize: '22px', fontWeight: 600, color: '#e5a93c' }}>
                ({score.overs ?? 0} ov)
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.16)',
            paddingTop: '22px',
            fontSize: '22px',
            color: '#b8c7e2',
          }}
        >
          <span>{venue}</span>
          <span style={{ color: '#ffffff', fontWeight: 700 }}>
            Tap to watch free · No app needed
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
