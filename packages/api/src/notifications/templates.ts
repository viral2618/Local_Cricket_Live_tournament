export type NotificationEventType =
  | 'match_started'
  | 'match_ended'
  | 'wicket'
  | 'six'
  | 'four'
  | 'upcoming_reminder'
  | 'special_moment'
  | 'custom';

export interface NotificationTemplateMeta {
  type: NotificationEventType;
  label: string;
  channelId: string;
  channelName: string;
  color: string;
  iosCategory: string;
  cta: string;
  iconPath: string;
  bannerPath: string;
  vibrateMs: number[];
  priority: 'high' | 'default';
}

export const NOTIFICATION_TEMPLATES: Record<NotificationEventType, NotificationTemplateMeta> = {
  wicket: {
    type: 'wicket',
    label: 'Wicket',
    channelId: 'cricket-wicket',
    channelName: 'Wickets',
    color: '#E8452C',
    iosCategory: 'GC_WICKET',
    cta: 'Watch Replay',
    iconPath: '/notifications/wicket-icon.png',
    bannerPath: '/notifications/wicket-banner.png',
    vibrateMs: [0, 260, 90, 260, 90, 260],
    priority: 'high',
  },
  six: {
    type: 'six',
    label: 'Maximum Six',
    channelId: 'cricket-six',
    channelName: 'Sixes',
    color: '#2EA96D',
    iosCategory: 'GC_SIX',
    cta: 'Watch Six Live',
    iconPath: '/notifications/six-icon.png',
    bannerPath: '/notifications/six-banner.png',
    vibrateMs: [0, 120, 60, 120, 60, 240],
    priority: 'high',
  },
  four: {
    type: 'four',
    label: 'Boundary Four',
    channelId: 'cricket-four',
    channelName: 'Fours',
    color: '#E5B225',
    iosCategory: 'GC_FOUR',
    cta: 'Follow Over',
    iconPath: '/notifications/four-icon.png',
    bannerPath: '/notifications/four-banner.png',
    vibrateMs: [0, 120, 60, 180],
    priority: 'high',
  },
  match_started: {
    type: 'match_started',
    label: 'Match Live',
    channelId: 'cricket-match',
    channelName: 'Match Updates',
    color: '#2EA96D',
    iosCategory: 'GC_MATCH',
    cta: 'Watch Live',
    iconPath: '/notifications/match_started-icon.png',
    bannerPath: '/notifications/match_started-banner.png',
    vibrateMs: [0, 180, 90, 180],
    priority: 'high',
  },
  match_ended: {
    type: 'match_ended',
    label: 'Final Result',
    channelId: 'cricket-match',
    channelName: 'Match Updates',
    color: '#E5B225',
    iosCategory: 'GC_MATCH',
    cta: 'View Scorecard',
    iconPath: '/notifications/match_ended-icon.png',
    bannerPath: '/notifications/match_ended-banner.png',
    vibrateMs: [0, 180, 90, 180],
    priority: 'high',
  },
  upcoming_reminder: {
    type: 'upcoming_reminder',
    label: 'Starting Soon',
    channelId: 'cricket-match',
    channelName: 'Match Updates',
    color: '#E5B225',
    iosCategory: 'GC_MATCH',
    cta: 'Open Match',
    iconPath: '/notifications/upcoming_reminder-icon.png',
    bannerPath: '/notifications/upcoming_reminder-banner.png',
    vibrateMs: [0, 100, 80, 100],
    priority: 'default',
  },
  special_moment: {
    type: 'special_moment',
    label: 'Special Moment',
    channelId: 'cricket-moment',
    channelName: 'Special Moments',
    color: '#8B6CD1',
    iosCategory: 'GC_MOMENT',
    cta: 'See Moment',
    iconPath: '/notifications/special_moment-icon.png',
    bannerPath: '/notifications/special_moment-banner.png',
    vibrateMs: [0, 160, 70, 160],
    priority: 'high',
  },
  custom: {
    type: 'custom',
    label: 'Broadcast Alert',
    channelId: 'cricket-custom',
    channelName: 'Announcements',
    color: '#E5B225',
    iosCategory: 'GC_CUSTOM',
    cta: 'Open Arena',
    iconPath: '/notifications/custom-icon.png',
    bannerPath: '/notifications/custom-banner.png',
    vibrateMs: [0, 120, 60, 120],
    priority: 'default',
  },
};

export function getNotificationTemplate(rawType?: string): NotificationTemplateMeta {
  if (rawType && rawType in NOTIFICATION_TEMPLATES) {
    return NOTIFICATION_TEMPLATES[rawType as NotificationEventType];
  }
  return NOTIFICATION_TEMPLATES.match_started;
}

export function safeMatchUrl(matchId?: string, type?: NotificationEventType): string {
  if (!matchId || !/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) return '/alerts';
  return type === 'match_ended' ? `/match/${matchId}/score` : `/match/${matchId}/watch`;
}
