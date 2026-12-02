-- Sponsor ad payments / campaign fields
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS sponsor_name TEXT DEFAULT '';
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS match_id UUID REFERENCES matches(id) ON DELETE SET NULL;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS amount_inr INTEGER DEFAULT 199;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS gullycast_share_inr INTEGER DEFAULT 0;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS sponsor_share_inr INTEGER DEFAULT 0;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','pending','paid','rejected'));
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS payment_utr TEXT DEFAULT '';
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS payment_note TEXT DEFAULT '';
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS verified_by UUID;

-- App settings for ad payments
ALTER TABLE settings ADD COLUMN IF NOT EXISTS upi_id TEXT DEFAULT '';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS upi_qr_url TEXT DEFAULT '';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS upi_payee_name TEXT DEFAULT 'Gullycast';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS ad_price_inr INTEGER DEFAULT 199;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS gullycast_cut_percent INTEGER DEFAULT 50;
