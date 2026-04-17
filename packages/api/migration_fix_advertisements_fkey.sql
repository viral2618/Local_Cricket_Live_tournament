-- Fix: Drop wrong FK (auth.users) and add correct one (public.users)
ALTER TABLE advertisements
  DROP CONSTRAINT IF EXISTS advertisements_created_by_fkey;

ALTER TABLE advertisements
  ADD CONSTRAINT advertisements_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE CASCADE;
