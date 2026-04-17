-- Teams
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100),
  short_name VARCHAR(10),
  logo_url TEXT
);

-- Players
CREATE TABLE players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id),
  name VARCHAR(100),
  role VARCHAR(50),
  jersey_number INT
);

-- Matches
CREATE TABLE matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200),
  team_home UUID REFERENCES teams(id),
  team_away UUID REFERENCES teams(id),
  match_date TIMESTAMP,
  venue VARCHAR(200),
  status VARCHAR(20) DEFAULT 'scheduled',
  toss_winner UUID REFERENCES teams(id),
  toss_decision VARCHAR(10),
  streaming_enabled BOOLEAN DEFAULT true,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Innings
CREATE TABLE innings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id),
  batting_team UUID REFERENCES teams(id),
  innings_number INT,
  total_runs INT DEFAULT 0,
  total_wickets INT DEFAULT 0,
  total_overs DECIMAL(4,1) DEFAULT 0,
  extras INT DEFAULT 0
);

-- Ball by Ball
CREATE TABLE deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id UUID REFERENCES innings(id),
  over_number INT,
  ball_number INT,
  batsman_id UUID REFERENCES players(id),
  bowler_id UUID REFERENCES players(id),
  runs_scored INT DEFAULT 0,
  is_wicket BOOLEAN DEFAULT false,
  wicket_type VARCHAR(50),
  is_wide BOOLEAN DEFAULT false,
  is_noball BOOLEAN DEFAULT false,
  is_boundary BOOLEAN DEFAULT false,
  is_six BOOLEAN DEFAULT false,
  commentary TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Camera Streams
CREATE TABLE streams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  camera_name VARCHAR(50),
  rtmp_key VARCHAR(100),
  hls_url TEXT,
  is_active BOOLEAN DEFAULT false,
  stream_key VARCHAR(100)
);

-- Users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(200) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role VARCHAR(20) DEFAULT 'viewer',
  email_verified BOOLEAN DEFAULT false,
  verification_token TEXT,
  verification_expires TIMESTAMP,
  oauth_provider VARCHAR(50),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Chat Messages
CREATE TABLE chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id),
  user_id UUID REFERENCES users(id),
  username VARCHAR(50),
  message TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Viewers can read matches
CREATE POLICY "matches_read" ON matches FOR SELECT USING (true);
-- Only admins can write (enforced at API layer via JWT)
CREATE POLICY "deliveries_read" ON deliveries FOR SELECT USING (true);
