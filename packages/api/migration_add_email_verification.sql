-- Migration: Add email verification and OAuth support
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_provider VARCHAR(50);
ALTER TABLE users ALTER COLUMN password_hash SET DEFAULT '';

-- Index for fast token lookup
CREATE INDEX IF NOT EXISTS idx_users_verification_token ON users(verification_token);

-- Mark existing users as verified (they were created before verification was required)
UPDATE users SET email_verified = true WHERE email_verified IS NULL OR email_verified = false;
