-- Add streaming_enabled column to matches table
ALTER TABLE matches ADD COLUMN IF NOT EXISTS streaming_enabled BOOLEAN NOT NULL DEFAULT true;
