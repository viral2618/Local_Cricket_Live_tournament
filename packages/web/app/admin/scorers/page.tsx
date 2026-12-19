'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, selectCls, useAdminGuard } from '@/components/AdminShared';

interface Scorer { id: string; name: string; email: string; role: 'scorer' | 'camera'; match_id?: string; match_title?: string; created_at: string; is_active: boolean; }

interface EmailStatus { sent: boolean; reason?: string; provider?: string }
interface InviteNotice { tone: 'ok' | 'warn'; text: string; copy?: string }

export default function ScorersPage() {
  const { token, isAdmin } = useAdminGuard();
  const [scorers, setScorers] = useState<Scorer[]>([]);
  const [matches, setMatches] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState<InviteNotice | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'scorer' | 'camera'>('scorer');
  const [matchId, setMatchId] = useState('');
  const [creating, setCreating] = useState(false);
  const [resendingId, setResendingId] = useState('');
  const [savingMatchId, setSavingMatchId] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadData() {
    setLoading(true);
    try {
      const [s, m] = await Promise.all([
        apiFetch('/api/admin/scorers', {}, token || undefined),
        apiFetch('/api/matches/mine', {}, token || undefined),
      ]);
      setScorers(Array.isArray(s) ? s : []);
      setMatches(Array.isArray(m) ? m : []);
    } catch { setErr('Could not load scorers. Check your connection and try again.'); }
    finally { setLoading(false); }
  }

  function inviteText(s: { name: string; email: string; role: 'scorer' | 'camera' }, matchTitle: string) {
    const roleLabel = s.role === 'camera' ? 'camera operator' : 'scorer';
    return [
      `You are assigned as the ${roleLabel} for ${matchTitle} on Gullycast.`,
      `Log in with ${s.email} to see the match.`,
      `${process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://gullycast.com'}/login?email=${encodeURIComponent(s.email)}`,
    ].join('\n');
  }

  function showEmailResult(status: EmailStatus | null | undefined, scorer: { name: string; email: string; role: 'scorer' | 'camera' }, matchTitle: string) {
    if (!matchTitle) {
      setNotice({ tone: 'warn', text: 'Scorer added. Assign a match to send the invite email.' });
      return;
    }
    if (status?.sent) {
      setNotice({ tone: 'ok', text: `Invite email sent to ${scorer.email}.` });
      return;
    }
    const reason = status?.reason === 'email_not_configured'
      ? 'Email sending is not set up on the server yet.'
      : `The invite email could not be sent${status?.reason ? ` (${status.reason})` : ''}.`;
    setNotice({
      tone: 'warn',
      text: `${reason} Copy the invite below and send it on WhatsApp.`,
      copy: inviteText(scorer, matchTitle),
    });
  }

  async function copyInvite(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setErr('Could not copy. Select the text and copy it manually.');
    }
  }

  async function addScorer(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setNotice(null); setCreating(true);
    const chosenMatch = matches.find(m => m.id === matchId);
    const payload = { name, email, role, match_id: matchId || undefined };
    try {
      const created = await apiFetch('/api/admin/scorers', { method: 'POST', body: JSON.stringify(payload) }, token || undefined);
      setName(''); setEmail(''); setMatchId('');
      setCreating(false);
      showEmailResult(created?.email_status, { name: payload.name, email: payload.email, role: payload.role }, chosenMatch?.title || '');
      loadData();
    } catch (e: any) { setErr(e.message); setCreating(false); }
  }

  async function resendEmail(s: Scorer) {
    if (!s.match_id) { setNotice({ tone: 'warn', text: 'Assign a match to this scorer first.' }); return; }
    setErr(''); setNotice(null); setResendingId(s.id);
    try {
      const result = await apiFetch(`/api/admin/scorers/${s.id}/resend`, { method: 'POST' }, token || undefined);
      showEmailResult(result?.email_status, { name: s.name, email: s.email, role: s.role }, s.match_title || '');
    } catch (e: any) {
      setNotice({
        tone: 'warn',
        text: `${e.message}. Copy the invite below and send it on WhatsApp.`,
        copy: inviteText(s, s.match_title || 'your match'),
      });
    } finally { setResendingId(''); }
  }

  async function assignMatch(s: Scorer, nextMatchId: string) {
    setErr(''); setNotice(null); setSavingMatchId(s.id);
    const matchTitle = matches.find(m => m.id === nextMatchId)?.title || '';
    try {
      const result = await apiFetch(`/api/admin/scorers/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ match_id: nextMatchId || null }),
      }, token || undefined);
      if (nextMatchId) showEmailResult(result?.email_status, s, matchTitle);
      else setNotice({ tone: 'warn', text: 'Match removed from this scorer.' });
      loadData();
    } catch (e: any) { setErr(e.message); }
    finally { setSavingMatchId(''); }
  }

  async function toggleActive(id: string, current: boolean) {
    try {
      await apiFetch(`/api/admin/scorers/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined);
      loadData();
    } catch (e: any) { setErr(e.message); }
  }

  async function removeScorer(id: string) {
    if (confirmRemoveId !== id) { setConfirmRemoveId(id); return; }
    setConfirmRemoveId('');
    try {
      await apiFetch(`/api/admin/scorers/${id}`, { method: 'DELETE' }, token || undefined);
      loadData();
    } catch (e: any) { setErr(e.message); }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Scorers & Roles"
        subtitle="Invite friends as scorers or camera operators for one match. They get an email with the match details and see it on their home screen after logging in."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      {notice && (
        <div className={`px-4 py-3 rounded-xl border text-sm ${notice.tone === 'ok' ? 'border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]' : 'border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'}`}>
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0">{notice.text}</p>
            <button onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss">×</button>
          </div>
          {notice.copy && (
            <div className="mt-3 flex flex-col gap-2">
              <pre className="whitespace-pre-wrap break-words rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--gc-text-2)] font-sans">{notice.copy}</pre>
              <button onClick={() => copyInvite(notice.copy!)} className="self-start px-3 py-2 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-xs font-semibold hover:bg-[var(--gc-glass-lens)] transition-colors">
                {copied ? 'Copied' : 'Copy invite'}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-5">
        {/* Invite scorer */}
        <AdminCard title="Invite Scorer / Camera Operator">
          <form onSubmit={addScorer} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input className={inputCls} placeholder="Name" value={name} onChange={e => setName(e.target.value)} />
              <input className={inputCls} type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select className={selectCls} value={role} onChange={e => setRole(e.target.value as any)}>
                <option value="scorer">Scorer</option>
                <option value="camera">Camera Operator</option>
              </select>
              <select className={selectCls} value={matchId} onChange={e => setMatchId(e.target.value)}>
                <option value="">-- Match (optional) --</option>
                {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
              </select>
            </div>
            <p className="text-[var(--gc-text-3)] text-xs">Pick a match to send the invite email straight away. Without a match they are added, but no email goes out until you assign one.</p>
            <button type="submit" disabled={creating || !name || !email} className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Inviting…' : '+ Invite'}
            </button>
          </form>
        </AdminCard>

        {/* Scorers list */}
        <AdminCard title="All Scorers & Operators">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : scorers.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No scorers yet. Invite one above.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Name</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Email</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Role</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Match</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Status</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {scorers.map((s) => (
                    <tr key={s.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{s.name}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{s.email}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${s.role === 'scorer' ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-ochre-ink)]'}`}>
                          {s.role === 'scorer' ? 'Scorer' : 'Camera'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm">
                        <select
                          value={s.match_id || ''}
                          onChange={e => assignMatch(s, e.target.value)}
                          disabled={savingMatchId === s.id}
                          aria-label={`Match for ${s.name}`}
                          className="min-h-[36px] max-w-[220px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--gc-text-2)] outline-none focus:border-[var(--gc-ochre)]/60 disabled:opacity-50"
                        >
                          <option value="">No match</option>
                          {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
                        </select>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <button onClick={() => toggleActive(s.id, s.is_active)} className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${s.is_active ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/25' : 'bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border-[var(--gc-live)]/25'}`}>
                          {s.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => resendEmail(s)}
                          disabled={resendingId === s.id || !s.match_id}
                          title={s.match_id ? 'Send the assignment email again' : 'Assign a match first'}
                          className="text-[var(--gc-text-2)] text-xs font-medium hover:text-[var(--gc-ochre-ink)] disabled:opacity-35 disabled:cursor-not-allowed mr-3"
                        >
                          {resendingId === s.id ? 'Sending…' : 'Resend email'}
                        </button>
                        <button
                          onClick={() => removeScorer(s.id)}
                          onBlur={() => setConfirmRemoveId('')}
                          className={`text-xs font-medium transition-colors ${confirmRemoveId === s.id ? 'text-[var(--gc-live-ink)] underline' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'}`}
                        >
                          {confirmRemoveId === s.id ? 'Confirm?' : 'Remove'}
                        </button>
                      </td>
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
