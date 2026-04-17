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
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Helper: compress to WebP and upload to Cloudinary folder
async function uploadToCloudinary(buffer: Buffer, folder: string, publicId?: string) {
  const webpBuffer = await sharp(buffer)
    .resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  return new Promise<{ url: string; public_id: string }>((resolve, reject) => {
    const opts: Record<string, unknown> = { folder, resource_type: 'image', format: 'webp' };
    if (publicId) opts.public_id = publicId;

    const stream = cloudinary.uploader.upload_stream(opts, (err, result) => {
      if (err || !result) return reject(err);
      resolve({ url: result.secure_url, public_id: result.public_id });
    });
    stream.end(webpBuffer);
  });
}

// POST /api/advertisements/upload-temp
// Upload image to temp folder — returns temp_public_id
router.post('/upload-temp', authMiddleware, upload.single('image'), async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!req.file) return res.status(400).json({ error: 'Image required' });

  try {
    const result = await uploadToCloudinary(req.file.buffer, 'cricket-live/advertisements/temp');
    res.json({ temp_public_id: result.public_id, temp_url: result.url });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/advertisements — confirm upload: migrate temp → main folder, save to DB
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { temp_public_id, title, link_url, display_order } = req.body;
  if (!temp_public_id || !title) return res.status(400).json({ error: 'temp_public_id and title required' });

  try {
    // Move from temp to main folder by copying then deleting
    const fileName = temp_public_id.split('/').pop();
    const moveResult = await cloudinary.uploader.rename(
      temp_public_id,
      `cricket-live/advertisements/${fileName}`,
      { overwrite: true }
    );

    const { data, error } = await supabase.from('advertisements').insert({
      title,
      image_url: moveResult.secure_url,
      cloudinary_public_id: moveResult.public_id,
      link_url: link_url || null,
      display_order: display_order ?? 0,
      created_by: (req as any).user.id,
    }).select().single();

    if (error) {
      // Cleanup cloudinary if DB insert fails
      await cloudinary.uploader.destroy(moveResult.public_id).catch(() => {});
      return res.status(400).json({ error: error.message });
    }
    res.status(201).json(data);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/advertisements — public, active ads ordered by display_order
router.get('/', async (_req, res) => {
  const { data, error } = await supabase
    .from('advertisements')
    .select('id, title, image_url, link_url, display_order')
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/advertisements/all — admin: all ads including inactive
router.get('/all', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('advertisements')
    .select('*')
    .eq('created_by', (req as any).user.id)
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// PATCH /api/advertisements/:id
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { title, link_url, is_active, display_order } = req.body;
  const updates: Record<string, unknown> = {};
  if (title !== undefined) updates.title = title;
  if (link_url !== undefined) updates.link_url = link_url;
  if (is_active !== undefined) updates.is_active = is_active;
  if (display_order !== undefined) updates.display_order = display_order;
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });

  const { data, error } = await supabase
    .from('advertisements')
    .update(updates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// DELETE /api/advertisements/:id
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data } = await supabase
    .from('advertisements')
    .select('cloudinary_public_id')
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .single();

  if (data?.cloudinary_public_id) {
    await cloudinary.uploader.destroy(data.cloudinary_public_id).catch(() => {});
  }

  const { error } = await supabase
    .from('advertisements')
    .delete()
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
