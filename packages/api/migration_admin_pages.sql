-- Migration: admin pages (Teams, Scorers, Tournaments, Notifications,
-- Moderation, Reports, Settings & Audit Log)
-- Run the whole file in the Supabase SQL editor.

-- Teams page: captain / squad / created_at
ALTER TABLE teams ADD COLUMN IF NOT EXISTS captain TEXT DEFAULT '';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS squad JSONB DEFAULT '[]'::jsonb;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- Moderation: ban flag
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT false;

-- Highlights library: pin flag
ALTER TABLE highlights ADD COLUMN IF NOT EXISTS pinned BOOLEAN DEFAULT false;

-- Tournaments
CREATE TABLE IF NOT EXISTS tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sponsor TEXT,
  status TEXT DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'live', 'completed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Push notification history (admin broadcasts)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT DEFAULT 'custom',
  audience TEXT DEFAULT 'all',
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  sent_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Scorers / camera operators (one-match access)
CREATE TABLE IF NOT EXISTS scorers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT DEFAULT 'scorer' CHECK (role IN ('scorer', 'camera')),
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Moderation reports
CREATE TABLE IF NOT EXISTS moderation_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT DEFAULT 'chat' CHECK (type IN ('comment', 'chat', 'user')),
  content TEXT DEFAULT '',
  reported_by TEXT DEFAULT '',
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audit log
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor TEXT DEFAULT '',
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- App settings (single row)
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY DEFAULT 'app',
  brand TEXT DEFAULT 'Gullycast',
  default_format TEXT DEFAULT 'T20',
  splash_theme TEXT DEFAULT 'dusk',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE settings ADD COLUMN IF NOT EXISTS splash_theme TEXT DEFAULT 'dusk';
INSERT INTO settings (id) VALUES ('app') ON CONFLICT (id) DO NOTHING;
