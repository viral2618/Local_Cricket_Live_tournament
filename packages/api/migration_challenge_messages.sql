-- Challenge Messages (global challenge chat)
CREATE TABLE IF NOT EXISTS challenge_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(50) NOT NULL,
  team_name VARCHAR(100) NOT NULL,
  location VARCHAR(150) NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  message TEXT NOT NULL,
  type VARCHAR(10) NOT NULL DEFAULT 'chat',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_challenge_messages_created_at ON challenge_messages(created_at DESC);

-- If table already exists, add columns:
ALTER TABLE challenge_messages ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE challenge_messages ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
