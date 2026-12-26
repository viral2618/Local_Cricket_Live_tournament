import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { sendEmail, isEmailConfigured, type SendEmailResult } from '../services/email';
import { webBaseUrl } from '../services/webUrl';
import { logAdminAction } from '../services/auditLog';
import { invalidateScorersMeCache } from './myScorers';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

interface ScorerRow {
  id: string;
  name: string;
  email: string;
  role: 'scorer' | 'camera';
  match_id: string | null;
  is_active: boolean;
}

interface MatchRow {
  id: string;
  title: string;
  venue: string | null;
  match_date: string | null;
  status: string | null;
}

function roleLabel(role: string): string {
  return role === 'camera' ? 'camera operator' : 'scorer';
}

function matchWhen(match: MatchRow): string {
  if (!match.match_date) return 'Date to be announced';
  const d = new Date(match.match_date);
  if (Number.isNaN(d.getTime())) return 'Date to be announced';
  return d.toLocaleString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  });
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function ownsMatch(matchId: string | null | undefined, userId?: string): Promise<boolean> {
  if (!matchId || !userId) return false;
  const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
  return Boolean(data && (data as any).created_by === userId);
}

function assignmentEmailHtml(scorer: ScorerRow, match: MatchRow, webUrl: string): string {
  const role = escapeHtml(roleLabel(scorer.role));
  const duty = scorer.role === 'camera' ? "You're on camera duty." : "You're on scoring duty.";
  const loginUrl = `${webUrl}/login?email=${encodeURIComponent(scorer.email)}`;
  const when = escapeHtml(matchWhen(match));
  const venue = escapeHtml(match.venue || 'Venue to be announced');
  const safeName = escapeHtml(scorer.name);
  const safeTitle = escapeHtml(match.title);
  const safeEmail = escapeHtml(scorer.email);
  const safeLoginUrl = escapeHtml(loginUrl);

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#e9e6dc;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9e6dc;padding:28px 14px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#1a2140;padding:22px 26px;">
                <span style="color:#f1eee4;font-size:22px;font-weight:800;letter-spacing:-0.4px;">gullycast</span>
                <span style="display:inline-block;margin-left:8px;padding:3px 9px;border-radius:999px;background:#f3c53a;color:#1a2140;font-size:11px;font-weight:700;vertical-align:middle;">${role}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 26px 10px;">
                <p style="margin:0 0 6px;color:#1a2140;font-size:20px;font-weight:700;">${duty}</p>
                <p style="margin:0;color:#3f4763;font-size:14.5px;line-height:1.6;">
                  Hi ${safeName}, you have been assigned as the ${role} for this match.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 26px 6px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f4ec;border:1px solid #e2ddd0;border-radius:12px;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 8px;color:#1a2140;font-size:17px;font-weight:700;line-height:1.35;">${safeTitle}</p>
                      <p style="margin:0 0 4px;color:#3f4763;font-size:13px;line-height:1.5;"><strong style="color:#1a2140;">Venue:</strong> ${venue}</p>
                      <p style="margin:0;color:#3f4763;font-size:13px;line-height:1.5;"><strong style="color:#1a2140;">When:</strong> ${when}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 26px 4px;">
                <p style="margin:0 0 16px;color:#3f4763;font-size:14px;line-height:1.6;">
                  Sign in with this email address <strong style="color:#1a2140;">${safeEmail}</strong>.
                  The match will be waiting on your home screen. If you do not have an account yet,
                  sign up with this same email address first.
                </p>
                <a href="${safeLoginUrl}" style="display:inline-block;background:#1a2140;color:#f1eee4;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px;">Open Gullycast</a>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 26px 26px;">
                <p style="margin:0;color:#6b7390;font-size:12px;line-height:1.6;">
                  If you were not expecting this assignment, you can ignore this email.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function assignmentEmailText(scorer: ScorerRow, match: MatchRow, webUrl: string): string {
  const role = roleLabel(scorer.role);
  return [
    `Hi ${scorer.name},`,
    '',
    `You have been assigned as the ${role} for this match.`,
    '',
    `Match: ${match.title}`,
    `Venue: ${match.venue || 'Venue to be announced'}`,
    `When: ${matchWhen(match)}`,
    '',
    `Sign in with this email address: ${scorer.email}`,
    `${webUrl}/login`,
    'If you do not have an account yet, sign up with this same email address first.',
    '',
    'If you were not expecting this assignment, you can ignore this email.',
  ].join('\n');
}

type EmailStatus = { sent: boolean; reason?: string; provider?: string };

async function sendAssignmentEmail(scorer: ScorerRow, webUrl: string): Promise<EmailStatus> {
  if (!scorer.is_active) return { sent: false, reason: 'scorer_inactive' };
  if (!scorer.match_id) return { sent: false, reason: 'no_match_assigned' };
  if (!isEmailConfigured()) return { sent: false, reason: 'email_not_configured' };

  const { data: match } = await supabase
    .from('matches')
    .select('id, title, venue, match_date, status')
    .eq('id', scorer.match_id)
    .single();
  if (!match) return { sent: false, reason: 'match_not_found' };

  const role = roleLabel(scorer.role);
  const result: SendEmailResult = await sendEmail({
    to: scorer.email,
    subject: scorer.role === 'camera'
      ? `You're on camera for ${match.title}`
      : `You're scoring ${match.title}`,
    html: assignmentEmailHtml(scorer, match as MatchRow, webUrl),
    text: assignmentEmailText(scorer, match as MatchRow, webUrl),
  });

  return result.ok
    ? { sent: true, provider: result.provider }
    : { sent: false, reason: result.error || `Could not send email as ${role}` };
}

// GET /api/admin/scorers — scoped to matches owned by this admin
router.get('/', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: myMatches, error: mErr } = await supabase
    .from('matches')
    .select('id, title')
    .eq('created_by', req.user.id);
  if (mErr) return res.status(500).json({ error: mErr.message });
  const titleById: Record<string, string> = {};
  const matchIds: string[] = [];
  for (const m of myMatches || []) {
    titleById[m.id] = m.title;
    matchIds.push(m.id);
  }
  if (matchIds.length === 0) return res.json([]);
  const { data, error } = await supabase
    .from('scorers')
    .select('*')
    .in('match_id', matchIds)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json((data || []).map((s: any) => ({ ...s, match_title: s.match_id ? titleById[s.match_id] || null : null })));
});

// POST /api/admin/scorers
router.post('/', authMiddleware, adminOnly, async (req: any, res) => {
  const { name, email, role, match_id } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: 'name and email required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) return res.status(400).json({ error: 'Valid email required' });
  if (match_id && !(await ownsMatch(String(match_id), req.user.id))) {
    return res.status(403).json({ error: 'Forbidden — match not owned by you' });
  }
  const safeRole = role === 'camera' ? 'camera' : 'scorer';
  const { data, error } = await supabase.from('scorers').insert({
    name: String(name).slice(0, 100),
    email: String(email).trim().toLowerCase().slice(0, 200),
    role: safeRole,
    match_id: match_id || null,
    is_active: true,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });

  invalidateScorersMeCache(data?.email);
  const emailStatus = await sendAssignmentEmail(data as ScorerRow, webBaseUrl(req));
  logAdminAction({
    actor: String(req.user?.email || req.user?.id || 'admin'),
    action: 'scorer.assign',
    target: `scorer:${data.id}`,
    detail: `role=${safeRole}${match_id ? `, match=${match_id}` : ''}`,
  });
  res.status(201).json({ ...data, email_status: emailStatus });
});

// PATCH /api/admin/scorers/:id
router.patch('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: existing } = await supabase.from('scorers').select('id, match_id').eq('id', req.params.id).single();
  if (!existing) return res.status(404).json({ error: 'Scorer not found' });
  if (existing.match_id && !(await ownsMatch(existing.match_id, req.user.id))) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const updates: any = {};
  if (typeof req.body?.is_active === 'boolean') updates.is_active = req.body.is_active;
  if (req.body?.role === 'scorer' || req.body?.role === 'camera') updates.role = req.body.role;
  if (req.body?.match_id !== undefined) {
    if (req.body.match_id && !(await ownsMatch(String(req.body.match_id), req.user.id))) {
      return res.status(403).json({ error: 'Forbidden — match not owned by you' });
    }
    updates.match_id = req.body.match_id || null;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('scorers').update(updates).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });

  invalidateScorersMeCache(data?.email);
  const shouldEmail = !!data.match_id && (updates.match_id !== undefined || updates.role !== undefined);
  const emailStatus = shouldEmail ? await sendAssignmentEmail(data as ScorerRow, webBaseUrl(req)) : null;
  logAdminAction({
    actor: String(req.user?.email || req.user?.id || 'admin'),
    action: 'scorer.update',
    target: `scorer:${req.params.id}`,
    detail: Object.keys(updates).join(', '),
  });
  res.json({ ...data, email_status: emailStatus });
});

// POST /api/admin/scorers/:id/resend — send the assignment email again
router.post('/:id/resend', authMiddleware, adminOnly, async (req: any, res) => {
  const { data, error } = await supabase.from('scorers').select('*').eq('id', req.params.id).single();
  if (error || !data) return res.status(404).json({ error: 'Scorer not found' });
  if (data.match_id && !(await ownsMatch(data.match_id, req.user.id))) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const emailStatus = await sendAssignmentEmail(data as ScorerRow, webBaseUrl(req));
  if (!emailStatus.sent && emailStatus.reason !== 'email_not_configured') {
    return res.status(400).json({ error: emailStatus.reason || 'Could not send email', email_status: emailStatus });
  }
  res.json({ success: true, email_status: emailStatus });
});

// DELETE /api/admin/scorers/:id
router.delete('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: existing } = await supabase.from('scorers').select('id, match_id, email').eq('id', req.params.id).single();
  if (!existing) return res.status(404).json({ error: 'Scorer not found' });
  if (existing.match_id && !(await ownsMatch(existing.match_id, req.user.id))) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const { error } = await supabase.from('scorers').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateScorersMeCache(existing.email);
  logAdminAction({
    actor: String(req.user?.email || req.user?.id || 'admin'),
    action: 'scorer.delete',
    target: `scorer:${req.params.id}`,
  });
  res.json({ success: true });
});

export default router;
