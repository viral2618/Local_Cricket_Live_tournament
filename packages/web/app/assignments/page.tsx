'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { EmptyState, StatusBadge } from '@/components/Ui';
import { Icon } from '@/components/Icon';
import { assignmentHref, assignmentRole, assignmentWhen, useMyAssignments } from '@/components/ScorerAssignments';
import { useAuthStore } from '@/store/authStore';

export default function AssignmentsPage() {
  const { _hasHydrated, isAuthenticated } = useAuthStore();
  const router = useRouter();
  const { assignments, loading } = useMyAssignments();

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) router.replace('/login');
  }, [_hasHydrated]);

  if (!_hasHydrated) {
    return (
      <AppShell liveCount={0}>
        <main className="mx-auto w-full max-w-[900px] px-4 sm:px-5 py-7 pb-24 lg:pb-10 flex flex-col gap-6">
          <header>
            <h1 className="gc-h2 text-[clamp(26px,3.5vw,34px)] text-[var(--gc-text)]">Your assignments</h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">Loading your matches…</p>
          </header>
          <div className="gc-card p-4" aria-busy="true">
            {[0, 1].map((i) => (
              <div key={i} className={`flex items-center gap-3 py-4 ${i > 0 ? 'border-t border-[var(--gc-border)]' : ''}`}>
                <span className="w-10 h-10 rounded-full bg-[var(--gc-raised)] animate-pulse shrink-0" />
                <div className="flex-1 flex flex-col gap-2">
                  <span className="h-3.5 w-2/5 rounded bg-[var(--gc-raised)] animate-pulse" />
                  <span className="h-3 w-3/5 rounded bg-[var(--gc-raised)] animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        </main>
      </AppShell>
    );
  }

  const live = assignments.filter((a) => a.match_status === 'live').length;

  return (
    <AppShell liveCount={live}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[900px] px-4 sm:px-5 py-7 pb-24 lg:pb-10 flex flex-col gap-6">
          <header>
            <h1 className="gc-h2 text-[clamp(26px,3.5vw,34px)] text-[var(--gc-text)]">Your assignments</h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5 max-w-[58ch]">
              Matches where you are the scorer or camera operator. Log in with the same email the organiser used.
            </p>
          </header>

          {loading ? (
            <div className="gc-card p-4" aria-busy="true">
              {[0, 1].map((i) => (
                <div key={i} className={`flex items-center gap-3 py-4 ${i > 0 ? 'border-t border-[var(--gc-border)]' : ''}`}>
                  <span className="w-10 h-10 rounded-full bg-[var(--gc-raised)] animate-pulse shrink-0" />
                  <div className="flex-1 flex flex-col gap-2">
                    <span className="h-3.5 w-2/5 rounded bg-[var(--gc-raised)] animate-pulse" />
                    <span className="h-3 w-3/5 rounded bg-[var(--gc-raised)] animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : assignments.length === 0 ? (
            <div className="gc-card">
              <EmptyState
                art="radio"
                title="No assignments yet"
                text="When an organiser adds you as a scorer or camera operator, the match will show up here."
              />
            </div>
          ) : (
            <section className="gc-card p-2 sm:p-3" aria-label="Assigned matches">
              {assignments.map((a, i) => {
                const status = a.match_status === 'live' ? 'live' : a.match_status === 'completed' ? 'done' : 'upcoming';
                return (
                  <Link
                    key={a.id}
                    href={assignmentHref(a)}
                    className={`flex items-center gap-3 px-2 sm:px-3 py-3.5 rounded-xl hover:bg-[var(--gc-raised)]/50 transition-colors ${i > 0 ? 'border-t border-[var(--gc-border)]' : ''}`}
                  >
                    <span className="w-10 h-10 rounded-full grid place-items-center bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] shrink-0">
                      <Icon name={a.role === 'camera' ? 'camera' : 'scoreboard'} size={19} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <strong className="text-[14.5px] text-[var(--gc-text)] gc-truncate">{a.match_title}</strong>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-[var(--gc-border)] text-[var(--gc-text-2)]">
                          {assignmentRole(a.role)}
                        </span>
                      </span>
                      <span className="block text-[12.5px] text-[var(--gc-text-2)] mt-1">
                        {[a.match_venue, assignmentWhen(a.match_date)].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={status} />
                      <Icon name="chevR" size={15} className="text-[var(--gc-text-3)]" />
                    </span>
                  </Link>
                );
              })}
            </section>
          )}

          <p className="text-[12px] text-[var(--gc-text-3)]">
            Something missing? Ask the organiser to add you with <strong className="text-[var(--gc-text-2)]">this same email address</strong>, or check the invite they sent.
          </p>
        </main>
      </div>
    </AppShell>
  );
}
