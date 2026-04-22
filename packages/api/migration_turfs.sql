CREATE TABLE IF NOT EXISTS turfs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  address TEXT NOT NULL,
  city VARCHAR(100),
  phone VARCHAR(20),
  price_per_hour INTEGER,
  opening_time VARCHAR(10),
  closing_time VARCHAR(10),
  amenities TEXT[],
  lat DECIMAL(10, 8) NOT NULL,
  lng DECIMAL(11, 8) NOT NULL,
  image_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE POLICY "turfs_read" ON turfs FOR SELECT USING (true);
ALTER TABLE turfs ENABLE ROW LEVEL SECURITY;
