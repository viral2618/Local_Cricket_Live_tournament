import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

async function uploadLogoToCloudinary(buffer: Buffer) {
  const webpBuffer = await sharp(buffer)
    .resize({ width: 200, height: 200, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 85 })
    .toBuffer();
  return new Promise<{ url: string; public_id: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'cricket-live/team-logos', resource_type: 'image', format: 'webp' },
      (err, result) => {
        if (err || !result) return reject(err);
        resolve({ url: result.secure_url, public_id: result.public_id });
      }
    );
    stream.end(webpBuffer);
  });
}

// GET /api/admin/teams
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase.from('teams').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// POST /api/admin/teams
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { name, captain, squad, short_name, logo_url } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Team name required' });
  if (name.length > 100) return res.status(400).json({ error: 'Team name too long (max 100)' });
  const players = Array.isArray(squad) ? squad.filter((p: any) => typeof p === 'string' && p.trim()).slice(0, 30) : [];
  const short = typeof short_name === 'string' && short_name.trim()
    ? short_name.trim().slice(0, 10).toUpperCase()
    : name.trim().slice(0, 3).toUpperCase();
  let safeLogoUrl: string | null = null;
  if (typeof logo_url === 'string' && logo_url.trim()) {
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
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json(data);
});

// POST /api/admin/teams/upload-logo
router.post('/upload-logo', authMiddleware, adminOnly, upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo image required' });
  try {
    const result = await uploadLogoToCloudinary(req.file.buffer);
    res.json({ logo_url: result.url, temp_public_id: result.public_id });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Logo upload failed' });
  }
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
  }
  if (typeof req.body.captain === 'string') updates.captain = req.body.captain.trim().slice(0, 100);
  if (Array.isArray(req.body.squad)) {
    updates.squad = req.body.squad
      .filter((p: any) => typeof p === 'string' && p.trim())
      .map((p: string) => p.trim())
      .slice(0, 30);
  }
  if (req.body.logo_url === null || req.body.logo_url === '') {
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
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// DELETE /api/admin/teams/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { error } = await supabase.from('teams').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
