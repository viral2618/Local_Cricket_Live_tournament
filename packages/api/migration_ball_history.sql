CREATE TABLE IF NOT EXISTS ball_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  inning INT NOT NULL DEFAULT 1,
  over_label INT NOT NULL DEFAULT 1,
  ball TEXT NOT NULL,
  bowler_name TEXT DEFAULT '',
  batter1_name TEXT DEFAULT '',
  batter1_runs INT DEFAULT 0,
  batter2_name TEXT DEFAULT '',
  batter2_runs INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ball_history_match_id_idx ON ball_history(match_id, created_at);
