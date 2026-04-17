-- Drop old FK and re-add with ON DELETE CASCADE
-- Run this on your existing database (Supabase SQL editor)

ALTER TABLE streams
  DROP CONSTRAINT streams_match_id_fkey;

ALTER TABLE streams
  ADD CONSTRAINT streams_match_id_fkey
  FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE;
