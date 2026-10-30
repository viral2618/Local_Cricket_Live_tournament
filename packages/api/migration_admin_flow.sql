-- Migration: admin flow (ADMIN-FLOW-PLAN P2 + P4)
-- 1. matches.live_score  — score durability: persisted on every score:update,
--    re-seeded at API boot so a restart mid-innings keeps the scoreboard.
-- 2. streams.health_state / health_fails — the stream health checker writes
--    these every 60s; admin badges read health_state (ok | down | offline).
-- Run the whole file in the Supabase SQL editor.

ALTER TABLE matches
ADD COLUMN IF NOT EXISTS live_score JSONB;
COMMENT ON COLUMN matches.live_score IS 'Full live MatchScore snapshot — persisted by score:update, seeded at API boot';

ALTER TABLE streams
ADD COLUMN IF NOT EXISTS health_state TEXT DEFAULT 'ok';
ALTER TABLE streams
ADD COLUMN IF NOT EXISTS health_fails INTEGER DEFAULT 0;
COMMENT ON COLUMN streams.health_state IS 'Last probe result: ok (alive), down (1-2 failures), offline (3+ failures, is_active flipped off)';
COMMENT ON COLUMN streams.health_fails IS 'Consecutive failed probes — resets to 0 on first success';
