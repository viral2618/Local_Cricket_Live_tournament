import { supabase, isSupabaseConfigured } from './supabase';

export interface AuditEntryInput {
  actor: string;
  action: string;
  target: string;
  detail?: string;
}

/**
 * Fire-and-forget admin audit log writer.
 * Never throws and never delays API responses.
 */
export function logAdminAction(entry: AuditEntryInput): void {
  if (!isSupabaseConfigured) return;
  const payload = {
    actor: String(entry.actor || 'admin').trim().slice(0, 160),
    action: String(entry.action || 'update').trim().slice(0, 80),
    target: String(entry.target || 'system').trim().slice(0, 160),
    detail: entry.detail ? String(entry.detail).replace(/[\r\n]+/g, ' ').trim().slice(0, 400) : null,
  };
  void Promise.resolve(
    supabase.from('audit_logs').insert(payload)
  )
    .then(({ error }) => {
      if (error && !/does not exist|schema cache|Could not find/i.test(error.message || '')) {
        console.warn('[auditLog] insert warning:', error.message);
      }
    })
    .catch(() => {
      // Never impact primary request lifecycle
    });
}
