'use client';

import { useState, useEffect } from 'react';

export function parseSquadText(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n;]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

interface SquadEditorProps {
  label: string;
  accent?: 'green' | 'slate' | 'ochre';
  players: string[];
  onChange: (players: string[]) => void;
  placeholder?: string;
  hint?: string;
}

/**
 * Comma- & paste-friendly Playing XI squad editor.
 * Keeps a raw draft string while typing so commas and spaces are NEVER erased
 * mid-keystroke. Supports typing comma-separated lists, pressing Enter, or
 * pasting a whole roster at once.
 */
export default function SquadEditor({
  label,
  accent = 'green',
  players,
  onChange,
  placeholder = 'Type or paste names separated by commas (e.g. Rohit, Virat, Surya)',
  hint,
}: SquadEditorProps) {
  const [draft, setDraft] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState(() => players.join(', '));

  useEffect(() => {
    if (!bulkMode) {
      setBulkText(players.join(', '));
    }
  }, [players, bulkMode]);

  const labelColor =
    accent === 'green'
      ? 'text-[var(--gc-green-ink)]'
      : accent === 'slate'
        ? 'text-[var(--gc-slate-ink)]'
        : 'text-[var(--gc-ochre-ink)]';

  const commitDraft = () => {
    const parsed = parseSquadText(draft);
    if (!parsed.length) return;
    const merged = parseSquadText([...players, ...parsed].join(', '));
    onChange(merged);
    setDraft('');
  };

  const removePlayer = (name: string) => {
    onChange(players.filter((p) => p !== name));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label className={`text-xs font-semibold ${labelColor}`}>
          {label} <span className="text-[var(--gc-text-3)] font-normal tabular-nums">({players.length})</span>
        </label>
        <button
          type="button"
          onClick={() => {
            if (bulkMode) {
              onChange(parseSquadText(bulkText));
              setBulkMode(false);
            } else {
              setBulkText(players.join(', '));
              setBulkMode(true);
            }
          }}
          className="text-[11px] font-medium text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] transition-colors whitespace-nowrap"
        >
          {bulkMode ? 'Apply list' : 'Paste comma list'}
        </button>
      </div>

      {bulkMode ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            value={bulkText}
            onChange={(e) => {
              const raw = e.target.value;
              setBulkText(raw);
              onChange(parseSquadText(raw));
            }}
            rows={3}
            placeholder={placeholder}
            className="w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-xs text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)] resize-y"
          />
          <p className="text-[11px] text-[var(--gc-text-3)]">
            Separate names with commas or new lines — commas stay intact while typing.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                }
              }}
              onBlur={() => {
                if (draft.trim()) commitDraft();
              }}
              placeholder={placeholder}
              className="flex-1 min-w-0 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]"
            />
            <button
              type="button"
              onClick={commitDraft}
              disabled={!draft.trim()}
              className="px-3.5 py-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:bg-[var(--gc-glass-lens)] disabled:opacity-40 text-xs font-semibold text-[var(--gc-text)] whitespace-nowrap transition-colors"
            >
              + Add
            </button>
          </div>

          {players.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {players.map((p, idx) => (
                <span
                  key={`${p}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-xs text-[var(--gc-text)]"
                >
                  <span className="text-[10px] text-[var(--gc-text-3)] tabular-nums">{idx + 1}.</span>
                  <span>{p}</span>
                  <button
                    type="button"
                    onClick={() => removePlayer(p)}
                    aria-label={`Remove ${p}`}
                    className="text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] ml-0.5 leading-none"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--gc-text-3)]">
              {hint || 'Type one name or paste "Rohit, Virat, Surya" and press Enter / Add.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
