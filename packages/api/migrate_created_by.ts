import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

async function migrate() {
  // 1. Get first admin user id for backfill
  const { data: admin } = await supabase
    .from('users')
    .select('id')
    .eq('role', 'admin')
    .order('created_at', { ascending: true })
    .limit(1)
    .single();

  if (!admin) { console.error('No admin user found'); process.exit(1); }
  console.log('Admin user id:', admin.id);

  // 2. Backfill all existing matches with this admin's id
  // (column add must be done in Supabase SQL editor �?" see instructions below)
  const { error } = await supabase
    .from('matches')
    .update({ created_by: admin.id })
    .is('created_by', null);

  if (error) {
    console.error('Backfill failed:', error.message);
    console.log('\n⚠️  You need to first run this in Supabase SQL Editor:');
    console.log('ALTER TABLE matches ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id);');
  } else {
    console.log('✅ Backfill done �?" all existing matches assigned to admin:', admin.id);
  }
}

migrate().catch(console.error);
