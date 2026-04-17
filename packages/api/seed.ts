import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://hxatiilgwttgpmkhbust.supabase.co';
const SUPABASE_SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh4YXRpaWxnd3R0Z3Bta2hidXN0Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NTg2MjkzNiwiZXhwIjoyMDkxNDM4OTM2fQ.j58v1Hnzw3_ocdLAu8E_p8eqvVifBLjWa3jFMIVRlow';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// Real YouTube live cricket stream URLs (public streams / official channels)
const matches = [
  {
    title: 'India vs Australia - T20 Series',
    venue: 'Wankhede Stadium, Mumbai',
    status: 'live',
    match_date: new Date().toISOString(),
    streaming_enabled: true,
    streams: [
      { camera_name: 'Main Camera', hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', is_active: true },
      { camera_name: 'Side Angle', hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', is_active: true },
    ],
  },
  {
    title: 'India vs England - ODI Match 1',
    venue: 'Eden Gardens, Kolkata',
    status: 'live',
    match_date: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: true,
    streams: [
      { camera_name: 'Main Camera', hls_url: 'https://www.youtube.com/watch?v=5qap5aO4i9A', is_active: true },
    ],
  },
  {
    title: 'Mumbai Indians vs Chennai Super Kings - IPL 2025',
    venue: 'Wankhede Stadium, Mumbai',
    status: 'live',
    match_date: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: true,
    streams: [
      { camera_name: 'Main Camera', hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', is_active: true },
      { camera_name: 'Boundary Cam', hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', is_active: false },
    ],
  },
  {
    title: 'Royal Challengers vs Kolkata Knight Riders - IPL 2025',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    status: 'upcoming',
    match_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [],
  },
  {
    title: 'Delhi Capitals vs Rajasthan Royals - IPL 2025',
    venue: 'Arun Jaitley Stadium, Delhi',
    status: 'upcoming',
    match_date: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [],
  },
  {
    title: 'Punjab Kings vs Sunrisers Hyderabad - IPL 2025',
    venue: 'PCA Stadium, Mohali',
    status: 'upcoming',
    match_date: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [],
  },
  {
    title: 'India vs Pakistan - Asia Cup 2025',
    venue: 'Dubai International Cricket Stadium',
    status: 'upcoming',
    match_date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [],
  },
  {
    title: 'India vs South Africa - Test Match Day 1',
    venue: 'Newlands Cricket Ground, Cape Town',
    status: 'completed',
    match_date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [
      { camera_name: 'Main Camera', hls_url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', is_active: false },
    ],
  },
  {
    title: 'Gujarat Titans vs Lucknow Super Giants - IPL 2025',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    status: 'completed',
    match_date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [],
  },
  {
    title: 'India vs New Zealand - T20 Final',
    venue: 'M.A. Chidambaram Stadium, Chennai',
    status: 'completed',
    match_date: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    streaming_enabled: false,
    streams: [
      { camera_name: 'Main Camera', hls_url: 'https://www.youtube.com/watch?v=5qap5aO4i9A', is_active: false },
      { camera_name: 'Drone Cam', hls_url: 'https://www.youtube.com/watch?v=5qap5aO4i9A', is_active: false },
    ],
  },
];

async function seed() {
  console.log('🌱 Seeding matches and streams...\n');

  for (const m of matches) {
    // Insert match
    const { data: match, error: mErr } = await supabase
      .from('matches')
      .insert({
        title: m.title,
        venue: m.venue,
        status: m.status,
        match_date: m.match_date,
        streaming_enabled: m.streaming_enabled,
      })
      .select()
      .single();

    if (mErr) {
      console.error(`❌ Failed to insert match "${m.title}":`, mErr.message);
      continue;
    }

    console.log(`✅ Match: ${match.title} [${match.status}] → ${match.id}`);

    // Insert streams for this match
    for (const s of m.streams) {
      const rtmp_key = `${match.id.slice(0, 8)}_${s.camera_name.toLowerCase().replace(/\s+/g, '_')}`;
      const { error: sErr } = await supabase.from('streams').insert({
        match_id: match.id,
        camera_name: s.camera_name,
        rtmp_key,
        stream_key: rtmp_key,
        hls_url: s.hls_url,
        is_active: s.is_active,
      });

      if (sErr) {
        console.error(`  ❌ Stream "${s.camera_name}":`, sErr.message);
      } else {
        console.log(`  📹 Stream: ${s.camera_name} (${s.is_active ? 'active' : 'inactive'})`);
      }
    }
  }

  console.log('\n✅ Seed complete!');
}

seed().catch(console.error);
