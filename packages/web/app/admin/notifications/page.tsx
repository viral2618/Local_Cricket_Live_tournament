'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, selectCls, useAdminGuard } from '@/components/AdminShared';

interface Notification { id: string; title: string; body: string; type: string; audience: string; sent_at: string; sent_count: number; }

export default function NotificationsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [matches, setMatches] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('match_started');
  const [audience, setAudience] = useState('all');
  const [matchId, setMatchId] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadData() {
    setLoading(true);
    try {
      const [n, m] = await Promise.all([
        apiFetch('/api/admin/notifications', {}, token || undefined),
        apiFetch('/api/matches/mine', {}, token || undefined),
      ]);
      setNotifications(Array.isArray(n) ? n : []);
      setMatches(Array.isArray(m) ? m : []);
    } catch { setErr('Failed to load data'); }
    finally { setLoading(false); }
  }

  async function sendNotification(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setSending(true);
    try {
      await apiFetch('/api/admin/notifications', { method: 'POST', body: JSON.stringify({ title, body, type, audience, match_id: matchId || undefined }) }, token || undefined);
      setTitle(''); setBody(''); setMatchId('');
      setSending(false);
      loadData();
    } catch (e: any) { setErr(e.message); setSending(false); }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Push Notifications"
        subtitle={'Send your own alerts: "Match starts in 10 minutes", "Final tonight". Pick who gets it: followers of a team, or people near a turf.'}
        action={
          <Link
            href="/admin/notify"
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text)] text-sm font-medium hover:bg-[var(--gc-raised)] transition-colors"
          >
            Test single alert
          </Link>
        }
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Send notification */}
        <AdminCard title="Send Notification">
          <form onSubmit={sendNotification} className="flex flex-col gap-3">
            <input className={inputCls} placeholder="Title (e.g. Match starts in 10 minutes)" value={title} onChange={e => setTitle(e.target.value)} />
            <textarea className={inputCls} placeholder="Body (e.g. Don't miss the final tonight!)" value={body} onChange={e => setBody(e.target.value)} rows={2} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select className={selectCls} value={type} onChange={e => setType(e.target.value as any)}>
                <option value="match_started">Match Started</option>
                <option value="match_ended">Match Ended</option>
                <option value="special_moment">Special Moment</option>
                <option value="custom">Custom</option>
              </select>
              <select className={selectCls} value={audience} onChange={e => setAudience(e.target.value as any)}>
                <option value="all">All Users</option>
                <option value="team_followers">Team Followers</option>
                <option value="turf_nearby">Near Turf</option>
              </select>
            </div>
            <select className={selectCls} disabled={audience !== 'team_followers'} value={matchId} onChange={e => setMatchId(e.target.value)}>
              <option value="">-- Select Match (for team followers) --</option>
              {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <p className="text-[var(--gc-text-3)] text-xs">Audience &quot;Team Followers&quot; requires selecting a match.</p>
            <button type="submit" disabled={sending || !title || !body} className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed">
              {sending ? 'Sending…' : '+ Send Notification'}
            </button>
          </form>
        </AdminCard>

        {/* History */}
        <AdminCard title="Notification History">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : notifications.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No notifications sent yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Title</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Type</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Audience</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Sent</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Recipients</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.map((n) => (
                    <tr key={n.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{n.title}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{n.type}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{n.audience}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-3)] text-xs tabular-nums whitespace-nowrap">{new Date(n.sent_at).toLocaleString()}</td>
                      <td className="py-3 text-right text-[var(--gc-text-2)] text-sm tabular-nums">{n.sent_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
