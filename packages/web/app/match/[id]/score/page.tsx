'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ScoreControl from '@/components/ScoreControl';
import { EmptyState, Notice, PitchLoader } from '@/components/Ui';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useMyAssignments } from '@/components/ScorerAssignments';

interface Match {
  id: string;
  title: string;
  team_home?: string;
  team_away?: string;
  venue?: string;
  status?: string;
  created_by?: string;
}

export default function ScorerScorePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { _hasHydrated, isAuthenticated, token, user } = useAuthStore();
  const { assignments, loading: assignmentsLoading } = useMyAssignments();
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
  }, [_hasHydrated, isAuthenticated, router]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setLoading(true);
    apiFetch(`/api/matches/${id}`, { cache: 'no-store' }, token || undefined)
      .then((data) => { if (alive) setMatch(data); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Could not load match.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id, token]);

  const assignment = assignments.find((a) => a.match_id === id);
  const isOwnerAdmin = user?.role === 'admin' && (!match?.created_by || match.created_by === user.id);
  const isAssignedScorer = !!assignment && assignment.role === 'scorer';
  const canScore = (isOwnerAdmin || isAssignedScorer) && (match?.status || assignment?.match_status) !== 'completed';

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-5 py-7 pb-24 lg:pb-10 flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="text-[12px] font-semibold uppercase tracking-[.08em] text-[var(--gc-text-3)]">
            {isOwnerAdmin ? 'Admin scoring' : 'Scorer panel'}
          </p>
          <h1 className="gc-h2 text-[clamp(24px,3.2vw,34px)] text-[var(--gc-text)]">
            {match?.title || 'Match scoring'}
          </h1>
          <p className="text-[13.5px] text-[var(--gc-text-2)]">
            {[match?.team_home, match?.team_away].filter(Boolean).join(' vs ')}
            {match?.venue ? `, ${match.venue}` : ''}
          </p>
        </header>

        {error && <Notice tone="red" icon="alert">{error}</Notice>}

        {loading || (assignmentsLoading && !isOwnerAdmin) ? (
          <div className="gc-card p-10 flex justify-center">
            <PitchLoader sm text="Loading scorer panel…" sub="Verifying scorer credentials & match controls" />
          </div>
        ) : !isOwnerAdmin && !assignment ? (
          <div className="gc-card">
            <EmptyState art="shield" title="No scorer access" text="This match is not assigned to your account. Ask the organiser to add you with this same email." />
          </div>
        ) : !isOwnerAdmin && assignment?.role !== 'scorer' ? (
          <div className="gc-card">
            <EmptyState art="camera" title="Camera assignment" text="This assignment is for camera operation. Scoring controls are only for scorer assignments." />
          </div>
        ) : (
          <>
            {!canScore && <Notice tone="ochre" icon="info">This match is completed. Scoring is locked.</Notice>}
            <ScoreControl
              matchId={id}
              matchTitle={match?.title || assignment?.match_title || 'Match'}
              teamHome={match?.team_home}
              teamAway={match?.team_away}
            />
          </>
        )}
      </main>
    </AppShell>
  );
}
