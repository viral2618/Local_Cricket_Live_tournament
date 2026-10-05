'use client';

import { useEffect, useState } from 'react';
import { Icon, Wordmark, type IconName } from './Icon';
import { Button } from './Ui';

const SESSION_KEY = 'app_manual_seen';

type Feature = {
  icon: IconName;
  title: string;
  badge: string;
  color: string;
  desc: string;
};

/* The ten things Gullycast does. English only, plain, one idea per line. */
const FEATURES: Feature[] = [
  { icon: 'video',    title: 'Live Streaming',      badge: 'LIVE',      color: '#d2432e', desc: 'Watch a multi-camera live match with the score on screen.' },
  { icon: 'scoreboard', title: 'Ball-by-Ball Score', badge: 'REAL-TIME', color: '#4f8a5b', desc: 'Runs, wickets and overs after every ball, updated live.' },
  { icon: 'radio',    title: 'AI Commentary',       badge: 'VOICE',     color: '#a34a3a', desc: 'A spoken call after every ball, in six voices.' },
  { icon: 'users',    title: 'Live Chat',           badge: 'CHAT',      color: '#5b7c99', desc: 'Talk to other fans while you watch the same match.' },
  { icon: 'sparkle',  title: 'Highlights and Reels', badge: 'VIDEO',    color: '#8a5c9c', desc: 'Sixes, fours and wickets, cut into a reel you can share.' },
  { icon: 'scoreboard',    title: 'Match Report',        badge: 'STATS',     color: '#d9a441', desc: 'Full scorecard, playing eleven and a plain-English summary.' },
  { icon: 'pin',      title: 'Nearby Turfs',        badge: 'MAP',       color: '#c2703c', desc: 'Cricket turfs near you, with price and opening hours.' },
  { icon: 'bats',     title: 'Challenge a Team',    badge: 'SOCIAL',    color: '#8a5c9c', desc: 'Find teams within 25 km and send them a challenge.' },
  { icon: 'bell',     title: 'Live Alerts',         badge: 'ALERTS',    color: '#a85f82', desc: 'Get a notification the moment a match goes live.' },
  { icon: 'shield',   title: 'Organiser Mode',      badge: 'ADMIN',     color: '#c9992f', desc: 'Create matches, run the score console and manage cameras.' },
];

export default function AppManual() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!sessionStorage.getItem(SESSION_KEY)) setShow(true);
  }, []);

  function close() {
    sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
  }

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(12,10,9,0.82)' }}
      onClick={close}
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
            onClick={close}
            aria-label="Close"
            className="w-9 h-9 rounded-[8px] bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors flex-shrink-0"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-4 pb-4 flex flex-col gap-2">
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
          <Button size="lg" block onClick={close}>
            Got it
          </Button>
        </div>
      </div>
    </div>
  );
}
