'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

interface CommentRow {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
}

export default function ReelEngagementDrawer({
  reelId,
  reelLabel,
  mode,
  onClose,
}: {
  reelId: string;
  reelLabel: string;
  mode: 'comments' | 'report';
  onClose: () => void;
}) {
  const token = useAuthStore((s) => s.token);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [loading, setLoading] = useState(mode === 'comments');
  const [body, setBody] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mode !== 'comments') return;
    let active = true;
    setLoading(true);
    apiFetch(`/api/reels/${encodeURIComponent(reelId)}/comments?limit=25`, { cache: 'no-store' })
      .then((res) => {
        if (!active) return;
        setComments(Array.isArray(res?.comments) ? res.comments : []);
      })
      .catch(() => {
        if (active) setComments([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reelId, mode]);

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!token) {
      setError('Sign in to post a comment.');
      return;
    }
    const text = body.trim();
    if (!text) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/reels/${encodeURIComponent(reelId)}/comments`,
        { method: 'POST', body: JSON.stringify({ body: text }) },
        token
      );
      if (res?.comment) {
        setComments((prev) => [res.comment, ...prev]);
        setBody('');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not post comment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!token) {
      setError('Sign in to report a reel.');
      return;
    }
    const r = reason.trim();
    if (r.length < 3) {
      setError('Please enter a short reason (at least 3 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(
        '/api/reels/report',
        { method: 'POST', body: JSON.stringify({ targetType: 'reel', targetId: reelId, reason: r }) },
        token
      );
      setReason('');
      setNotice('Report submitted for moderation review.');
    } catch (err: any) {
      setError(err?.message || 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[440px] max-h-[75dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--gc-border)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold truncate">
              {mode === 'comments' ? 'Comments' : 'Report reel'}
            </h3>
            <p className="text-[11.5px] text-[var(--gc-text-3)] truncate">{reelLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--gc-raised)] text-[var(--gc-text-2)] cursor-pointer text-sm font-bold"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {error && <p className="text-[12px] text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)] px-3 py-2 rounded-lg">{error}</p>}
          {notice && <p className="text-[12px] text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] px-3 py-2 rounded-lg">{notice}</p>}

          {mode === 'comments' ? (
            loading ? (
              <p className="text-[12.5px] text-[var(--gc-text-3)] text-center py-6">Loading comments…</p>
            ) : comments.length === 0 ? (
              <p className="text-[12.5px] text-[var(--gc-text-3)] text-center py-6">No comments yet. Be the first to react.</p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3 py-2">
                  <p className="text-[12.5px] text-[var(--gc-text)] whitespace-pre-wrap break-words">{c.body}</p>
                  <p className="text-[10.5px] text-[var(--gc-text-3)] mt-1">
                    {new Date(c.created_at).toLocaleString()}
                  </p>
                </div>
              ))
            )
          ) : (
            <form onSubmit={submitReport} className="flex flex-col gap-3">
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={300}
                placeholder="Describe why this reel violates guidelines…"
                className="w-full rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3 py-2 text-[13px] text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] rounded-xl bg-[var(--gc-live)] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Submitting…' : 'Submit report'}
              </button>
            </form>
          )}
        </div>

        {mode === 'comments' && (
          <form onSubmit={submitComment} className="p-3 border-t border-[var(--gc-border)] flex items-center gap-2">
            <input
              type="text"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={500}
              placeholder={token ? 'Write a comment…' : 'Sign in to comment'}
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[12.5px] text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
            />
            <button
              type="submit"
              disabled={submitting || !body.trim()}
              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--gc-ochre)] text-[#111524] text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
            >
              Post
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
