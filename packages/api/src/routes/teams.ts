import { Router } from 'express';
import multer from 'multer';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { invalidateGrowthCache } from './growth';
import { invalidateMatchesCache } from './matches';
import { invalidateEventCache } from './events';
import {
  discardTempImage,
  extractCloudinaryPublicIdFromUrl,
  isTempImagePublicId,
  moveImageToTemp,
  promoteTempImage,
  stageImageToTemp,
} from '../services/cloudinaryImageTemp';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

function normKey(raw: unknown): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceExactPhrase(text: string, oldName: string, newName: string): { next: string; changed: boolean } {
  const cleanOld = oldName.trim();
  if (!text || !cleanOld) return { next: text, changed: false };
  const pattern = new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(cleanOld)}(?=$|[^A-Za-z0-9])`, 'gi');
  let changed = false;
  const next = text.replace(pattern, (_m, prefix) => {
    changed = true;
    return `${prefix}${newName}`;
  });
  return { next, changed };
}

function splitMatchTitle(title: string): { home: string; sep: string; away: string; suffix: string } | null {
  const m = String(title || '').match(/^(.+?)(\s+vs\.?\s+)(.+?)((?:\s*[-–|,].*)?)$/i);
  if (!m) return null;
  return { home: m[1], sep: m[2], away: m[3], suffix: m[4] || '' };
}

function computePlayerRenames(oldSquadRaw: unknown, newSquadRaw: unknown): Map<string, string> {
  const renames = new Map<string, string>();
  const oldSquad = Array.isArray(oldSquadRaw) ? oldSquadRaw.map((p) => String(p || '').trim()) : [];
  const newSquad = Array.isArray(newSquadRaw) ? newSquadRaw.map((p) => String(p || '').trim()) : [];
  // Positional diff is only safe when squad length didn't shift (avoid scrambling stats on insert/remove)
  if (oldSquad.length === 0 || oldSquad.length !== newSquad.length) return renames;

  const oldCounts = new Map<string, number>();
  const newCounts = new Map<string, number>();
  for (const p of oldSquad) {
    const k = normKey(p);
    if (k) oldCounts.set(k, (oldCounts.get(k) || 0) + 1);
  }
  for (const p of newSquad) {
    const k = normKey(p);
    if (k) newCounts.set(k, (newCounts.get(k) || 0) + 1);
  }

  for (let i = 0; i < oldSquad.length; i++) {
    const prev = oldSquad[i];
    const next = newSquad[i];
    if (!prev || !next || prev === next) continue;
    const prevK = normKey(prev);
    const nextK = normKey(next);
    if (!prevK || !nextK) continue;
    // Skip duplicate or swapped names so we never merge/corrupt another player's stats
    if (prevK !== nextK) {
      if ((oldCounts.get(prevK) || 0) > 1) continue;
      if ((newCounts.get(prevK) || 0) > 0) continue;
      if ((oldCounts.get(nextK) || 0) > 0) continue;
    }
    renames.set(prevK, next);
  }
  return renames;
}

function patchCard(
  card: unknown,
  playerRenames: Map<string, string>
): { next: unknown; changed: boolean } {
  if (!card || playerRenames.size === 0) return { next: card, changed: false };

  if (Array.isArray(card)) {
    let changed = false;
    const next = card.map((entry: any) => {
      if (!entry || typeof entry !== 'object') return entry;
      const mapped = playerRenames.get(normKey(entry.name));
      if (mapped && entry.name !== mapped) {
        changed = true;
        return { ...entry, name: mapped };
      }
      return entry;
    });
    return { next: changed ? next : card, changed };
  }

  if (typeof card === 'object') {
    const src = card as Record<string, any>;
    let changed = false;
    const out: Record<string, any> = {};
    const existingLowerKeys = new Set(Object.keys(src).map((k) => normKey(k)));

    for (const [k, entry] of Object.entries(src)) {
      let targetKey = k;
      let nextEntry = entry;
      const keyMapped = playerRenames.get(normKey(k));
      if (keyMapped && keyMapped !== k) {
        const mappedLower = normKey(keyMapped);
        if (mappedLower === normKey(k) || !existingLowerKeys.has(mappedLower)) {
          targetKey = keyMapped;
          changed = true;
        }
      }
      if (entry && typeof entry === 'object') {
        const nameMapped = playerRenames.get(normKey(entry.name));
        if (nameMapped && entry.name !== nameMapped) {
          nextEntry = { ...entry, name: nameMapped };
          changed = true;
        }
      }
      out[targetKey] = nextEntry;
    }
    return { next: changed ? out : card, changed };
  }

  return { next: card, changed: false };
}

function patchScoreObject(
  rawScore: any,
  oldTeamName: string,
  newTeamName: string,
  playerRenames: Map<string, string>
): { next: any; changed: boolean } {
  if (!rawScore || typeof rawScore !== 'object') return { next: rawScore, changed: false };
  const oldKey = normKey(oldTeamName);
  const renameTeam = Boolean(oldKey && newTeamName && oldKey !== normKey(newTeamName));
  let changed = false;
  const next: Record<string, any> = { ...rawScore };

  if (renameTeam) {
    for (const field of ['teamHome', 'teamAway', 'battingTeam', 'bowlingTeam', 'winner']) {
      if (typeof next[field] === 'string' && normKey(next[field]) === oldKey) {
        next[field] = newTeamName;
        changed = true;
      }
    }
    for (const field of ['resultText', 'result', 'tossInfo']) {
      if (typeof next[field] === 'string' && next[field]) {
        const rep = replaceExactPhrase(next[field], oldTeamName, newTeamName);
        if (rep.changed) {
          next[field] = rep.next;
          changed = true;
        }
      }
    }
  }

  if (playerRenames.size > 0) {
    for (const field of ['batter1Name', 'batter2Name', 'bowlerName']) {
      if (typeof next[field] === 'string') {
        const mapped = playerRenames.get(normKey(next[field]));
        if (mapped && next[field] !== mapped) {
          next[field] = mapped;
          changed = true;
        }
      }
    }
    for (const arrField of ['dismissedBatters', 'retiredHurtBatters']) {
      if (Array.isArray(next[arrField])) {
        let arrChanged = false;
        const mappedArr = next[arrField].map((p: any) => {
          if (typeof p !== 'string') return p;
          const mapped = playerRenames.get(normKey(p));
          if (mapped && p !== mapped) {
            arrChanged = true;
            return mapped;
          }
          return p;
        });
        if (arrChanged) {
          next[arrField] = mappedArr;
          changed = true;
        }
      }
    }
    const batRes = patchCard(next.battingCard, playerRenames);
    if (batRes.changed) {
      next.battingCard = batRes.next;
      changed = true;
    }
    const bowlRes = patchCard(next.bowlingCard, playerRenames);
    if (bowlRes.changed) {
      next.bowlingCard = bowlRes.next;
      changed = true;
    }
  }

  if (next.firstInningSummary && typeof next.firstInningSummary === 'object') {
    const sub = patchScoreObject(next.firstInningSummary, oldTeamName, newTeamName, playerRenames);
    if (sub.changed) {
      next.firstInningSummary = sub.next;
      changed = true;
    }
  }

  return { next: changed ? next : rawScore, changed };
}

async function propagateTeamUpdate(params: {
  teamId: string;
  oldName: string;
  newName: string;
  nameChanged: boolean;
  logoChanged: boolean;
  newLogoUrl: string | null;
  squadChanged: boolean;
  newSquad: string[];
  playerRenames: Map<string, string>;
}): Promise<void> {
  const { teamId, oldName, newName, nameChanged, logoChanged, newLogoUrl, squadChanged, newSquad, playerRenames } = params;
  const oldKey = normKey(oldName);
  const updatedMatchIds: string[] = [];

  try {
    const { data: matches, error } = await supabase
      .from('matches')
      .select('id, title, team_home, team_away, home_squad, away_squad, live_score, team_logo_home, team_logo_away')
      .order('match_date', { ascending: false })
      .limit(200);

    if (!error && Array.isArray(matches)) {
      const matchedIds: string[] = [];

      for (const m of matches as any[]) {
        const parsedTitle = splitMatchTitle(m.title || '');
        const ls = m.live_score && typeof m.live_score === 'object' ? m.live_score : null;

        const homeMatches =
          m.team_home === teamId ||
          (oldKey && parsedTitle && normKey(parsedTitle.home) === oldKey) ||
          (oldKey && ls && normKey(ls.teamHome) === oldKey);
        const awayMatches =
          m.team_away === teamId ||
          (oldKey && parsedTitle && normKey(parsedTitle.away) === oldKey) ||
          (oldKey && ls && normKey(ls.teamAway) === oldKey);

        if (!homeMatches && !awayMatches) continue;
        matchedIds.push(String(m.id));

        const matchUpdates: Record<string, any> = {};

        if (nameChanged && parsedTitle) {
          const nextHome = homeMatches ? newName : parsedTitle.home;
          const nextAway = awayMatches ? newName : parsedTitle.away;
          const nextTitle = `${nextHome}${parsedTitle.sep}${nextAway}${parsedTitle.suffix}`;
          if (nextTitle !== m.title) matchUpdates.title = nextTitle;
        }

        if (logoChanged) {
          if (homeMatches && m.team_logo_home !== newLogoUrl) matchUpdates.team_logo_home = newLogoUrl;
          if (awayMatches && m.team_logo_away !== newLogoUrl) matchUpdates.team_logo_away = newLogoUrl;
        }

        if (squadChanged) {
          if (homeMatches && Array.isArray(m.home_squad) && m.home_squad.length > 0) {
            matchUpdates.home_squad = newSquad;
          }
          if (awayMatches && Array.isArray(m.away_squad) && m.away_squad.length > 0) {
            matchUpdates.away_squad = newSquad;
          }
        }

        if (ls && (nameChanged || playerRenames.size > 0)) {
          const patched = patchScoreObject(ls, oldName, newName, playerRenames);
          if (patched.changed) matchUpdates.live_score = patched.next;
        }

        if (Object.keys(matchUpdates).length > 0) {
          await supabase.from('matches').update(matchUpdates).eq('id', m.id);
          updatedMatchIds.push(String(m.id));
        }
      }

      if (matchedIds.length > 0 && (nameChanged || playerRenames.size > 0)) {
        try {
          const { data: sumRows } = await supabase
            .from('match_summaries')
            .select('id, score')
            .in('match_id', matchedIds.slice(0, 100));
          for (const s of sumRows || []) {
            const patched = patchScoreObject((s as any).score, oldName, newName, playerRenames);
            if (patched.changed) {
              await supabase.from('match_summaries').update({ score: patched.next }).eq('id', (s as any).id);
            }
          }
        } catch {}

        if (playerRenames.size > 0) {
          try {
            const { data: hlRows } = await supabase
              .from('highlights')
              .select('id, batter')
              .in('match_id', matchedIds.slice(0, 100));
            for (const h of hlRows || []) {
              const mapped = playerRenames.get(normKey((h as any).batter));
              if (mapped && (h as any).batter !== mapped) {
                await supabase.from('highlights').update({ batter: mapped }).eq('id', (h as any).id);
              }
            }
          } catch {}
        }
      }
    }
  } catch {}

  if (playerRenames.size > 0) {
    try {
      const { data: playerRows } = await supabase
        .from('players')
        .select('id, name')
        .eq('team_id', teamId);
      for (const p of playerRows || []) {
        const mapped = playerRenames.get(normKey((p as any).name));
        if (mapped && (p as any).name !== mapped) {
          await supabase.from('players').update({ name: mapped }).eq('id', (p as any).id);
        }
      }
    } catch {}
  }

  for (const mid of updatedMatchIds) {
    invalidateMatchesCache(mid);
  }
  invalidateMatchesCache();
  invalidateGrowthCache();
  invalidateEventCache();
}

// GET /api/admin/teams
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase.from('teams').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// POST /api/admin/teams
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { name, captain, squad, short_name, logo_url, temp_logo_public_id } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Team name required' });
  if (name.length > 100) return res.status(400).json({ error: 'Team name too long (max 100)' });
  const players = Array.isArray(squad) ? squad.filter((p: any) => typeof p === 'string' && p.trim()).slice(0, 30) : [];
  const short = typeof short_name === 'string' && short_name.trim()
    ? short_name.trim().slice(0, 10).toUpperCase()
    : name.trim().slice(0, 3).toUpperCase();

  let safeLogoUrl: string | null = null;
  let promotedPublicId: string | null = null;

  if (temp_logo_public_id) {
    if (!isTempImagePublicId(temp_logo_public_id, 'team-logos')) {
      return res.status(400).json({ error: 'Invalid temporary logo reference' });
    }
    try {
      const moved = await promoteTempImage(temp_logo_public_id, 'team-logos');
      safeLogoUrl = moved.url;
      promotedPublicId = moved.public_id;
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Failed to finalize team logo' });
    }
  } else if (typeof logo_url === 'string' && logo_url.trim()) {
    const trimmedLogo = logo_url.trim();
    if (!/^https?:\/\//i.test(trimmedLogo)) {
      return res.status(400).json({ error: 'logo_url must start with http:// or https://' });
    }
    safeLogoUrl = trimmedLogo;
  }

  const { data, error } = await supabase.from('teams').insert({
    name: name.trim(),
    short_name: short,
    captain: typeof captain === 'string' ? captain.trim().slice(0, 100) : '',
    squad: players,
    logo_url: safeLogoUrl,
  }).select().single();
  if (error) {
    // Move promoted image back to temp so DB failure never leaks a permanent Cloudinary asset
    if (promotedPublicId) {
      void moveImageToTemp(promotedPublicId, 'team-logos');
    }
    return res.status(400).json({ error: error.message });
  }
  invalidateGrowthCache();
  invalidateEventCache();
  res.status(201).json(data);
});

// POST /api/admin/teams/upload-logo — always stages into temp/ first; promoted only on Save
router.post('/upload-logo', authMiddleware, adminOnly, upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo image required' });
  try {
    const result = await stageImageToTemp(req.file.buffer, 'team-logos', {
      width: 200,
      height: 200,
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      quality: 85,
    });
    res.json({
      temp_public_id: result.public_id,
      temp_url: result.url,
      logo_url: result.url,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Logo upload failed' });
  }
});

// POST /api/admin/teams/discard-temp-logo — best-effort cleanup when user cancels/replaces staged logo
router.post('/discard-temp-logo', authMiddleware, adminOnly, async (req, res) => {
  const tempId = req.body?.temp_public_id;
  if (!isTempImagePublicId(tempId, 'team-logos')) {
    return res.status(400).json({ error: 'Invalid temporary logo reference' });
  }
  const result = await discardTempImage(tempId, 'team-logos');
  res.json(result);
});

// GET /api/admin/teams/:id
router.get('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('teams').select('*').eq('id', req.params.id).single();
  if (error) return res.status(404).json({ error: 'Team not found' });
  res.json(data);
});

// PATCH /api/admin/teams/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const updates: any = {};
  if (typeof req.body.name === 'string') {
    const trimmedName = req.body.name.trim().slice(0, 100);
    if (!trimmedName) return res.status(400).json({ error: 'Team name cannot be empty' });
    updates.name = trimmedName;
    if (typeof req.body.short_name !== 'string') {
      updates.short_name = trimmedName.slice(0, 3).toUpperCase();
    }
  }
  if (typeof req.body.short_name === 'string' && req.body.short_name.trim()) {
    updates.short_name = req.body.short_name.trim().slice(0, 10).toUpperCase();
  }
  if (typeof req.body.captain === 'string') updates.captain = req.body.captain.trim().slice(0, 100);
  if (Array.isArray(req.body.squad)) {
    updates.squad = req.body.squad
      .filter((p: any) => typeof p === 'string' && p.trim())
      .map((p: string) => p.trim())
      .slice(0, 30);
  }

  let promotedPublicId: string | null = null;
  const changingLogo =
    Boolean(req.body.temp_logo_public_id) ||
    req.body.logo_url === null ||
    req.body.logo_url === '' ||
    typeof req.body.logo_url === 'string';

  const { data: existing } = await supabase
    .from('teams')
    .select('id, name, short_name, captain, squad, logo_url')
    .eq('id', req.params.id)
    .maybeSingle();
  const previousLogoUrl: string | null = existing?.logo_url || null;

  if (req.body.temp_logo_public_id) {
    if (!isTempImagePublicId(req.body.temp_logo_public_id, 'team-logos')) {
      return res.status(400).json({ error: 'Invalid temporary logo reference' });
    }
    try {
      const moved = await promoteTempImage(req.body.temp_logo_public_id, 'team-logos');
      updates.logo_url = moved.url;
      promotedPublicId = moved.public_id;
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Failed to finalize team logo' });
    }
  } else if (req.body.logo_url === null || req.body.logo_url === '') {
    updates.logo_url = null;
  } else if (typeof req.body.logo_url === 'string') {
    const trimmed = req.body.logo_url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      return res.status(400).json({ error: 'logo_url must start with http:// or https://' });
    }
    updates.logo_url = trimmed;
  }

  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('teams').update(updates).eq('id', req.params.id).select().single();
  if (error) {
    if (promotedPublicId) {
      void moveImageToTemp(promotedPublicId, 'team-logos');
    }
    return res.status(400).json({ error: error.message });
  }

  const oldName = String(existing?.name || '');
  const newName = String(data?.name || '');
  const nameChanged = Boolean(oldName && newName && oldName !== newName);
  const logoChanged = changingLogo && previousLogoUrl !== data.logo_url;
  const squadChanged = Array.isArray(updates.squad) && JSON.stringify(existing?.squad || []) !== JSON.stringify(updates.squad);
  const playerRenames = squadChanged ? computePlayerRenames(existing?.squad, updates.squad) : new Map<string, string>();

  // Move replaced/cleared previous logo to temp/ for 24h auto-cleanup
  if (logoChanged && previousLogoUrl) {
    const oldPubId = extractCloudinaryPublicIdFromUrl(previousLogoUrl, 'team-logos');
    if (oldPubId && oldPubId !== promotedPublicId) {
      void moveImageToTemp(oldPubId, 'team-logos');
    }
  }

  if (nameChanged || logoChanged || squadChanged) {
    await propagateTeamUpdate({
      teamId: String(req.params.id),
      oldName,
      newName,
      nameChanged,
      logoChanged,
      newLogoUrl: data.logo_url || null,
      squadChanged,
      newSquad: Array.isArray(data.squad) ? data.squad : [],
      playerRenames,
    });
  } else {
    invalidateGrowthCache();
  invalidateEventCache();
  }

  res.json(data);
});

// DELETE /api/admin/teams/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { data: existing } = await supabase
    .from('teams')
    .select('logo_url')
    .eq('id', req.params.id)
    .maybeSingle();
  const { error } = await supabase.from('teams').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });

  if (existing?.logo_url) {
    const oldPubId = extractCloudinaryPublicIdFromUrl(existing.logo_url, 'team-logos');
    if (oldPubId) {
      void moveImageToTemp(oldPubId, 'team-logos');
    }
  }
  invalidateGrowthCache();
  invalidateEventCache();
  res.json({ success: true });
});

export default router;
