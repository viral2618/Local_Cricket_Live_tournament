'use client';

import { useEffect, useState } from 'react';
import { Icon, Wordmark, type IconName } from './Icon';
import { Button } from './Ui';

const SESSION_KEY = 'app_manual_seen_v1';

type Feature = {
  icon: IconName;
  title: string;
  badge: string;
  color: string;
  desc: string;
};

/* The ten things Gullycast does. English only, plain, one idea per line. */
const FEATURES: Feature[] = [
  { icon: 'video',    title: 'Live Streaming',      badge: 'LIVE',      color: '#ff4757', desc: 'Watch a multi-camera live match with the score on screen.' },
  { icon: 'scoreboard', title: 'Ball-by-Ball Score', badge: 'REAL-TIME', color: '#00c878', desc: 'Runs, wickets and overs after every ball, updated live.' },
  { icon: 'radio',    title: 'AI Commentary',       badge: 'VOICE',     color: '#f58a6c', desc: 'A spoken call after every ball, in six voices.' },
  { icon: 'users',    title: 'Live Chat',           badge: 'CHAT',      color: '#7b93c4', desc: 'Talk to other fans while you watch the same match.' },
  { icon: 'sparkle',  title: 'Highlights and Reels', badge: 'VIDEO',    color: '#b69cff', desc: 'Sixes, fours and wickets, cut into a reel you can share.' },
  { icon: 'scoreboard',    title: 'Match Report',        badge: 'STATS',     color: '#ffc53d', desc: 'Full scorecard, playing eleven and a plain-English summary.' },
  { icon: 'pin',      title: 'Nearby Turfs',        badge: 'MAP',       color: '#16a8c9', desc: 'Cricket turfs near you, with price and opening hours.' },
  { icon: 'bats',     title: 'Challenge a Team',    badge: 'SOCIAL',    color: '#b69cff', desc: 'Find teams within 25 km and send them a challenge.' },
  { icon: 'bell',     title: 'Live Alerts',         badge: 'ALERTS',    color: '#d0517d', desc: 'Get a notification the moment a match goes live.' },
  { icon: 'shield',   title: 'Organiser Mode',      badge: 'ADMIN',     color: '#f0ad14', desc: 'Create matches, run the score console and manage cameras.' },
];

export default function AppManual() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // one-time guide — once per device/browser, not per session
    if (!localStorage.getItem(SESSION_KEY)) setShow(true);
  }, []);

  function close() {
    localStorage.setItem(SESSION_KEY, '1');
    setShow(false);
  }

  return (
    <>
      {show && (
        <ManualModal onClose={close} />
      )}
      {!show && <ManualHelpButton onClick={() => setShow(true)} />}
    </>
  );
}

/* floating "?" chip — lets users re-open the guide any time they want */
function ManualHelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title="How Gullycast works"
      aria-label="App guide kholo"
      className="fixed bottom-4 right-4 z-[80] w-9 h-9 rounded-full bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)]
                 border border-[var(--gc-border-strong)] flex items-center justify-center
                 text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] transition-colors shadow-lg"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
        <circle cx="12" cy="12" r="10" />
        <path d="M9.6 9.6a2.6 2.6 0 1 1 3.7 2.35c-.8.34-1.3.9-1.3 1.75v.3" strokeLinecap="round" />
        <circle cx="12" cy="17.2" r="0.4" fill="currentColor" />
      </svg>
    </button>
  );
}

function ManualModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(12,10,9,0.82)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="How Gullycast works"
    >
      <div
        className="relative w-full sm:max-w-lg bg-[var(--gc-surface)] border border-[var(--gc-border-strong)]
                   rounded-t-[16px] sm:rounded-[16px] flex flex-col overflow-hidden"
        style={{ maxHeight: '88vh', boxShadow: '0 16px 48px rgba(0,0,0,.5)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* solid 3px brand rule, not a gradient line */}
        <div className="h-[3px] w-full flex-shrink-0" style={{ background: 'var(--gc-brand)' }} />

        <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-4 flex-shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-8 h-8 rounded-[8px] bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] flex items-center justify-center text-[var(--gc-green-ink)]">
                <Icon name="ball" size={17} />
              </span>
              <Wordmark size="md" />
            </div>
            <p className="text-[13px] text-[var(--gc-text-2)]">How Gullycast works</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-[8px] bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors flex-shrink-0"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Gullycast features"
          className="overflow-y-auto flex-1 px-4 pb-4 flex flex-col gap-2"
        >
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="flex items-center gap-3 px-4 py-3 rounded-[12px] bg-[var(--gc-sunken)]
                         border border-[var(--gc-border)] hover:border-[var(--gc-border-strong)] transition-colors"
            >
              <span
                className="w-10 h-10 rounded-[10px] flex items-center justify-center flex-shrink-0"
                style={{ background: `${f.color}18`, color: f.color, border: `1px solid ${f.color}3d` }}
              >
                <Icon name={f.icon} size={18} />
              </span>

              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-[var(--gc-text)] leading-tight mb-0.5">{f.title}</p>
                <p className="text-[12.5px] text-[var(--gc-text-3)] leading-snug">{f.desc}</p>
              </div>

              <span
                className="gc-badge flex-shrink-0"
                style={{ background: `${f.color}18`, color: f.color, border: `1px solid ${f.color}3d` }}
              >
                {f.badge}
              </span>
            </div>
          ))}
        </div>

        <div className="px-4 pb-5 pt-3 border-t border-[var(--gc-border)] flex-shrink-0">
          <Button size="lg" block onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </div>
  );
}
