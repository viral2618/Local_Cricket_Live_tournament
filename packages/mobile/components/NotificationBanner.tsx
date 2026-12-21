/**
 * Deprecated in-app notification overlay.
 * Notifications are now delivered exclusively through the native OS alert system
 * (compact heads-up banner in foreground, rich native notifications in background/closed).
 * Kept as a no-op export so any legacy import remains safe.
 */
export default function NotificationBanner() {
  return null;
}
