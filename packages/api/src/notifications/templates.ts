export type NotificationEventType =
  | 'six'
  | 'four'
  | 'wicket'
  | 'match_started'
  | 'match_ended'
  | 'upcoming_reminder'
  | 'special_moment'
  | 'custom';

export interface NotificationTemplate {
  type: NotificationEventType;
  label: string;
  channelId: string;
  priority: 'high' | 'normal';
  color: string;
  cta: string;
  iconPath: string;
  bannerPath: string;
  vibrateMs: number[];
  iosCategory: string;
}

const TEMPLATES: Record<NotificationEventType, NotificationTemplate> = {
  six: {
    type: 'six',
    label: 'Six',
    channelId: 'gc_six',
    priority: 'high',
    color: '#2EA96D',
    cta: 'Watch Six Live',
    iconPath: '/notifications/six-icon.png',
    bannerPath: '/notifications/six-banner.png',
    vibrateMs: [120, 60, 120, 60, 240],
    iosCategory: 'GC_SIX',
  },
  four: {
    type: 'four',
    label: 'Four',
    channelId: 'gc_four',
    priority: 'high',
    color: '#E5B225',
    cta: 'Follow Over',
    iconPath: '/notifications/four-icon.png',
    bannerPath: '/notifications/four-banner.png',
    vibrateMs: [120, 60, 180],
    iosCategory: 'GC_FOUR',
  },
  wicket: {
    type: 'wicket',
    label: 'Wicket',
    channelId: 'gc_wicket',
    priority: 'high',
    color: '#E8452C',
    cta: 'Watch Replay',
    iconPath: '/notifications/wicket-icon.png',
    bannerPath: '/notifications/wicket-banner.png',
    vibrateMs: [260, 90, 260, 90, 260],
    iosCategory: 'GC_WICKET',
  },
  match_started: {
    type: 'match_started',
    label: 'Match Live',
    channelId: 'gc_match_started',
    priority: 'high',
    color: '#2EA96D',
    cta: 'Watch Live',
    iconPath: '/notifications/match_started-icon.png',
    bannerPath: '/notifications/match_started-banner.png',
    vibrateMs: [180, 90, 180],
    iosCategory: 'GC_MATCH_STARTED',
  },
  match_ended: {
    type: 'match_ended',
    label: 'Result',
    channelId: 'gc_match_ended',
    priority: 'normal',
    color: '#E5B225',
    cta: 'View Scorecard',
    iconPath: '/notifications/match_ended-icon.png',
    bannerPath: '/notifications/match_ended-banner.png',
    vibrateMs: [180, 90, 180],
    iosCategory: 'GC_MATCH_ENDED',
  },
  upcoming_reminder: {
    type: 'upcoming_reminder',
    label: 'Starting Soon',
    channelId: 'gc_upcoming_reminder',
    priority: 'high',
    color: '#E5B225',
    cta: 'Open Match',
    iconPath: '/notifications/upcoming_reminder-icon.png',
    bannerPath: '/notifications/upcoming_reminder-banner.png',
    vibrateMs: [100, 80, 100],
    iosCategory: 'GC_UPCOMING_REMINDER',
  },
  special_moment: {
    type: 'special_moment',
    label: 'Special Moment',
    channelId: 'gc_special_moment',
    priority: 'high',
    color: '#8B6CD1',
    cta: 'See Moment',
    iconPath: '/notifications/special_moment-icon.png',
    bannerPath: '/notifications/special_moment-banner.png',
    vibrateMs: [160, 70, 160],
    iosCategory: 'GC_SPECIAL_MOMENT',
  },
  custom: {
    type: 'custom',
    label: 'Gullycast',
    channelId: 'gc_custom',
    priority: 'normal',
    color: '#E5B225',
    cta: 'Open Arena',
    iconPath: '/notifications/custom-icon.png',
    bannerPath: '/notifications/custom-banner.png',
    vibrateMs: [120, 60, 120],
    iosCategory: 'GC_CUSTOM',
  },
};

export function getNotificationTemplate(rawType?: string): NotificationTemplate {
  if (rawType && rawType in TEMPLATES) {
    return TEMPLATES[rawType as NotificationEventType];
  }
  return TEMPLATES.match_started;
}

export function safeMatchUrl(matchId?: string, type?: NotificationEventType): string {
  if (typeof matchId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(matchId.trim())) {
    const cleanId = matchId.trim();
    if (type === 'match_ended') {
      return `/match/${cleanId}/score`;
    }
    return `/match/${cleanId}/watch`;
  }
  return type === 'custom' ? '/' : '/alerts';
}
