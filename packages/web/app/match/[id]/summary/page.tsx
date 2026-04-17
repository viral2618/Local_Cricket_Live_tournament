'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import CricketLogo from '@/components/CricketLogo';
import HighlightReel from '@/components/HighlightReel';

interface Highlight {
  id: string;
  type: '4' | '6' | 'W';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at: string;
}

interface MatchScore {
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: number;
  totalOvers: number;
  matchType: string;
  inning: number;
  target: number | null;
  crr: number;
}

interface MatchSummary {
  matchId: string;
  matchTitle: string;
  score: MatchScore;
  highlights: Highlight[];
  createdAt: string;
}

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function DownloadReelBtn({ clips, matchTitle }: { clips: { ytVideoId: string; ytSeconds: number; label: string; type: string }[]; matchTitle: string }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState('');

  async function downloadReel() {
    if (status === 'loading') return;
    setStatus('loading');
    setProgress('Clips compile ho rahi hain...');
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${API}/api/reel/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips, matchTitle, clipDuration: 10 }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Failed' }));
        throw new Error(err.error || 'Compilation failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${matchTitle.replace(/[^a-z0-9]/gi, '_')}_highlights.mp4`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatus('done');
      setTimeout(() => setStatus('idle'), 3000);
    } catch (e: any) {
      setStatus('error');
      setProgress(e.message || 'Error');
      setTimeout(() => setStatus('idle'), 4000);
    }
  }

  return (
    <button
      onClick={downloadReel}
      disabled={status === 'loading'}
      className="flex-shrink-0 flex flex-col items-center justify-center gap-1 px-4 py-4 rounded-2xl border transition-all disabled:opacity-70"
      style={{
        background: status === 'done' ? 'rgba(34,197,94,0.15)' : status === 'error' ? 'rgba(248,113,113,0.1)' : 'rgba(255,255,255,0.04)',
        borderColor: status === 'done' ? 'rgba(34,197,94,0.3)' : status === 'error' ? 'rgba(248,113,113,0.3)' : 'rgba(255,255,255,0.08)',
        minWidth: 72,
      }}
    >
      {status === 'loading' ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      ) : status === 'done' ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
      ) : status === 'error' ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      )}
      <span className="text-[10px] font-semibold" style={{ color: status === 'done' ? '#22c55e' : status === 'error' ? '#f87171' : '#71717a' }}>
        {status === 'loading' ? 'Wait...' : status === 'done' ? 'Done!' : status === 'error' ? 'Error' : 'Download'}
      </span>
    </button>
  );
}

function DownloadBtn({ ytVideoId, ytSeconds, label }: { ytVideoId: string; ytSeconds: number; label: string }) {
  const [loading, setLoading] = useState(false);
  async function download(e: React.MouseEvent) {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${API}/api/reel/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips: [{ ytVideoId, ytSeconds, label, type: 'clip' }], matchTitle: label, clipDuration: 15 }),
      });
      if (!res.ok) throw new Error('Failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${label.replace(/[^a-z0-9]/gi, '_')}.mp4`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { window.open(`https://www.youtube.com/watch?v=${ytVideoId}&t=${ytSeconds}`, '_blank'); }
    finally { setLoading(false); }
  }
  return (
    <button onClick={download} disabled={loading} className="flex items-center gap-1 text-zinc-500 hover:text-white text-xs transition-colors disabled:opacity-50">
      {loading
        ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
        : <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      }
      Download
    </button>
  );
}

const TYPE_CONFIG = {
  '6': { bg: 'bg-green-500/10', ring: 'ring-green-500/20', text: 'text-green-400', border: 'border-green-500/20', label: 'SIX', color: '#22c55e', rawBg: 'rgba(34,197,94,0.1)' },
  '4': { bg: 'bg-blue-500/10', ring: 'ring-blue-500/20', text: 'text-blue-400', border: 'border-blue-500/20', label: 'FOUR', color: '#60a5fa', rawBg: 'rgba(96,165,250,0.1)' },
  'W': { bg: 'bg-red-500/10', ring: 'ring-red-500/20', text: 'text-red-400', border: 'border-red-500/20', label: 'WICKET', color: '#f87171', rawBg: 'rgba(248,113,113,0.1)' },
};

export default function SummaryPage() {
  const { id: rawId } = useParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [summaryList, setSummaryList] = useState<MatchSummary[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [activeClip, setActiveClip] = useState<Highlight | null>(null);
  const [filter, setFilter] = useState<'all' | '4' | '6' | 'W'>('all');
  const [mounted, setMounted] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

    // REST fetch — DB se highlights seedha lo (server restart pe bhi kaam karta hai)
    fetch(`${API}/api/highlights/${id}`)
      .then((r) => r.json())
      .then((data: Highlight[]) => {
        if (Array.isArray(data) && data.length > 0) {
          // Build a synthetic summary from DB highlights
          setSummary((prev) => prev ?? {
            matchId: id,
            matchTitle: 'Match Highlights',
            score: { battingTeam: '', bowlingTeam: '', runs: 0, wickets: 0, overs: 0, totalOvers: 20, matchType: 'T20', inning: 1, target: null, crr: 0 },
            highlights: data,
            createdAt: data[0]?.created_at || new Date().toISOString(),
          });
        }
      })
      .catch(() => {});

    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:summary:get', { matchId: id });
    });
    socket.on('highlight:summary', (data: MatchSummary) => setSummary(data));
    socket.on('highlight:summary:list', (list: MatchSummary[]) => {
      if (list.length > 0) {
        setSummaryList(list);
        setSummary(list[list.length - 1]);
        setSelectedIdx(list.length - 1);
      }
    });
    return () => socket.disconnect();
  }, [id]);

  if (!mounted) return null;

  if (!summary) {
    return (
      <div className="min-h-screen bg-[#08080f] text-white flex flex-col items-center justify-center gap-4">
        <div className="w-10 h-10 border-2 border-white/5 border-t-green-500 rounded-full animate-spin" />
        <p className="text-zinc-500 text-sm">Summary load ho rahi hai...</p>
        <p className="text-zinc-700 text-xs">Highlights tab pe jao ya match reset karo summary ke liye</p>
        <button
          onClick={() => router.push(`/match/${id}/highlights`)}
          className="mt-2 text-xs text-green-400 border border-green-500/20 px-4 py-2 rounded-xl hover:bg-green-500/10 transition-colors"
        >
          Highlights Dekho
        </button>
      </div>
    );
  }

  const fours = summary.highlights.filter((h) => h.type === '4');
  const sixes = summary.highlights.filter((h) => h.type === '6');
  const wickets = summary.highlights.filter((h) => h.type === 'W');
  const filtered = filter === 'all' ? summary.highlights : summary.highlights.filter((h) => h.type === filter);
  const reelClips = summary.highlights.filter((h) => h.ytVideoId);

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">

      {reelOpen && (
        <HighlightReel highlights={summary.highlights} matchTitle={summary.matchTitle} onClose={() => setReelOpen(false)} />
      )}

      {/* Single clip modal */}
      {activeClip && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md" onClick={() => setActiveClip(null)}>
          <div className="w-full max-w-lg bg-[#0f0f17] border border-white/[0.08] rounded-3xl overflow-hidden shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="relative w-full" style={{ aspectRatio: '16/9' }}>
              <iframe
                src={`https://www.youtube.com/embed/${activeClip.ytVideoId}?autoplay=1&start=${activeClip.ytSeconds}&rel=0&modestbranding=1&controls=1&playsinline=1`}
                className="absolute inset-0 w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen style={{ border: 'none' }}
              />
            </div>
            <div className="flex items-center justify-between px-4 py-3 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-black flex-shrink-0 ${TYPE_CONFIG[activeClip.type].bg} ${TYPE_CONFIG[activeClip.type].text} ring-1 ${TYPE_CONFIG[activeClip.type].ring}`}>
                  {activeClip.type}
                </span>
                <span className="text-white text-sm font-medium truncate">{activeClip.label}</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <DownloadBtn ytVideoId={activeClip.ytVideoId} ytSeconds={activeClip.ytSeconds} label={activeClip.label} />
                <button onClick={() => setActiveClip(null)} className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center transition-colors">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Nav */}
      <nav className="flex items-center justify-between px-4 md:px-6 h-14 border-b border-white/[0.05] bg-[#08080f]/95 backdrop-blur-xl sticky top-0 z-30">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group">
          <div className="w-8 h-8 rounded-lg bg-white/[0.04] group-hover:bg-white/[0.08] flex items-center justify-center transition-colors">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </div>
          <span className="text-sm font-medium hidden sm:block">Back</span>
        </button>
        <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2">
          <div className="w-7 h-7 rounded-lg bg-green-500/10 flex items-center justify-center">
            <CricketLogo size={26} />
          </div>
          <span className="text-white font-bold text-sm hidden sm:block">Match Summary</span>
        </div>
        <div className="w-8" />
      </nav>

      <div className="max-w-4xl w-full mx-auto px-3 sm:px-4 md:px-6 py-5 sm:py-6 flex flex-col gap-4 sm:gap-5">

        {/* ── MATCH SELECTOR (multiple matches in one stream) ── */}
        {summaryList.length > 1 && (
          <div className="flex flex-col gap-2">
            <span className="text-zinc-500 text-xs uppercase tracking-widest">Matches in this stream ({summaryList.length})</span>
            <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {summaryList.map((s, i) => (
                <button
                  key={s.createdAt}
                  onClick={() => { setSummary(s); setSelectedIdx(i); setFilter('all'); setActiveClip(null); }}
                  className={`flex-shrink-0 flex flex-col items-start gap-0.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                    selectedIdx === i
                      ? 'bg-green-500/10 border-green-500/30 text-white'
                      : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: selectedIdx === i ? '#22c55e' : '#52525b' }}>Match {i + 1}</span>
                  <span className="text-xs font-semibold truncate max-w-[120px]">{s.matchTitle}</span>
                  <span className="text-[10px] text-zinc-600">{s.score.runs}/{s.score.wickets} · {s.highlights.length} clips</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── HERO CARD ── */}
        <div className="relative rounded-3xl overflow-hidden border border-white/[0.06]" style={{ background: 'linear-gradient(135deg, #0d1f12 0%, #0a0a14 50%, #0d1220 100%)' }}>
          {/* Subtle grid pattern */}
          <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 1px,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 1px,transparent 40px)' }} />
          {/* Glow */}
          <div className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-10 blur-3xl" style={{ background: 'radial-gradient(circle, #22c55e 0%, transparent 70%)' }} />

          <div className="relative p-6 flex flex-col gap-5">
            {/* Match type badge + title */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/20 tracking-widest">
                  {summary.score.matchType}
                </span>
                <span className="text-zinc-600 text-xs">·</span>
                <span className="text-zinc-500 text-xs">Inning {summary.score.inning}</span>
              </div>
              <h1 className="text-white font-black text-2xl sm:text-3xl leading-tight tracking-tight">{summary.matchTitle}</h1>
            </div>

            {/* Score block */}
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-zinc-400 text-sm font-medium">{summary.score.battingTeam}</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-white font-black" style={{ fontSize: 'clamp(32px, 8vw, 52px)', lineHeight: 1 }}>
                    {summary.score.runs}<span className="text-zinc-600 font-bold text-2xl sm:text-3xl">/{summary.score.wickets}</span>
                  </span>
                </div>
                <span className="text-zinc-500 text-sm">({summary.score.overs}/{summary.score.totalOvers} ov)</span>
                {summary.score.target && (
                  <span className="text-yellow-400 text-sm font-semibold mt-0.5">
                    {summary.score.runs >= summary.score.target
                      ? `Won by ${10 - summary.score.wickets} wickets 🏆`
                      : `Target was ${summary.score.target}`}
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 pb-1">
                <span className="text-zinc-600 text-xs font-medium">vs</span>
                <span className="text-zinc-200 font-bold text-xl">{summary.score.bowlingTeam}</span>
                <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] px-3 py-1 rounded-full">
                  <span className="text-zinc-500 text-xs">CRR</span>
                  <span className="text-white font-bold text-xs">{summary.score.crr}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── WATCH REEL BUTTON ── */}
        {reelClips.length > 0 && (
          <div className="flex gap-3">
            <button
              onClick={() => setReelOpen(true)}
              className="flex-1 relative overflow-hidden rounded-2xl flex items-center justify-between px-5 py-4 transition-all active:scale-[0.99] group"
              style={{ background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)', boxShadow: '0 4px 24px rgba(34,197,94,0.2)' }}
            >
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)' }} />
              <div className="relative flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 2 }}><polygon points="5 3 19 12 5 21 5 3"/></svg>
                </div>
                <div className="flex flex-col items-start">
                  <span className="text-white font-bold text-base leading-tight">Watch Highlight Reel</span>
                  <span className="text-green-300 text-xs">{reelClips.length} clips · auto-play</span>
                </div>
              </div>
              <div className="relative flex items-center gap-1 text-green-300">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
              </div>
            </button>
            <DownloadReelBtn clips={reelClips} matchTitle={summary.matchTitle} />
          </div>
        )}

        {/* ── STATS ROW ── */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { count: fours.length, label: 'FOURS', color: '#60a5fa', bg: 'rgba(96,165,250,0.08)', border: 'rgba(96,165,250,0.15)' },
            { count: sixes.length, label: 'SIXES', color: '#22c55e', bg: 'rgba(34,197,94,0.08)', border: 'rgba(34,197,94,0.15)' },
            { count: wickets.length, label: 'WICKETS', color: '#f87171', bg: 'rgba(248,113,113,0.08)', border: 'rgba(248,113,113,0.15)' },
          ].map(({ count, label, color, bg, border }) => (
            <div key={label} className="rounded-2xl px-2 sm:px-3 py-3 sm:py-4 flex flex-col items-center gap-1" style={{ background: bg, border: `1px solid ${border}` }}>
              <span className="font-black text-3xl sm:text-4xl leading-none" style={{ color }}>{count}</span>
              <span className="text-xs font-bold tracking-widest mt-1" style={{ color }}>{label}</span>
            </div>
          ))}
        </div>

        {/* ── HIGHLIGHTS FEED ── */}
        {summary.highlights.length > 0 && (
          <div className="flex flex-col gap-3">

            {/* Section header */}
            <div className="flex items-center justify-between">
              <span className="text-white font-bold text-lg">Highlights</span>
              <span className="text-zinc-600 text-xs tabular-nums">{summary.highlights.length} moments</span>
            </div>

            {/* Filter tabs */}
            <div className="flex gap-2 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
              {(['all', '6', '4', 'W'] as const).map((f) => {
                const active = filter === f;
                const color = f === '6' ? '#22c55e' : f === '4' ? '#60a5fa' : f === 'W' ? '#f87171' : '#fff';
                const count = f === 'all' ? summary.highlights.length : f === '6' ? sixes.length : f === '4' ? fours.length : wickets.length;
                return (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all"
                    style={active
                      ? { background: f === 'all' ? 'rgba(255,255,255,0.1)' : `${color}18`, borderColor: `${color}40`, color }
                      : { background: 'transparent', borderColor: 'rgba(255,255,255,0.06)', color: '#52525b' }
                    }
                  >
                    {f === 'all' ? 'All' : f === 'W' ? 'Wickets' : f === '6' ? 'Sixes' : 'Fours'}
                    <span className="opacity-60 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* List */}
            <div className="flex flex-col gap-2">
              {filtered.map((h, idx) => {
                const cfg = TYPE_CONFIG[h.type];
                return (
                  <div
                    key={h.id}
                    onClick={() => h.ytVideoId && setActiveClip(h)}
                    className={`flex items-center gap-3.5 rounded-2xl px-4 py-3.5 border transition-all group ${h.ytVideoId ? 'cursor-pointer hover:border-white/[0.1]' : 'cursor-default'}`}
                    style={{ background: 'rgba(255,255,255,0.02)', borderColor: 'rgba(255,255,255,0.05)' }}
                    onMouseEnter={(e) => h.ytVideoId && ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.04)')}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.02)')}
                  >
                    {/* Index */}
                    <span className="text-zinc-700 text-xs w-4 text-right flex-shrink-0 tabular-nums">{idx + 1}</span>

                    {/* Type badge */}
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0 ring-1"
                      style={{ background: cfg.rawBg, color: cfg.color, outline: `1px solid ${cfg.color}25` }}
                    >
                      {h.type}
                    </div>

                    {/* Info */}
                    <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                      <span className="text-white font-semibold text-sm truncate">{h.label}</span>
                      <div className="flex items-center gap-2">
                        <span
                          className="text-[10px] font-black px-1.5 py-0.5 rounded tracking-widest"
                          style={{ background: cfg.rawBg, color: cfg.color }}
                        >
                          {cfg.label}
                        </span>
                        {h.ytVideoId && (
                          <span className="text-zinc-600 text-xs tabular-nums">YT {fmtTime(h.ytSeconds)}</span>
                        )}
                      </div>
                    </div>

                    {/* Play button */}
                    {h.ytVideoId && (
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all"
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="#71717a" style={{ marginLeft: 2 }}><polygon points="5 3 19 12 5 21 5 3"/></svg>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {summary.highlights.length === 0 && (
          <div className="text-center py-16 text-zinc-700 text-sm">
            Is match mein koi highlight record nahi hua
          </div>
        )}

      </div>
    </div>
  );
}
