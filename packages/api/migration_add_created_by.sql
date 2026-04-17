-- Add created_by column to matches table
-- Run this in Supabase SQL Editor

ALTER TABLE matches ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id);

-- Backfill existing matches: assign to first admin user found
UPDATE matches
SET created_by = (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1)
WHERE created_by IS NULL;
