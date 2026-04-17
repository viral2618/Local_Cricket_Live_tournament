CREATE TABLE IF NOT EXISTS highlights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  type VARCHAR(2) NOT NULL CHECK (type IN ('4', '6', 'W')),
  label TEXT NOT NULL,
  yt_video_id TEXT DEFAULT '',
  yt_seconds INT DEFAULT 0,
  batter TEXT DEFAULT '',
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE highlights ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'highlights' AND policyname = 'highlights_read') THEN
    CREATE POLICY "highlights_read" ON highlights FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'highlights' AND policyname = 'highlights_insert') THEN
    CREATE POLICY "highlights_insert" ON highlights FOR INSERT WITH CHECK (true);
  END IF;
END $$;
