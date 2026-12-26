import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMP_MAX_AGE_MS,
  extractCloudinaryPublicIdFromUrl,
  getAllTempFolders,
  getTempAssetEffectiveTimeMs,
  isPermanentImagePublicId,
  isTempAssetExpired,
  isTempImagePublicId,
} from '../../packages/api/src/services/cloudinaryImageTemp';

describe('Cloudinary temp image lifecycle helpers', () => {
  it('covers all image temp folders', () => {
    expect(getAllTempFolders()).toEqual([
      'cricket-live/advertisements/temp',
      'cricket-live/team-logos/temp',
      'cricket-live/players/temp',
      'cricket-live/profiles/temp',
      'cricket-live/settings/temp',
    ]);
  });

  it('strictly validates temp public IDs and blocks path traversal / arbitrary prefixes', () => {
    expect(isTempImagePublicId('cricket-live/team-logos/temp/123-abc_def', 'team-logos')).toBe(true);
    expect(isTempImagePublicId('cricket-live/advertisements/temp/ad_01', 'advertisements')).toBe(true);
    expect(isTempImagePublicId('cricket-live/advertisements/temp/ad_01', 'team-logos')).toBe(false);
    expect(isTempImagePublicId('cricket-live/team-logos/permanent_logo', 'team-logos')).toBe(false);
    expect(isTempImagePublicId('cricket-live/team-logos/temp/../permanent', 'team-logos')).toBe(false);
    expect(isTempImagePublicId('other-app/team-logos/temp/abc')).toBe(false);
  });

  it('strictly validates permanent public IDs and excludes temp folder', () => {
    expect(isPermanentImagePublicId('cricket-live/team-logos/logo-123', 'team-logos')).toBe(true);
    expect(isPermanentImagePublicId('cricket-live/team-logos/temp/logo-123', 'team-logos')).toBe(false);
    expect(isPermanentImagePublicId('cricket-live/team-logos/temp', 'team-logos')).toBe(false);
    expect(isPermanentImagePublicId('cricket-live/players/player-rohit', 'team-logos')).toBe(false);
  });

  it('extracts Cloudinary public_id safely from HTTPS res.cloudinary.com URLs only', () => {
    expect(
      extractCloudinaryPublicIdFromUrl(
        'https://res.cloudinary.com/demo/image/upload/v1700000000/cricket-live/team-logos/royal-xi.webp',
        'team-logos',
      ),
    ).toBe('cricket-live/team-logos/royal-xi');

    expect(
      extractCloudinaryPublicIdFromUrl(
        'https://res.cloudinary.com/demo/image/upload/v1700000000/cricket-live/team-logos/temp/abc-123.webp',
        'team-logos',
      ),
    ).toBe('cricket-live/team-logos/temp/abc-123');

    expect(
      extractCloudinaryPublicIdFromUrl('https://evil.example.com/cricket-live/team-logos/royal-xi.webp', 'team-logos'),
    ).toBeNull();
    expect(
      extractCloudinaryPublicIdFromUrl('http://res.cloudinary.com/demo/image/upload/cricket-live/team-logos/a.webp', 'team-logos'),
    ).toBeNull();
  });

  it('enforces exact 24h expiry using trash timestamp when moved to temp, or created_at when staged', () => {
    const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0);
    const twentyThreeHoursAgo = nowMs - 23 * 60 * 60 * 1000;
    const twentyFiveHoursAgo = nowMs - 25 * 60 * 60 * 1000;

    // Newly staged temp image (23h old) must NOT be deleted yet
    expect(
      isTempAssetExpired(
        'cricket-live/advertisements/temp/fresh-1',
        new Date(twentyThreeHoursAgo).toISOString(),
        nowMs,
        DEFAULT_TEMP_MAX_AGE_MS,
      ),
    ).toBe(false);

    // Staged temp image (25h old) MUST be deleted
    expect(
      isTempAssetExpired(
        'cricket-live/advertisements/temp/stale-1',
        new Date(twentyFiveHoursAgo).toISOString(),
        nowMs,
        DEFAULT_TEMP_MAX_AGE_MS,
      ),
    ).toBe(true);

    // Old permanent image moved to temp 23h ago (even though created_at is 30 days ago) gets full 24h grace window
    const trashFreshId = `cricket-live/team-logos/temp/trash-${twentyThreeHoursAgo}-abcd1234`;
    expect(getTempAssetEffectiveTimeMs(trashFreshId, new Date(nowMs - 30 * 86400_000).toISOString())).toBe(
      twentyThreeHoursAgo,
    );
    expect(isTempAssetExpired(trashFreshId, new Date(nowMs - 30 * 86400_000).toISOString(), nowMs)).toBe(false);

    // Old permanent image moved to temp 25h ago is now expired and safe to delete
    const trashExpiredId = `cricket-live/team-logos/temp/trash-${twentyFiveHoursAgo}-abcd1234`;
    expect(isTempAssetExpired(trashExpiredId, new Date(nowMs - 30 * 86400_000).toISOString(), nowMs)).toBe(true);
  });
});
