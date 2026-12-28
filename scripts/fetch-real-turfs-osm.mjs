#!/usr/bin/env node
/**
 * Fetches REAL cricket grounds, box cricket arenas, and turf pitches across India
 * from OpenStreetMap's public Overpass API (ODbL © OpenStreetMap contributors).
 *
 * Outputs:
 *   - packages/api/seed_turfs_osm_real.json
 *   - packages/api/seed_turfs_osm_real.sql
 *
 * Honest data policy:
 *   - Real coordinates, real names (when tagged), real city/address/phone/hours/amenities from OSM.
 *   - NEVER fabricates fake phone numbers, fake street addresses, or fake prices.
 *   - Unnamed OSM cricket pitches are explicitly tagged by sport/surface (e.g. "Cricket Pitch (OSM)").
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TARGET_COUNT = Number(process.env.TURF_TARGET_COUNT || 5000);
const OUT_DIR = path.resolve('packages/api');
const OUT_JSON = path.join(OUT_DIR, 'seed_turfs_osm_real.json');
const OUT_SQL = path.join(OUT_DIR, 'seed_turfs_osm_real.sql');

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const QUERIES = [
  `[out:json][timeout:45];area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["sport"="cricket"](area.in);out center tags;`,
  `[out:json][timeout:45];area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["leisure"="pitch"]["surface"="artificial_turf"](area.in);out center tags;`,
  `[out:json][timeout:45];area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["leisure"="pitch"]["sport"~"^(multi|soccer|football)$"](area.in);out center tags 4000;`,
  `[out:json][timeout:45];area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["leisure"="sports_centre"](area.in);out center tags 2000;`,
  `[out:json][timeout:45];area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["leisure"="stadium"](area.in);out center tags 2000;`,
];

async function runOverpass(query) {
  let lastErr;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const stdout = execFileSync(
        'curl',
        [
          '-sS',
          '--fail-with-body',
          '--max-time', '60',
          '-A', 'GullyCastTurfFetcher/1.0 (+https://gullycast.in)',
          '--data-urlencode', `data=${query}`,
          endpoint,
        ],
        { maxBuffer: 40 * 1024 * 1024, encoding: 'utf8' }
      );
      const json = JSON.parse(stdout);
      if (!Array.isArray(json?.elements)) throw new Error(`${endpoint} invalid payload`);
      return json.elements;
    } catch (err) {
      lastErr = err;
      console.warn(`[OSM] ${endpoint} failed:`, err.message);
    }
  }
  throw lastErr || new Error('All Overpass endpoints failed');
}

function sqlStr(val) {
  if (val === null || val === undefined || val === '') return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlTextArray(arr) {
  if (!arr || arr.length === 0) return 'ARRAY[]::TEXT[]';
  return `ARRAY[${arr.map((a) => sqlStr(a)).join(', ')}]::TEXT[]`;
}

function cleanText(val, maxLen) {
  if (!val) return '';
  return String(val).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function parseHours(openingHours) {
  if (!openingHours) return { open: null, close: null };
  const m = String(openingHours).match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  if (!m) return { open: null, close: null };
  const pad = (t) => (t.length === 4 ? `0${t}` : t).slice(0, 10);
  return { open: pad(m[1]), close: pad(m[2]) };
}

function extractAmenities(tags) {
  const out = [];
  if (tags.lit === 'yes') out.push('Floodlights');
  if (tags.surface === 'artificial_turf' || /turf/i.test(tags.name || '')) out.push('Artificial Turf');
  else if (tags.surface) out.push(`Surface: ${tags.surface.replace(/_/g, ' ')}`);
  if (tags.indoor === 'yes' || tags.covered === 'yes') out.push('Covered');
  if (tags.access === 'yes' || tags.access === 'public') out.push('Public Access');
  if (tags.access === 'private' || tags.access === 'customers') out.push('Booking / Private');
  if (tags.sport) {
    const sports = String(tags.sport).split(';').map((s) => s.trim()).filter(Boolean).slice(0, 3);
    for (const s of sports) {
      const label = s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
      if (!out.includes(label)) out.push(label);
    }
  }
  return out.slice(0, 8);
}

function toTurfRecord(el) {
  const tags = el.tags || {};
  const lat = Number(el.lat ?? el.center?.lat);
  const lng = Number(el.lon ?? el.center?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  // Rough India bounding box filter
  if (lat < 6.5 || lat > 37.5 || lng < 68.0 || lng > 97.6) return null;

  const rawName = cleanText(tags.name || tags['name:en'] || '', 200);
  const sport = cleanText(tags.sport || '', 40).toLowerCase();
  const isCricket = sport.includes('cricket') || /cricket/i.test(rawName);
  const isTurf = tags.surface === 'artificial_turf' || /turf/i.test(rawName);

  // Build real city & address only from OSM tags (no invented locations)
  const city = cleanText(
    tags['addr:city'] || tags['addr:town'] || tags['addr:district'] || tags['addr:suburb'] || '',
    100
  ) || null;
  const state = cleanText(tags['addr:state'] || '', 60);
  const street = cleanText(tags['addr:full'] || tags['addr:street'] || tags['addr:neighbourhood'] || '', 180);
  const areaParts = [street, cleanText(tags['addr:suburb'] || '', 80), city || '', state].filter(Boolean);
  const uniqueParts = [...new Set(areaParts)];
  const address =
    cleanText(uniqueParts.join(', '), 300) ||
    `OpenStreetMap ${el.type}/${el.id} (${lat.toFixed(5)}, ${lng.toFixed(5)}), India`;

  let name = rawName;
  if (!name) {
    const typeLabel = isCricket ? 'Cricket Ground' : isTurf ? 'Artificial Turf Pitch' : 'Sports Turf Pitch';
    name = city ? `${typeLabel} — ${city}` : `${typeLabel} (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
    name = cleanText(name, 200);
  }

  const rawPhone = cleanText(tags.phone || tags['contact:phone'] || '', 20) || null;
  const { open, close } = parseHours(tags.opening_hours);
  const amenities = extractAmenities(tags);
  const imageUrl = cleanText(tags.image || '', 500);

  return {
    osm_id: `${el.type}/${el.id}`,
    name,
    address,
    city,
    phone: rawPhone,
    price_per_hour: null, // OSM does not publish live pricing
    opening_time: open,
    closing_time: close,
    amenities,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    image_url: /^https?:\/\//i.test(imageUrl) ? imageUrl : null,
    is_active: true,
    _named: Boolean(rawName),
    _cricket: isCricket,
    _turf: isTurf,
    _hasCity: Boolean(city),
  };
}

async function main() {
  console.log(`[OSM] Fetching real cricket grounds & turfs in India (target: ${TARGET_COUNT})…`);
  const seenOsm = new Set();
  const seenGeo = new Set();
  const records = [];

  for (let i = 0; i < QUERIES.length; i++) {
    console.log(`[OSM] Running query ${i + 1}/${QUERIES.length}…`);
    const els = await runOverpass(QUERIES[i]);
    console.log(`[OSM] Query ${i + 1} returned ${els.length} raw elements.`);
    for (const el of els) {
      const osmKey = `${el.type}/${el.id}`;
      if (seenOsm.has(osmKey)) continue;
      seenOsm.add(osmKey);
      const rec = toTurfRecord(el);
      if (!rec) continue;
      // Deduplicate venues sitting at the exact same ~11m spot
      const geoKey = `${rec.lat.toFixed(4)}:${rec.lng.toFixed(4)}`;
      if (seenGeo.has(geoKey)) continue;
      seenGeo.add(geoKey);
      records.push(rec);
    }
  }

  // Prioritize: named cricket/turf venues -> venues with real city -> cricket pitches -> other turf pitches
  records.sort((a, b) => {
    const score = (r) => (r._named ? 8 : 0) + (r._cricket ? 4 : 0) + (r._turf ? 3 : 0) + (r._hasCity ? 2 : 0);
    return score(b) - score(a) || a.name.localeCompare(b.name);
  });

  const selected = records.slice(0, TARGET_COUNT).map(({ _named, _cricket, _turf, _hasCity, ...clean }) => clean);
  const namedCount = records.slice(0, TARGET_COUNT).filter((r) => r._named).length;
  const cricketCount = records.slice(0, TARGET_COUNT).filter((r) => r._cricket).length;

  console.log(`[OSM] Total unique valid India venues: ${records.length}`);
  console.log(`[OSM] Selected: ${selected.length} (named: ${namedCount}, cricket-tagged: ${cricketCount})`);

  fs.writeFileSync(OUT_JSON, JSON.stringify({
    source: 'OpenStreetMap Overpass API (ODbL © OpenStreetMap contributors)',
    fetchedAt: new Date().toISOString(),
    count: selected.length,
    turfs: selected,
  }, null, 2));

  // Generate idempotent batched SQL (chunks of 250 rows per INSERT for Supabase SQL Editor compatibility)
  const lines = [
    '-- REAL Indian cricket grounds & turf pitches from OpenStreetMap (ODbL © OpenStreetMap contributors)',
    `-- Generated: ${new Date().toISOString()}`,
    `-- Total rows: ${selected.length} (named: ${namedCount}, cricket-tagged: ${cricketCount})`,
    '-- Safe to re-run: adds a unique index on (name, lat, lng) and uses ON CONFLICT DO NOTHING.',
    '',
    'CREATE UNIQUE INDEX IF NOT EXISTS turfs_name_lat_lng_uniq ON turfs (name, lat, lng);',
    '',
  ];

  const CHUNK = 250;
  for (let i = 0; i < selected.length; i += CHUNK) {
    const slice = selected.slice(i, i + CHUNK);
    lines.push(
      'INSERT INTO turfs (name, address, city, phone, price_per_hour, opening_time, closing_time, amenities, lat, lng, image_url, is_active) VALUES'
    );
    const values = slice.map((t) =>
      `(${sqlStr(t.name)}, ${sqlStr(t.address)}, ${sqlStr(t.city)}, ${sqlStr(t.phone)}, NULL, ${sqlStr(t.opening_time)}, ${sqlStr(t.closing_time)}, ${sqlTextArray(t.amenities)}, ${t.lat}, ${t.lng}, ${sqlStr(t.image_url)}, true)`
    );
    lines.push(values.join(',\n') + '\nON CONFLICT (name, lat, lng) DO NOTHING;\n');
  }

  fs.writeFileSync(OUT_SQL, lines.join('\n'));
  console.log(`[OSM] Wrote ${OUT_JSON} (${(fs.statSync(OUT_JSON).size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`[OSM] Wrote ${OUT_SQL} (${(fs.statSync(OUT_SQL).size / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error('[OSM] FAILED:', err);
  process.exit(1);
});
