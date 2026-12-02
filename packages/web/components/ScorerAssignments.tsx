'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from './Icon';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';

export interface ScorerAssignment {
  id: string;
  name: string;
  email: string;
  role: 'scorer' | 'camera';
  match_id: string | null;
  match_title: string | null;
  match_venue: string | null;
  match_date: string | null;
  match_status: string | null;
}

export function useMyAssignments() {
  const { token, _hasHydrated, isAuthenticated } = useAuthStore();
  const [assignments, setAssignments] = useState<ScorerAssignment[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!_hasHydrated || !isAuthenticated()) {
      setAssignments([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    apiFetch('/api/scorers/me', {}, token || undefined)
      .then((rows) => { if (alive) setAssignments(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (alive) setAssignments([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [_hasHydrated, token]);

  return {
    assignments: assignments.filter((a) => !!a.match_id && !!a.match_title),
    loading,
  };
}

export function assignmentRole(role: string): string {
  return role === 'camera' ? 'Camera operator' : 'Scorer';
}

export function assignmentWhen(date: string | null): string {
  if (!date) return 'Date to be announced';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Date to be announced';
  return d.toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  });
}

export function assignmentHref(a: ScorerAssignment): string {
  if (!a.match_id) return '/assignments';
  if (a.role === 'scorer') return `/match/${a.match_id}/score`;
  return `/match/${a.match_id}/watch`;
}

export default function ScorerAssignmentBanner() {
  const { assignments, loading } = useMyAssignments();
  const [hidden, setHidden] = useState(false);

  const open = assignments.filter((a) => a.match_status !== 'completed');
  if (hidden || loading || open.length === 0) return null;

  const first = open[0];
  const role = assignmentRole(first.role);
  const live = first.match_status === 'live';
  const meta = [first.match_venue, assignmentWhen(first.match_date)].filter(Boolean).join(', ');

  return (
    <section className="gc-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4" aria-label="Your scorer assignment">
      <div className="flex items-start gap-3 min-w-0">
        <span className="w-10 h-10 rounded-full grid place-items-center bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] shrink-0">
          <Icon name={first.role === 'camera' ? 'camera' : 'scoreboard'} size={19} />
        </span>
        <div className="min-w-0">
          <span className="gc-badge gc-badge--ochre mb-2 inline-flex">{role} assignment</span>
          <p className="text-[15px] font-semibold text-[var(--gc-text)] gc-truncate">
            {first.match_title}
          </p>
          <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5">{meta || 'Venue to be announced'}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {live && (
          <span className="gc-badge gc-badge--live"><i className="gc-live-dot" />Live</span>
        )}
        <Link href={assignmentHref(first)} className="gc-btn gc-btn--secondary min-h-[36px] px-3.5 text-[13px] rounded-[8px]">
          {first.role === 'scorer' ? 'Open scorer panel' : 'Open match'}
        </Link>
        {open.length > 1 && (
          <Link href="/assignments" className="text-[12.5px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">
            See all {open.length}
          </Link>
        )}
        <button
          onClick={() => setHidden(true)}
          className="w-8 h-8 grid place-items-center rounded-full text-[var(--gc-text-3)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)] transition-colors"
          aria-label="Hide assignment"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </section>
  );
}
