'use client';
import { useEffect, useState } from 'react';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import AppManual from '@/components/AppManual';
import { useAuthStore } from '@/store/authStore';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import Image from 'next/image';
import AppShell from '@/components/AppShell';
import HeroMatchBanner from '@/components/HeroMatchBanner';
import LiveMatchesSection from '@/components/LiveMatchesSection';
import UpcomingMatchesSection from '@/components/UpcomingMatchesSection';
import CompletedMatchesSection from '@/components/CompletedMatchesSection';
import { useAllLiveScores } from '@/hooks/useAllLiveScores';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
  reel_clips?: { ytVideoId: string; ytSeconds: number; type: string; label: string; batter: string }[];
}

// ── Loading Skeleton ──────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-white/[0.05] bg-white/[0.02] p-5 flex flex-col gap-4 overflow-hidden relative">
      <div className="absolute inset-0 animate-shimmer" />
      <div className="flex items-center justify-between">
        <div className="h-5 w-16 rounded-full bg-white/[0.06]" />
        <div className="h-4 w-24 rounded-full bg-white/[0.04]" />
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.06]" />
          <div className="h-3 w-12 rounded-full bg-white/[0.04]" />
        </div>
        <div className="w-9 h-9 rounded-full bg-white/[0.04]" />
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.06]" />
          <div className="h-3 w-12 rounded-full bg-white/[0.04]" />
        </div>
      </div>
      <div className="h-12 rounded-2xl bg-white/[0.04]" />
      <div className="h-10 rounded-2xl bg-white/[0.04]" />
    </div>
  );
}

function LoadingState({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-6">
      {/* Spinner + message */}
      <div className="flex items-center gap-3 px-1">
        <div className="relative w-5 h-5 flex-shrink-0">
          <div className="absolute inset-0 border-2 border-white/10 border-t-green-500 rounded-full animate-spin" />
        </div>
        <span className="text-zinc-600 text-sm">{message}</span>
      </div>
      {/* Skeleton cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <div className="flex flex-col gap-3">
        {[1, 2].map(i => (
          <div key={i} className="rounded-2xl border border-white/[0.05] bg-white/[0.02] h-20 relative overflow-hidden">
            <div className="absolute inset-0 animate-shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Empty State ───────────────────────────────────────────────
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-6 text-center">
      {/* Animated cricket ball */}
      <div className="relative">
        <div className="absolute inset-0 w-20 h-20 rounded-full bg-green-500/10 animate-ping" style={{ animationDuration: '2.5s' }} />
        <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-red-600 to-red-900 shadow-2xl shadow-red-900/50 flex items-center justify-center">
          <svg className="w-full h-full absolute inset-0" viewBox="0 0 80 80" fill="none">
            <path d="M 15 40 Q 27 20 40 40 Q 53 60 65 40" stroke="white" strokeWidth="2" strokeOpacity="0.3" fill="none" />
            <path d="M 15 40 Q 27 60 40 40 Q 53 20 65 40" stroke="white" strokeWidth="2" strokeOpacity="0.3" fill="none" />
          </svg>
          <div className="absolute top-3 left-4 w-5 h-2.5 rounded-full bg-white/20 blur-sm rotate-[-30deg]" />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-white font-bold text-xl">Koi match schedule nahi</h3>
        <p className="text-zinc-600 text-sm max-w-xs leading-relaxed">
          Admin se match add karwao — phir yahan live, upcoming aur completed matches dikhenge aap sabko 
        </p>
      </div>

      <div className="flex items-center gap-2 text-zinc-700 text-xs border border-white/[0.05] rounded-full px-4 py-2 bg-white/[0.02]">
        <span className="text-green-600">●</span>
        Waiting for matches to be scheduled...
      </div>
    </div>
  );
}

// ── Footer ────────────────────────────────────────────────────
function HomeFooter() {
  const LINKS = [
    { label: 'Live', href: '/#live' },
    { label: 'Scores', href: '/#scores' },
    { label: 'Highlights', href: '/#highlights' },
    { label: 'Chat', href: '/#chat' },
  ];
  const FEATURES = ['Live Streaming', 'Ball-by-Ball', 'Multi-Camera', 'Live Chat', 'Instant Alerts', 'Live Scores'];

  return (
    <footer className="border-t border-white/[0.05] mt-6">
      {/* Feature ticker */}
      <div className="border-b border-white/[0.04] bg-white/[0.01] py-2.5 overflow-hidden select-none">
        <div className="flex items-center gap-8 whitespace-nowrap w-max animate-ticker">
          {[...FEATURES, ...FEATURES].map((f, i) => (
            <div key={i} className="flex items-center gap-2 text-zinc-700 text-[11px] font-medium">
              <span className="text-green-600/60">●</span>
              <span>{f}</span>
              <span className="text-zinc-800 ml-3">·</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main footer */}
      <div className="px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <Image src="/gullycast-logo.svg" alt="Gullycast" width={130} height={39} />
        </div>

        {/* Links */}
        <div className="flex items-center gap-1">
          {LINKS.map((l, i) => (
            <a key={l.label} href={l.href}
              className="text-zinc-700 hover:text-zinc-300 text-xs px-3 py-1.5 rounded-lg hover:bg-white/[0.04] transition-all">
              {l.label}
            </a>
          ))}
        </div>

        {/* Copyright */}
        <p className="text-zinc-800 text-[11px]">© 2025 Gullycast · Made with ❤️ for cricket fans</p>
      </div>
    </footer>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function Home() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [navigating, setNavigating] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  function goToMatch(id: string) {
    setNavigating(id);
    router.push(`/match/${id}/watch`);
  }

  function goToCompleted(id: string) {
    router.push(`/match/${id}/summary`);
  }

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    apiFetch('/api/matches', {}, token || undefined)
      .then(setMatches)
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, [_hasHydrated]);

  const q = searchQuery.trim().toLowerCase();
  const filteredMatches = q
    ? matches.filter(m =>
        m.title.toLowerCase().includes(q) ||
        m.venue?.toLowerCase().includes(q) ||
        m.team_home?.toLowerCase().includes(q) ||
        m.team_away?.toLowerCase().includes(q)
      )
    : matches;

  const liveMatches    = filteredMatches.filter(m => m.status === 'live');
  const upcomingMatches = filteredMatches.filter(m => m.status === 'upcoming');
  const completedMatches = filteredMatches.filter(m => m.status === 'completed');

  const { scores: liveScores, ready: scoresReady } = useAllLiveScores(liveMatches.map(m => m.id));

  const isLoading = loading || (!loading && liveMatches.length > 0 && !scoresReady);
  const isSearching = q.length > 0;
  const noResults = isSearching && filteredMatches.length === 0 && !loading;

  if (!_hasHydrated) return null;

  return (
    <AppShell liveCount={liveMatches.length} onSearch={setSearchQuery}>
      <div className="min-h-screen bg-[#0b0c14] text-white font-sans">

        {/* Ambient blobs */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-40 -left-20 w-[600px] h-[600px] rounded-full bg-green-600/[0.05] blur-[120px]" />
          <div className="absolute top-[40%] -right-40 w-[400px] h-[400px] rounded-full bg-blue-500/[0.04] blur-[100px]" />
          <div className="absolute -bottom-20 left-[30%] w-[500px] h-[300px] rounded-full bg-emerald-900/[0.10] blur-[80px]" />
        </div>

        {/* Hero */}
        <div className="relative border-b border-white/[0.05]">
          <HeroMatchBanner
            match={liveMatches[0] ?? upcomingMatches[0] ?? null}
            score={liveMatches[0] ? (liveScores[liveMatches[0].id] ?? null) : null}
            onWatch={goToMatch}
            navigating={navigating === (liveMatches[0]?.id ?? upcomingMatches[0]?.id)}
            liveCount={liveMatches.length}
            upcomingCount={upcomingMatches.length}
            totalCount={matches.length}
          />
        </div>

        {/* Main content */}
        <main className="relative px-4 sm:px-5 py-7 flex flex-col gap-9">

          {isLoading && (
            <LoadingState message={loading ? 'Matches load ho rahe hain...' : 'Live scores aa rahe hain...'} />
          )}

          {!isLoading && noResults && (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
              <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                </svg>
              </div>
              <div>
                <p className="text-white font-semibold text-sm">No matches found</p>
                <p className="text-zinc-600 text-xs mt-1">No results for &quot;{searchQuery}&quot;</p>
              </div>
            </div>
          )}

          {!isLoading && !noResults && matches.length === 0 && <EmptyState />}

          {!isLoading && matches.length > 0 && (
            <>
              <LiveMatchesSection
                matches={liveMatches}
                scores={liveScores}
                navigating={navigating}
                onWatch={goToMatch}
                onPrefetch={id => router.prefetch(`/match/${id}/watch`)}
              />
              <UpcomingMatchesSection
                matches={upcomingMatches}
                navigating={navigating}
                onWatch={goToMatch}
              />
              <CompletedMatchesSection
                matches={completedMatches}
                onNavigate={goToCompleted}
              />
            </>
          )}
        </main>

        <HomeFooter />
        <AppManual />
        <PWAInstallPrompt />
      </div>
    </AppShell>
  );
}
