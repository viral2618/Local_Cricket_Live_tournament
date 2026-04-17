-- Add reel_clips to matches table to store compiled highlight clip IDs
ALTER TABLE matches ADD COLUMN IF NOT EXISTS reel_clips JSONB DEFAULT '[]'::jsonb;
