// One-off cleanup: nulls out match team-logo URLs that no longer exist on Cloudinary.
// Run: node scripts/fix-broken-logos.mjs
import dotenv from 'dotenv';
dotenv.config({ path: 'packages/api/.env' });

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

async function urlAlive(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

const { data: matches, error } = await supabase
  .from('matches')
  .select('id, team_logo_home, team_logo_away');
if (error) { console.error('Fetch failed:', error.message); process.exit(1); }

let checked = 0, fixedRows = 0;
for (const m of matches || []) {
  const updates = {};
  for (const side of ['home', 'away']) {
    const url = m[`team_logo_${side}`];
    if (!url) continue;
    checked++;
    if (!(await urlAlive(url))) {
      updates[`team_logo_${side}`] = null;
      if (`team_logo_${side}_public_id` in m || true) updates[`team_logo_${side}_public_id`] = null;
      console.log(`BROKEN -> nulling (${side}): ${m.id} ${url}`);
    }
  }
  if (Object.keys(updates).length) {
    const { error: upErr } = await supabase.from('matches').update(updates).eq('id', m.id);
    if (upErr) console.error(`Update failed for ${m.id}:`, upErr.message);
    else fixedRows++;
  }
}
console.log(`Done. Checked ${checked} logo URLs, fixed ${fixedRows} match row(s).`);
