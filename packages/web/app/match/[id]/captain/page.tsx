'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { PitchLoader } from '@/components/Ui';

interface PreMatchRules {
  preset: 'box6' | 'box8' | 'tennis10' | 'custom';
  matchType: 'Box Cricket' | 'Tennis Ball' | 'Leather Ball';
  totalOvers: number;
  lastManBats: boolean;
  oneBounceOut: boolean;
  freeHitEnabled: boolean;
  maxWickets: number;
}

interface PreMatchToss {
  status: 'pending' | 'done';
  calledBy?: 'home' | 'away';
  call?: 'heads' | 'tails';
  result?: 'heads' | 'tails';
  winnerSide?: 'home' | 'away';
  winnerTeam?: string;
  decision?: 'bat' | 'bowl';
  battingFirstTeam?: string;
  bowlingFirstTeam?: string;
  flippedAt?: string;
}

interface PreMatchSetup {
  rules: PreMatchRules;
  toss: PreMatchToss;
  updatedAt: string;
  updatedBySide?: 'home' | 'away';
}

interface CaptainInviteData {
  matchId: string;
  title: string;
  venue: string;
  status: string;
  side: 'home' | 'away';
  teamName: string;
  teamHome?: string;
  teamAway?: string;
  squad: string[];
  preMatch?: PreMatchSetup;
}

const RULE_PRESETS: { key: 'box6' | 'box8' | 'tennis10'; label: string; sub: string; rules: PreMatchRules }[] = [
  {
    key: 'box6',
    label: 'Box 6-Over',
    sub: 'Last Man · Free Hit · 7 wkts',
    rules: {
      preset: 'box6',
      matchType: 'Box Cricket',
      totalOvers: 6,
      lastManBats: true,
      oneBounceOut: false,
      freeHitEnabled: true,
      maxWickets: 7,
    },
  },
  {
    key: 'box8',
    label: 'Box 8-Over',
    sub: 'Last Man · Free Hit · 8 wkts',
    rules: {
      preset: 'box8',
      matchType: 'Box Cricket',
      totalOvers: 8,
      lastManBats: true,
      oneBounceOut: false,
      freeHitEnabled: true,
      maxWickets: 8,
    },
  },
  {
    key: 'tennis10',
    label: 'Tennis 10-Over',
    sub: 'Standard · 10 wkts · Free Hit',
    rules: {
      preset: 'tennis10',
      matchType: 'Tennis Ball',
      totalOvers: 10,
      lastManBats: false,
      oneBounceOut: false,
      freeHitEnabled: true,
      maxWickets: 10,
    },
  },
];

const DEFAULT_RULES: PreMatchRules = RULE_PRESETS[0].rules;

function CaptainInviteContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [invite, setInvite] = useState<CaptainInviteData | null>(null);
  const [players, setPlayers] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  // Pre-match Rules Preset + Digital Toss state
  const [rules, setRules] = useState<PreMatchRules>(DEFAULT_RULES);
  const [toss, setToss] = useState<PreMatchToss>({ status: 'pending' });
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesSaved, setRulesSaved] = useState(false);
  const [rulesError, setRulesError] = useState('');
  const [coinCall, setCoinCall] = useState<'heads' | 'tails'>('heads');
  const [flipping, setFlipping] = useState(false);
  const [tossSaving, setTossSaving] = useState(false);
  const [tossError, setTossError] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Missing captain invite token. Ask the match organizer to send a fresh link.');
      setLoading(false);
      return;
    }
    apiFetch(`/api/matches/captain-invite/details?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((data: CaptainInviteData) => {
        setInvite(data);
        setPlayers(Array.isArray(data.squad) ? data.squad : []);
        if (data.preMatch?.rules) setRules(data.preMatch.rules);
        if (data.preMatch?.toss) setToss(data.preMatch.toss);
      })
      .catch((e: any) => setError(e?.message || 'Invite link expired or invalid'))
      .finally(() => setLoading(false));
  }, [token]);

  function addSinglePlayer() {
    const clean = newName.trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!clean) return;
    if (players.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      setNewName('');
      return;
    }
    if (players.length >= 15) return;
    setPlayers((prev) => [...prev, clean]);
    setNewName('');
    setSaved(false);
  }

  function applyBulkList() {
    const parts = bulkText
      .split(/[\n,;]+/)
      .map((s) => s.replace(/^\d+[\).\s-]+/, '').trim().replace(/\s+/g, ' ').slice(0, 48))
      .filter(Boolean);
    const next = [...players];
    const seen = new Set(next.map((p) => p.toLowerCase()));
    for (const p of parts) {
      if (next.length >= 15) break;
      if (!seen.has(p.toLowerCase())) {
        seen.add(p.toLowerCase());
        next.push(p);
      }
    }
    setPlayers(next);
    setBulkText('');
    setShowBulk(false);
    setSaved(false);
  }

  function removePlayer(idx: number) {
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
    setSaved(false);
  }

  async function saveSquad() {
    if (!token || players.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch('/api/matches/captain-invite/squad', {
        method: 'POST',
        body: JSON.stringify({ token, players }),
      });
      if (Array.isArray(res?.players)) setPlayers(res.players);
      setSaved(true);
    } catch (e: any) {
      setError(e?.message || 'Failed to save Playing XI');
    } finally {
      setSaving(false);
    }
  }

  async function saveRulesPreset() {
    if (!token) return;
    setRulesSaving(true);
    setRulesError('');
    setRulesSaved(false);
    try {
      const res = await apiFetch('/api/matches/captain-invite/prematch', {
        method: 'POST',
        body: JSON.stringify({ token, rules }),
      });
      if (res?.preMatch?.rules) setRules(res.preMatch.rules);
      if (res?.preMatch?.toss) setToss(res.preMatch.toss);
      setRulesSaved(true);
    } catch (e: any) {
      setRulesError(e?.message || 'Failed to save match rules');
    } finally {
      setRulesSaving(false);
    }
  }

  async function flipDigitalToss() {
    if (!token || flipping || toss.status === 'done') return;
    setFlipping(true);
    setTossError('');
    try {
      const [res] = await Promise.all([
        apiFetch('/api/matches/captain-invite/toss', {
          method: 'POST',
          body: JSON.stringify({ token, call: coinCall }),
        }),
        new Promise((r) => setTimeout(r, 750)),
      ]);
      if (res?.preMatch?.toss) setToss(res.preMatch.toss);
    } catch (e: any) {
      setTossError(e?.message || 'Could not flip digital toss');
    } finally {
      setFlipping(false);
    }
  }

  async function chooseTossDecision(decision: 'bat' | 'bowl') {
    if (!token || toss.status !== 'done') return;
    setTossSaving(true);
    setTossError('');
    try {
      const res = await apiFetch('/api/matches/captain-invite/prematch', {
        method: 'POST',
        body: JSON.stringify({ token, decision }),
      });
      if (res?.preMatch?.toss) setToss(res.preMatch.toss);
    } catch (e: any) {
      setTossError(e?.message || 'Could not save toss decision');
    } finally {
      setTossSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-[var(--gc-bg)]">
        <PitchLoader text="Verifying captain pass…" sub="Loading match roster sheet" />
      </div>
    );
  }

  if (error && !invite) {
    return (
      <div className="min-h-[100dvh] grid place-items-center px-5 bg-[var(--gc-bg)]">
        <div className="max-w-[420px] w-full rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 text-center flex flex-col gap-3">
          <h1 className="text-[20px] font-bold text-[var(--gc-text)]">Captain link unavailable</h1>
          <p className="text-[13.5px] text-[var(--gc-text-2)]">{error}</p>
          <Link
            href={`/match/${id}/watch?src=captain`}
            className="mt-2 min-h-[44px] rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] font-bold text-sm grid place-items-center"
          >
            Open Live Match Page
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--gc-bg)] text-[var(--gc-text)] py-8 px-4">
      <div className="max-w-[560px] mx-auto flex flex-col gap-5">
        <header className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">
            Gullycast · Captain Roster Handoff
          </span>
          <h1 className="text-[22px] font-bold leading-tight">{invite?.title}</h1>
          <p className="text-[13px] text-[var(--gc-text-3)]">
            {invite?.venue || 'Local Cricket Ground'} · Submitting squad for{' '}
            <strong className="text-[var(--gc-text)]">{invite?.teamName}</strong>
          </p>
        </header>

        <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold">Playing XI &amp; Subs ({players.length}/15)</h2>
              <p className="text-[12.5px] text-[var(--gc-text-3)]">
                Add player names so the scorer taps players directly and every boundary/wicket goes onto their Career Card.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBulk((v) => !v)}
              className="shrink-0 text-xs font-semibold text-[var(--gc-brand)] hover:underline cursor-pointer"
            >
              {showBulk ? 'Single add' : 'Paste WhatsApp list'}
            </button>
          </div>

          {showBulk ? (
            <div className="flex flex-col gap-2">
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Paste WhatsApp squad list (one per line or comma-separated)\n1. Rohit\n2. Shubman'}
                className="w-full rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 py-2.5 text-sm outline-none focus:border-[var(--gc-ochre)]"
              />
              <button
                type="button"
                onClick={applyBulkList}
                className="min-h-[42px] rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-sm font-bold cursor-pointer"
              >
                Import Players
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSinglePlayer();
                  }
                }}
                placeholder="Type player name (e.g. Aarav Patel)"
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3.5 text-sm outline-none focus:border-[var(--gc-ochre)]"
              />
              <button
                type="button"
                onClick={addSinglePlayer}
                disabled={players.length >= 15 || !newName.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm disabled:opacity-40 cursor-pointer"
              >
                Add
              </button>
            </div>
          )}

          {players.length > 0 ? (
            <ol className="divide-y divide-[var(--gc-border)] border border-[var(--gc-border)] rounded-xl overflow-hidden">
              {players.map((p, idx) => (
                <li
                  key={`${p}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[var(--gc-bg)]/40"
                >
                  <span className="text-sm font-medium truncate">
                    <span className="text-[var(--gc-text-3)] mr-2 tabular-nums">{idx + 1}.</span>
                    {p}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePlayer(idx)}
                    aria-label={`Remove ${p}`}
                    className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] px-2 py-1 cursor-pointer"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-[var(--gc-text-3)] py-4 text-center border border-dashed border-[var(--gc-border)] rounded-xl">
              No players added yet. Add your squad above or paste your WhatsApp team list.
            </p>
          )}

          {error && <p className="text-xs text-[var(--gc-live-ink)]">{error}</p>}
          {saved && (
            <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] px-4 py-3 text-sm text-[var(--gc-green-ink)] font-semibold">
              Playing XI saved and synced live to the match scorer!
            </div>
          )}

          <button
            type="button"
            onClick={saveSquad}
            disabled={saving || players.length === 0}
            className="min-h-[46px] rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] font-bold text-sm disabled:opacity-40 cursor-pointer"
          >
            {saving ? 'Syncing Squad…' : 'Save & Sync Playing XI'}
          </button>
        </section>

        {/* Match Rules Preset */}
        <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-[16px] font-bold">Match Rules Preset</h2>
            <p className="text-[12.5px] text-[var(--gc-text-3)]">
              Lock in format &amp; ground rules beforehand so the scorer starts ball 1 in seconds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {RULE_PRESETS.map((p) => {
              const on = rules.preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setRules(p.rules);
                    setRulesSaved(false);
                  }}
                  className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    on
                      ? 'border-[var(--gc-brand)] bg-[var(--gc-brand)]/10'
                      : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] hover:border-[var(--gc-border-strong)]'
                  }`}
                >
                  <p className="text-[13.5px] font-bold text-[var(--gc-text)]">{p.label}</p>
                  <p className="text-[11px] text-[var(--gc-text-3)] mt-0.5 leading-snug">{p.sub}</p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--gc-text-3)] font-medium">
              Overs per innings
              <input
                type="number"
                min={1}
                max={50}
                value={rules.totalOvers}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 6)));
                  setRules((prev) => ({ ...prev, preset: 'custom', totalOvers: val }));
                  setRulesSaved(false);
                }}
                className="min-h-[42px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 text-sm font-semibold text-[var(--gc-text)] tabular-nums outline-none focus:border-[var(--gc-ochre)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--gc-text-3)] font-medium">
              Max wickets
              <input
                type="number"
                min={1}
                max={10}
                value={rules.maxWickets}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 7)));
                  setRules((prev) => ({ ...prev, preset: 'custom', maxWickets: val }));
                  setRulesSaved(false);
                }}
                className="min-h-[42px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 text-sm font-semibold text-[var(--gc-text)] tabular-nums outline-none focus:border-[var(--gc-ochre)]"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2.5 text-[13.5px]">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 py-2.5 cursor-pointer select-none">
              <span className="font-medium text-[var(--gc-text)]">Last Man Bats</span>
              <input
                type="checkbox"
                checked={rules.lastManBats}
                onChange={(e) => {
                  setRules((prev) => ({ ...prev, preset: 'custom', lastManBats: e.target.checked }));
                  setRulesSaved(false);
                }}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 py-2.5 cursor-pointer select-none">
              <span className="font-medium text-[var(--gc-text)]">One-Bounce Out</span>
              <input
                type="checkbox"
                checked={rules.oneBounceOut}
                onChange={(e) => {
                  setRules((prev) => ({ ...prev, preset: 'custom', oneBounceOut: e.target.checked }));
                  setRulesSaved(false);
                }}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 py-2.5 cursor-pointer select-none">
              <span className="font-medium text-[var(--gc-text)]">
                Free Hit on No-Ball{rules.matchType === 'Box Cricket' ? ' (always on in Box)' : ''}
              </span>
              <input
                type="checkbox"
                disabled={rules.matchType === 'Box Cricket'}
                checked={rules.matchType === 'Box Cricket' ? true : rules.freeHitEnabled}
                onChange={(e) => {
                  setRules((prev) => ({ ...prev, preset: 'custom', freeHitEnabled: e.target.checked }));
                  setRulesSaved(false);
                }}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
            </label>
          </div>

          {rulesError && <p className="text-xs text-[var(--gc-live-ink)]">{rulesError}</p>}
          {rulesSaved && (
            <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] px-4 py-2.5 text-sm text-[var(--gc-green-ink)] font-semibold">
              Rules preset synced live to the match scorer!
            </div>
          )}

          <button
            type="button"
            onClick={saveRulesPreset}
            disabled={rulesSaving}
            className="min-h-[44px] rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm disabled:opacity-45 cursor-pointer"
          >
            {rulesSaving ? 'Saving Rules…' : 'Save Rules Preset'}
          </button>
        </section>

        {/* Pre-Match Digital Toss */}
        <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-[16px] font-bold">Digital Toss</h2>
            <p className="text-[12.5px] text-[var(--gc-text-3)]">
              Fair server-side coin flip — locked once flipped and sent straight to the scorer.
            </p>
          </div>

          {toss.status === 'done' ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] px-4 py-3.5 flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-anton text-[18px] grid place-items-center shrink-0 uppercase">
                  {toss.result === 'tails' ? 'T' : 'H'}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">
                    Result: {toss.result?.toUpperCase()}
                  </p>
                  <p className="text-[15px] font-bold text-[var(--gc-text)] leading-snug">
                    {toss.winnerTeam} won the toss!
                  </p>
                  {toss.decision && toss.battingFirstTeam && (
                    <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5">
                      Chose to <strong>{toss.decision}</strong> first · {toss.battingFirstTeam} batting
                    </p>
                  )}
                </div>
              </div>

              {!toss.decision ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[12.5px] text-[var(--gc-text-2)] font-medium">
                    Choose what <strong>{toss.winnerTeam}</strong> will do first:
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={tossSaving}
                      onClick={() => chooseTossDecision('bat')}
                      className="min-h-[44px] rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-bold text-sm disabled:opacity-50 cursor-pointer"
                    >
                      Bat First
                    </button>
                    <button
                      type="button"
                      disabled={tossSaving}
                      onClick={() => chooseTossDecision('bowl')}
                      className="min-h-[44px] rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-[var(--gc-text)] font-bold text-sm disabled:opacity-50 cursor-pointer hover:border-[var(--gc-brand)]"
                    >
                      Bowl First
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] px-4 py-2.5 text-sm text-[var(--gc-green-ink)] font-semibold">
                  Toss locked &amp; synced live to scorer!
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                {(['heads', 'tails'] as const).map((side) => {
                  const on = coinCall === side;
                  return (
                    <button
                      key={side}
                      type="button"
                      disabled={flipping}
                      onClick={() => setCoinCall(side)}
                      className={`min-h-[44px] rounded-xl border text-sm font-bold uppercase tracking-[0.06em] cursor-pointer transition-colors ${
                        on
                          ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                          : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      {side}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={flipping}
                onClick={flipDigitalToss}
                className="min-h-[46px] rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] font-bold text-sm disabled:opacity-50 cursor-pointer"
              >
                {flipping ? 'Flipping coin…' : `Flip Coin (Call: ${coinCall.toUpperCase()})`}
              </button>
            </div>
          )}

          {tossError && <p className="text-xs text-[var(--gc-live-ink)]">{tossError}</p>}
        </section>

        <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col gap-3">
          <h3 className="text-[15px] font-bold">Run your own team&apos;s match live for ₹0</h3>
          <p className="text-[13px] text-[var(--gc-text-2)] leading-relaxed">
            Share live YouTube/mobile video, auto ball-by-ball scoreboard, and 9:16 highlights with your WhatsApp group.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/match/${id}/watch?src=captain`}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-glass-field)] text-sm font-semibold grid place-items-center"
            >
              Open Watch Room
            </Link>
            <Link
              href="/admin"
              className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] text-sm font-bold grid place-items-center"
            >
              Host Next Match Free
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function CaptainInvitePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] grid place-items-center bg-[var(--gc-bg)]">
          <PitchLoader text="Loading captain pass…" />
        </div>
      }
    >
      <CaptainInviteContent />
    </Suspense>
  );
}
