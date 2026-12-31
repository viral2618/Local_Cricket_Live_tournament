'use client';

export const MAX_TEAM_PLAYERS = 11;
export const MAX_SQUAD_PLAYERS = 20;

export interface PlayerSheetProps {
  label?: string;
  accent?: 'green' | 'slate' | 'ochre';
  players: string[];
  onChange: (players: string[]) => void;
  captain?: string;
  onCaptainChange?: (name: string) => void;
  maxPlayers?: number;
  disabled?: boolean;
}

/**
 * Row-based customizable player sheet (no comma-separated textarea).
 * Lets organisers add any number of players up to maxPlayers (default 11)
 * and optionally designate the team captain right from the sheet.
 */
export default function PlayerSheet({
  label,
  accent = 'green',
  players,
  onChange,
  captain,
  onCaptainChange,
  maxPlayers = MAX_TEAM_PLAYERS,
  disabled = false,
}: PlayerSheetProps) {
  const rows = players.length > 0 ? players.slice(0, maxPlayers) : [''];
  const filledCount = rows.filter((p) => p.trim().length > 0).length;
  const accentText =
    accent === 'slate'
      ? 'text-[var(--gc-slate-ink)]'
      : accent === 'ochre'
      ? 'text-[var(--gc-ochre-ink)]'
      : 'text-[var(--gc-green-ink)]';
  const focusRing =
    accent === 'slate'
      ? 'focus:border-[var(--gc-slate)]'
      : accent === 'ochre'
      ? 'focus:border-[var(--gc-ochre)]'
      : 'focus:border-[var(--gc-green)]';

  function updateRow(idx: number, val: string) {
    const prevName = rows[idx]?.trim() || '';
    const next = [...rows];
    next[idx] = val;
    onChange(next);
    if (onCaptainChange && captain && prevName && captain.trim() === prevName) {
      onCaptainChange(val.trim());
    }
  }

  function addRow() {
    if (rows.length >= maxPlayers || disabled) return;
    onChange([...rows, '']);
  }

  function removeRow(idx: number) {
    if (disabled) return;
    const removed = rows[idx]?.trim() || '';
    const next = rows.filter((_, i) => i !== idx);
    onChange(next.length > 0 ? next : ['']);
    if (onCaptainChange && captain && removed && captain.trim() === removed) {
      onCaptainChange('');
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <span className={`text-xs font-semibold ${accentText}`}>{label}</span>
        ) : (
          <span />
        )}
        <span className="text-[11px] font-medium tabular-nums text-[var(--gc-text-3)]">
          {filledCount}/{maxPlayers} players
        </span>
      </div>

      <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)]/50 overflow-hidden">
        <div
          className={`grid items-center gap-2 px-3 py-2 border-b border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-text-3)] ${
            onCaptainChange
              ? 'grid-cols-[24px_1fr_auto_36px]'
              : 'grid-cols-[24px_1fr_36px]'
          }`}
        >
          <span className="text-center">#</span>
          <span>Player Name</span>
          {onCaptainChange && <span className="px-1.5 text-center">C</span>}
          <span />
        </div>

        <div className="divide-y divide-[var(--gc-border)]/70">
          {rows.map((value, idx) => {
            const trimmed = value.trim();
            const isCapt = Boolean(onCaptainChange && trimmed && captain?.trim() === trimmed);
            return (
              <div
                key={idx}
                className={`grid items-center gap-2 px-3 py-2 ${
                  onCaptainChange
                    ? 'grid-cols-[24px_1fr_auto_36px]'
                    : 'grid-cols-[24px_1fr_36px]'
                }`}
              >
                <span className="text-[11px] font-semibold tabular-nums text-[var(--gc-text-3)] text-center">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={value}
                  disabled={disabled}
                  onChange={(e) => updateRow(idx, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && idx === rows.length - 1 && rows.length < maxPlayers) {
                      e.preventDefault();
                      addRow();
                    }
                  }}
                  placeholder={`Player ${idx + 1} name`}
                  className={`w-full min-w-0 min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-[13px] text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none ${focusRing} disabled:opacity-50`}
                />
                {onCaptainChange && (
                  <button
                    type="button"
                    disabled={disabled || !trimmed}
                    onClick={() => onCaptainChange(trimmed)}
                    title={trimmed ? `Make ${trimmed} captain` : 'Enter player name first'}
                    className={`min-w-[36px] min-h-[40px] px-2 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-30 ${
                      isCapt
                        ? 'bg-[var(--gc-ochre)] border-[var(--gc-ochre)] text-[var(--gc-bg)]'
                        : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    C
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled || (rows.length === 1 && !value)}
                  onClick={() => removeRow(idx)}
                  aria-label={`Remove player ${idx + 1}`}
                  className="w-9 h-10 rounded-lg flex items-center justify-center text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] transition-colors disabled:opacity-25"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={addRow}
          disabled={disabled || rows.length >= maxPlayers}
          className="min-h-[40px] text-xs font-semibold px-3.5 rounded-lg border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {rows.length >= maxPlayers ? `Max ${maxPlayers} players reached` : '+ Add player row'}
        </button>
        {onCaptainChange && captain?.trim() && (
          <span className="text-[12px] text-[var(--gc-ochre-ink)] font-medium">
            Captain: {captain.trim()}
          </span>
        )}
      </div>
    </div>
  );
}
