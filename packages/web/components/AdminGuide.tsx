'use client';

import { SpotlightTour, type TourStep } from './UserTour';

const ADMIN_TOUR_KEY = 'gc_admin_guide_tour_v1';

const ADMIN_STEPS: TourStep[] = [
  {
    id: 'admin-welcome',
    title: 'Organiser Desk — 1 min tour',
    path: 'Admin → Getting started',
    desc: 'Match banane se lekar live stream, ball-by-ball scoring, highlights aur sponsor ads tak — yeh interactive guide dikhayega admin panel me kaha se kaise kya hoga.',
    tip: 'Next ya arrow keys se step-by-step chalo. Pages → Admin guide se kabhi bhi dubara khol sakte ho.',
    icon: 'shield',
    tone: 'ochre',
  },
  {
    id: 'admin-stats',
    title: 'Live overview ek nazar me',
    path: 'Admin → Top Summary',
    desc: 'Yahan total matches, abhi kitne LIVE chal rahe hain, aur kitne active camera streams connected hain woh real time dikhta hai.',
    icon: 'scoreboard',
    tone: 'slate',
    selectors: ['[data-tour="admin-stats"]'],
    radius: 14,
    pad: 8,
  },
  {
    id: 'admin-matches',
    title: 'Matches — naya match banao',
    path: 'Admin → Matches Tab',
    desc: 'Team names, logo, venue aur date set karo. Pehle match "Upcoming" rehta hai taaki viewers ko sirf ready hone par hi live dikhe.',
    tip: 'Match card se hi seedhe Streams, Score ya Ads pe jump kar sakte ho.',
    icon: 'trophy',
    tone: 'ochre',
    selectors: ['[data-tour="admin-tab-matches"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-streams',
    title: 'Streams — camera jodo',
    path: 'Admin → Streams Tab',
    desc: 'Match select karo → camera naam do → YouTube Live ya HLS link paste karo. Yehi stream watch page pe viewers ko chalti hai.',
    tip: 'Ek match me multiple cameras add kar sakte ho aur ek tap se ON/OFF kar sakte ho.',
    icon: 'video',
    tone: 'slate',
    selectors: ['[data-tour="admin-tab-streams"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-score',
    title: 'Score — go live & ball-by-ball',
    path: 'Admin → Score Tab',
    desc: 'Match pick karo → toss wizard → Playing XI → openers → ball buttons se score. Pehli scoring activity match ko LIVE kar deti hai aur sab fans ko push alert chala jaata hai.',
    tip: 'AI Commentary aur YT highlight auto-capture ("Mark stream start") bhi yahin se control hote hain.',
    icon: 'radio',
    tone: 'live',
    selectors: ['[data-tour="admin-tab-score"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-ads',
    title: 'Advertise — sponsors & ad breaks',
    path: 'Admin → Advertise Tab',
    desc: 'Local sponsors ke banner upload karo, payment UTR verify karo, aur live match ke dauran ek tap me ad break on/off karo.',
    icon: 'sparkle',
    tone: 'green',
    selectors: ['[data-tour="admin-tab-advertise"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-setup',
    title: 'Setup — go-live checklist',
    path: 'Admin → Setup Tab',
    desc: 'Streaming shuru karne se pehle URL test karo aur complete go-live checklist yahan dekho.',
    icon: 'info',
    tone: 'plum',
    selectors: ['[data-tour="admin-tab-setup"]'],
    radius: 12,
    pad: 6,
  },
  {
    id: 'admin-pages',
    title: 'Saare tools & Guide replay',
    path: 'Admin → Pages Menu',
    desc: 'Tournaments, Scorers, Notifications, Turfs, Audits aur Settings sab yahan se khulte hain. Is guide ko wapas chalane ke liye Pages → Admin guide dabao.',
    tip: 'Match khatam hone par "End Match" dabate hi scorecard snapshot aur highlight reel ready ho jaati hai.',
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
      dialogLabel="Organiser admin tour"
      startLabel="Start tour"
      doneLabel="Chalo shuru karein"
      skipLabel="Skip"
    />
  );
}
