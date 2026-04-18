-- Add team logo columns to matches table
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_logo_home TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_logo_away TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_logo_home_public_id TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_logo_away_public_id TEXT;
