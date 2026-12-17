-- Gullycast Match-Day Overhaul Migration (Idempotent)
-- Safe to run multiple times on PostgreSQL / Supabase.

-- 1. Matches: tournament linkage + configurable box/turf cricket rules
ALTER TABLE matches ADD COLUMN IF NOT EXISTS tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS total_overs INTEGER DEFAULT 20;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS match_type TEXT DEFAULT 'T20';
ALTER TABLE matches ADD COLUMN IF NOT EXISTS max_wickets INTEGER;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS last_man_bats BOOLEAN DEFAULT FALSE;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS home_squad JSONB DEFAULT '[]'::jsonb;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS away_squad JSONB DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_matches_tournament_id ON matches(tournament_id);

-- 2. Notifications: accurate dispatch timestamps & recipient counts
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS sent_count INTEGER DEFAULT 0;
UPDATE notifications SET sent_at = COALESCE(sent_at, created_at, NOW()) WHERE sent_at IS NULL;

-- 3. Advertisements: impression & tap counters for sponsor ROI reports
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS impressions INTEGER DEFAULT 0;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS taps INTEGER DEFAULT 0;

-- 4. Turfs: allow optional coordinates so organizers aren't blocked without GPS
DO $$
BEGIN
  ALTER TABLE turfs ALTER COLUMN lat DROP NOT NULL;
  ALTER TABLE turfs ALTER COLUMN lng DROP NOT NULL;
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- 5. Highlights: ensure pinned column exists for Home page pinned highlights rail
ALTER TABLE highlights ADD COLUMN IF NOT EXISTS pinned BOOLEAN DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_highlights_pinned ON highlights(pinned) WHERE pinned = TRUE;
