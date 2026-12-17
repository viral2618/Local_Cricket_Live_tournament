export function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'gullycast-local-preview-jwt-secret-dev-only';
}
