-- WebRTC highlight clips — highlight row pe clip ka public URL store karta hai.
-- Supabase Dashboard → SQL Editor mein ek baar run karo (prod included).
-- Storage bucket 'highlight-clips' pehli upload par API khud bana deta hai
-- (public bucket); manually banana ho to:
--   Storage → New bucket → name: highlight-clips → Public: ON

alter table public.highlights
  add column if not exists clip_url text default '';
