CREATE TABLE IF NOT EXISTS match_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  match_title TEXT NOT NULL DEFAULT '',
  score JSONB NOT NULL DEFAULT '{}',
  highlights JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE match_summaries ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'match_summaries' AND policyname = 'match_summaries_read') THEN
    CREATE POLICY "match_summaries_read" ON match_summaries FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'match_summaries' AND policyname = 'match_summaries_insert') THEN
    CREATE POLICY "match_summaries_insert" ON match_summaries FOR INSERT WITH CHECK (true);
  END IF;
END $$;
