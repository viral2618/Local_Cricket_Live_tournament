import { Router } from 'express';
import multer from 'multer';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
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

  let previousLogoUrl: string | null = null;
  let promotedPublicId: string | null = null;
  const changingLogo =
    Boolean(req.body.temp_logo_public_id) ||
    req.body.logo_url === null ||
    req.body.logo_url === '' ||
    typeof req.body.logo_url === 'string';

  if (changingLogo) {
    const { data: existing } = await supabase
      .from('teams')
      .select('logo_url')
      .eq('id', req.params.id)
      .maybeSingle();
    previousLogoUrl = existing?.logo_url || null;
  }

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

  // Move replaced/cleared previous logo to temp/ for 24h auto-cleanup
  if (changingLogo && previousLogoUrl && previousLogoUrl !== data.logo_url) {
    const oldPubId = extractCloudinaryPublicIdFromUrl(previousLogoUrl, 'team-logos');
    if (oldPubId && oldPubId !== promotedPublicId) {
      void moveImageToTemp(oldPubId, 'team-logos');
    }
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
  res.json({ success: true });
});

export default router;
