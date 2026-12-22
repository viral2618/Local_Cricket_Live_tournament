/**
 * Central accessor for JWT signing/verification secret.
 * Never falls back to a hardcoded string — fails closed if JWT_SECRET is missing.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not configured');
  }
  return secret;
}
