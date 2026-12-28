#!/usr/bin/env node
/**
 * Seeds packages/api/seed_turfs_osm_real.json directly into Supabase in batches of 250.
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/seed-turfs-to-supabase.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const INPUT = path.resolve('packages/api/seed_turfs_osm_real.json');

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY env vars before running this script.');
  process.exit(1);
}
if (!fs.existsSync(INPUT)) {
  console.error(`Missing ${INPUT}. Run "node scripts/fetch-real-turfs-osm.mjs" first.`);
  process.exit(1);
}

const payload = JSON.parse(fs.readFileSync(INPUT, 'utf8'));
const turfs = Array.isArray(payload?.turfs) ? payload.turfs : [];
if (turfs.length === 0) {
  console.error('No turfs found in JSON.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const BATCH = 250;
let inserted = 0;
let failed = 0;

for (let i = 0; i < turfs.length; i += BATCH) {
  const rows = turfs.slice(i, i + BATCH).map(({ osm_id, ...row }) => row);
  const { error } = await supabase.from('turfs').upsert(rows, {
    onConflict: 'name,lat,lng',
    ignoreDuplicates: true,
  });
  if (error) {
    failed += rows.length;
    console.error(`[Batch ${Math.floor(i / BATCH) + 1}] Error:`, error.message);
  } else {
    inserted += rows.length;
    process.stdout.write(`\r[Seed] Processed ${inserted}/${turfs.length} real turfs…`);
  }
}

console.log(`\n[Seed] Done. Processed: ${inserted}, Failed: ${failed}`);
if (failed > 0) {
  console.log('Tip: Run packages/api/seed_turfs_osm_real.sql header once first so the unique index turfs_name_lat_lng_uniq exists.');
  process.exit(1);
}
