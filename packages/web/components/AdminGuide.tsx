'use client';

import { SpotlightTour, type TourStep } from './UserTour';

const ADMIN_TOUR_KEY = 'gc_admin_guide_tour_v1';

const ADMIN_STEPS: TourStep[] = [
  {
    id: 'admin-stats',
    title: 'Live match overview',
    path: 'Admin → Summary',
    category: 'Overview',
    preview: 'admin-stats',
    desc: 'Track total matches, active live games, and connected camera feeds in real time at the top of your desk.',
    icon: 'scoreboard',
    tone: 'slate',
    selectors: ['[data-tour="admin-stats"]'],
    radius: 14,
    pad: 8,
  },
  {
    id: 'admin-matches',
    title: 'Create upcoming matches',
    path: 'Admin → Matches',
    category: 'Scheduling',
    preview: 'admin-matches',
    desc: 'Set team names, logos, venue, and start time. Matches stay Upcoming until you begin live scoring.',
    icon: 'trophy',
    tone: 'ochre',
    selectors: ['[data-tour="admin-tab-matches"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-streams',
    title: 'Connect camera streams',
    path: 'Admin → Streams',
    category: 'Broadcast',
    preview: 'admin-streams',
    desc: 'Paste YouTube Live or HLS links for one or more camera angles and switch each feed ON or OFF instantly.',
    icon: 'video',
    tone: 'slate',
    selectors: ['[data-tour="admin-tab-streams"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-score',
    title: 'Go live & ball-by-ball',
    path: 'Admin → Score',
    category: 'Scoring',
    preview: 'admin-score',
    desc: 'Run the toss, pick Playing XI, and score every ball. First scoring action takes the match LIVE and notifies fans.',
    icon: 'radio',
    tone: 'live',
    selectors: ['[data-tour="admin-tab-score"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-ads',
    title: 'Manage sponsors & ads',
    path: 'Admin → Advertise',
    category: 'Sponsors',
    preview: 'admin-ads',
    desc: 'Upload local sponsor banners, verify payment UTRs, and trigger clean ad breaks during match pauses.',
    icon: 'sparkle',
    tone: 'green',
    selectors: ['[data-tour="admin-tab-advertise"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-setup',
    title: 'Pre-match checklist',
    path: 'Admin → Setup',
    category: 'Checklist',
    preview: 'admin-setup',
    desc: 'Verify your stream link, scoring desk, and readiness checklist before going live to viewers.',
    icon: 'info',
    tone: 'plum',
    selectors: ['[data-tour="admin-tab-setup"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-pages',
    title: 'All organiser tools',
    path: 'Admin → Pages',
    category: 'Workspace',
    preview: 'admin-pages',
    desc: 'Open Tournaments, Scorers, Push Alerts, Turfs, Audits, and Settings — or replay this guide anytime.',
    icon: 'home',
    tone: 'brand',
    selectors: ['[data-tour="admin-pages-menu"]'],
    radius: 14,
    pad: 6,
  },
];

export default function AdminGuide() {
  return (
    <SpotlightTour
      steps={ADMIN_STEPS}
      storageKey={ADMIN_TOUR_KEY}
      openEvent="gc-admin-guide-open"
      dialogLabel="Organiser admin guide"
      headline="Everything you need to run match day"
      subtitle="Quick visual cards covering scheduling, multi-cam streams, live scoring, sponsors, and organiser tools."
      searchPlaceholder="Search admin tools"
      doneLabel="Start"
      skipLabel="Got it"
    />
  );
}
