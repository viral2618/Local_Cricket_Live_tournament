import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Gullycast Live Cricket Score';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function WatchOpenGraphImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3000';

  let title = 'Live Local Cricket on Gullycast';
  let venue = 'Watch live ball-by-ball score & multi-camera stream';
  let status = 'LIVE';
  let scoreText = '';
  let subText = '';

  try {
    const res = await fetch(`${apiBase}/api/matches/${id}`, { cache: 'no-store' });
    if (res.ok) {
      const m = await res.json();
      if (m?.title) title = m.title;
      if (m?.venue) venue = m.venue;
      if (m?.status) status = String(m.status).toUpperCase();
      const s = m?.live_score;
      if (s && typeof s === 'object' && typeof s.runs === 'number') {
        scoreText = `${s.battingTeam || 'LIVE'}: ${s.runs}/${s.wickets ?? 0} (${s.overs ?? 0} ov)`;
        subText = s.resultText || (s.target ? `Target ${s.target}` : `CRR ${(s.crr ?? 0).toFixed(2)}`);
      }
    }
  } catch {}

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#161310',
          color: '#f3ece0',
          padding: '56px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '0.08em', color: '#d9a441' }}>
            GULLYCAST
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 18px',
              borderRadius: 999,
              background: status === 'LIVE' ? '#b93838' : '#2c251f',
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.1em',
            }}
          >
            {status}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.08 }}>{title}</div>
          {scoreText && (
            <div style={{ fontSize: 44, fontWeight: 800, color: '#52c27f' }}>{scoreText}</div>
          )}
          <div style={{ fontSize: 26, color: '#b8ac9c' }}>
            {subText ? `${subText} · ${venue}` : venue}
          </div>
        </div>

        <div style={{ fontSize: 22, color: '#8b8073', borderTop: '1px solid #2e2822', paddingTop: 22 }}>
          Watch live stream, ball-by-ball commentary & highlights on Gullycast
        </div>
      </div>
    ),
    { ...size }
  );
}
