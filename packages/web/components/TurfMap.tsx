'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useAuthStore } from '@/store/authStore';
import { isLowEndPerf } from '@/lib/perf';

/* Turbopack rewrites import.meta.url, so maplibre can't locate its own worker
   chunk — point it at the copy in /public instead */
maplibregl.setWorkerUrl(`/maplibre-gl-worker.js?v=${encodeURIComponent(maplibregl.getVersion())}`);

interface Turf {
  id: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  price_per_hour: number;
  opening_time: string;
  closing_time: string;
  amenities: string[];
  lat: number;
  lng: number;
  image_url: string;
}

interface TurfKingInfo {
  venue: string;
  venueKey: string;
  kingTeam: string;
  wins: number;
}

function normTurfKey(s?: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchTurfKing(turf: Turf, kings: TurfKingInfo[]): TurfKingInfo | null {
  const n = normTurfKey(turf.name);
  const a = normTurfKey(turf.address);
  if (!n && !a) return null;
  return (
    kings.find((k) => {
      const kv = normTurfKey(k.venueKey || k.venue);
      if (!kv) return false;
      return kv === n || (n.length >= 4 && kv.includes(n)) || (kv.length >= 4 && n.includes(kv)) || (n.length >= 4 && a.includes(kv));
    }) || null
  );
}

type TravelMode = 'driving-car' | 'cycling-regular' | 'foot-walking';
type MapTheme = 'apple-dark' | 'grayscale';

const MODES: { key: TravelMode; label: string; color: string; svg: string }[] = [
  {
    key: 'driving-car',
    label: 'Drive',
    color: '#3898ff',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v9a2 2 0 0 1-2 2h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`,
  },
  {
    key: 'cycling-regular',
    label: 'Bike',
    color: '#2fd18c',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V11l-3-3 3-3h4l2 4"/></svg>`,
  },
  {
    key: 'foot-walking',
    label: 'Walk',
    color: '#a3b3c9',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="m12 10-2 5"/></svg>`,
  },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function circlePolygon(lat: number, lng: number, radiusKm: number, segments = 48): [number, number][] {
  const pts: [number, number][] = [];
  const d = radiusKm / 6371;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= segments; i++) {
    const br = (i * 2 * Math.PI) / segments;
    const lat2 = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(br));
    const lng2 =
      lng + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(latRad), Math.cos(d) - Math.sin(latRad) * Math.sin(lat2));
    pts.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return pts;
}

function detectLowEndDevice(): boolean {
  return isLowEndPerf();
}

function fmtDuration(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const STYLE_CACHE = 'gc-map-liberty-raw-v2';
const THEME_STORAGE = 'gc-turf-map-theme';

let rawStylePromise: Promise<any> | null = null;

async function fetchRawLibertyStyle(): Promise<any> {
  if (rawStylePromise) return rawStylePromise;
  rawStylePromise = (async () => {
    try {
      const raw = localStorage.getItem(STYLE_CACHE);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached?.gcTs && Date.now() - cached.gcTs < 864e5 && cached.style) return cached.style;
      }
    } catch {
      /* private mode */
    }
    const res = await fetch(STYLE_URL);
    if (!res.ok) throw new Error(`Map style HTTP ${res.status}`);
    const style = await res.json();
    try {
      const serialized = JSON.stringify({ gcTs: Date.now(), style });
      if (serialized.length < 3e6) localStorage.setItem(STYLE_CACHE, serialized);
    } catch {
      /* quota */
    }
    return style;
  })().catch((err) => {
    rawStylePromise = null;
    throw err;
  });
  return rawStylePromise;
}

interface PaletteSpec {
  bg: string;
  water: string;
  park: string;
  wood: string;
  landuse: string;
  building: string;
  buildingLine: string;
  roadCasing: string;
  highway: string;
  primary: string;
  minor: string;
  rail: string;
  boundary: string;
  label: string;
  labelMuted: string;
  labelHalo: string;
}

const PALETTES: Record<MapTheme, PaletteSpec> = {
  /* Matches Apple Maps Dark mode reference: deep emerald-teal greenery,
     rich cobalt-navy water, dark charcoal urban base & crisp slate highways */
  'apple-dark': {
    bg: '#1c2631',
    water: '#102472',
    park: '#0c594c',
    wood: '#094a3f',
    landuse: '#222d3a',
    building: '#2a3644',
    buildingLine: '#1f2934',
    roadCasing: '#1a232d',
    highway: '#94add0',
    primary: '#637892',
    minor: '#3c4b5b',
    rail: '#303d4c',
    boundary: '#495a6e',
    label: '#eef3fa',
    labelMuted: '#b5c5d8',
    labelHalo: '#111822',
  },
  /* Pure Monochrome Grayscale palette */
  grayscale: {
    bg: '#17191d',
    water: '#0b0c10',
    park: '#21242b',
    wood: '#1c1f25',
    landuse: '#1c1e24',
    building: '#272b33',
    buildingLine: '#1e2128',
    roadCasing: '#121418',
    highway: '#a6aeb9',
    primary: '#6b727e',
    minor: '#3c414b',
    rail: '#2f333b',
    boundary: '#515763',
    label: '#f0f2f6',
    labelMuted: '#aeb5c0',
    labelHalo: '#0f1115',
  },
};

function applyAppleMapTheme(rawStyle: any, theme: MapTheme, isLowEnd = false): any {
  const style = structuredClone ? structuredClone(rawStyle) : JSON.parse(JSON.stringify(rawStyle));
  const p = PALETTES[theme];
  style.projection = { type: 'globe' };

  if (!Array.isArray(style.layers)) return style;

  style.layers = style.layers.map((layer: any) => {
    const id = String(layer.id || '').toLowerCase();
    const src = String(layer['source-layer'] || '').toLowerCase();
    const paint = { ...(layer.paint || {}) };
    const layout = { ...(layer.layout || {}) };

    if (layer.type === 'background') {
      paint['background-color'] = p.bg;
      return { ...layer, paint };
    }

    if (layer.type === 'fill') {
      if (src === 'water' || id.includes('water') || id.includes('ocean') || id.includes('river')) {
        paint['fill-color'] = p.water;
      } else if (
        id.includes('park') ||
        id.includes('grass') ||
        id.includes('wood') ||
        id.includes('forest') ||
        id.includes('scrub') ||
        id.includes('pitch') ||
        src === 'park' ||
        src === 'landcover'
      ) {
        paint['fill-color'] = id.includes('wood') || id.includes('forest') ? p.wood : p.park;
        if (paint['fill-opacity'] !== undefined && typeof paint['fill-opacity'] === 'number') {
          paint['fill-opacity'] = Math.max(paint['fill-opacity'], 0.85);
        }
      } else if (id.includes('building') || src === 'building') {
        paint['fill-color'] = p.building;
        if (paint['fill-outline-color']) paint['fill-outline-color'] = p.buildingLine;
      } else if (src === 'landuse' || id.includes('residential') || id.includes('commercial') || id.includes('industrial')) {
        paint['fill-color'] = p.landuse;
      } else if (id.includes('aeroway')) {
        paint['fill-color'] = p.building;
      }
      return { ...layer, paint };
    }

    if (layer.type === 'raster') {
      // Skip raster overlay blending on low-end phones to cut fragment shader load
      if (isLowEnd) {
        layout.visibility = 'none';
        return { ...layer, layout };
      }
      paint['raster-opacity'] = theme === 'grayscale' ? 0.14 : 0.22;
      paint['raster-brightness-max'] = 0.55;
      paint['raster-saturation'] = theme === 'grayscale' ? -1 : -0.35;
      return { ...layer, paint };
    }

    if (layer.type === 'fill-extrusion') {
      // Disable 3D extruded buildings on low-end devices for smooth 60fps globe panning
      if (isLowEnd) {
        layout.visibility = 'none';
        return { ...layer, layout };
      }
      paint['fill-extrusion-color'] = p.building;
      paint['fill-extrusion-opacity'] = 0.72;
      return { ...layer, paint };
    }

    if (layer.type === 'line') {
      if (src === 'waterway' || id.includes('waterway') || id.includes('river')) {
        paint['line-color'] = p.water;
      } else if (id.includes('casing')) {
        paint['line-color'] = p.roadCasing;
      } else if (id.includes('motorway') || id.includes('trunk') || id.includes('highway')) {
        paint['line-color'] = p.highway;
      } else if (id.includes('primary') || id.includes('secondary') || id.includes('tertiary') || id.includes('link')) {
        paint['line-color'] = p.primary;
      } else if (id.includes('rail') || id.includes('transit')) {
        paint['line-color'] = p.rail;
      } else if (src === 'boundary' || id.includes('boundary') || id.includes('border')) {
        paint['line-color'] = p.boundary;
      } else if (src === 'transportation' || id.includes('road') || id.includes('street') || id.includes('path')) {
        paint['line-color'] = p.minor;
      }
      return { ...layer, paint };
    }

    if (layer.type === 'symbol') {
      const isMajor =
        id.includes('country') ||
        id.includes('state') ||
        id.includes('city') ||
        id.includes('town') ||
        id.includes('place') ||
        src === 'place';
      if (paint['text-color'] !== undefined || layer.layout?.['text-field']) {
        paint['text-color'] = isMajor ? p.label : p.labelMuted;
        paint['text-halo-color'] = p.labelHalo;
        paint['text-halo-width'] = paint['text-halo-width'] ?? 1.25;
      }
      if (theme === 'grayscale' && paint['icon-opacity'] === undefined) {
        paint['icon-opacity'] = 0.72;
      }
      return { ...layer, paint };
    }

    return layer;
  });

  style.sky = getSkySpec(theme);
  return style;
}

function getSkySpec(theme: MapTheme) {
  return theme === 'grayscale'
    ? {
        'sky-color': '#020204',
        'sky-horizon-blend': 0.35,
        'horizon-color': '#555d68',
        'fog-color': '#414752',
        'fog-ground-blend': 0.35,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.9, 8, 0.25, 11, 0],
      }
    : {
        'sky-color': '#02040a',
        'sky-horizon-blend': 0.4,
        'horizon-color': '#1e4a92',
        'fog-color': '#234a85',
        'fog-ground-blend': 0.35,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.9, 8, 0.25, 11, 0],
      };
}

function getUserInitials(email?: string): string {
  if (!email) return 'GC';
  const local = email.split('@')[0] || 'GC';
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return local.slice(0, 2).toUpperCase();
}

function TurfThumb({ turf }: { turf: Turf }) {
  const [broken, setBroken] = useState(false);
  if (turf.image_url && !broken) {
    return (
      <img
        src={turf.image_url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="w-[52px] h-[52px] rounded-[12px] object-cover flex-shrink-0 border border-white/15"
      />
    );
  }
  return (
    <span className="w-[52px] h-[52px] rounded-[12px] flex-shrink-0 grid place-items-center border border-white/15 bg-white/[0.06]">
      <span className="font-gc-display text-[20px] text-[#7fb2ff]">
        {(turf.name || 'T').trim().charAt(0).toUpperCase()}
      </span>
    </span>
  );
}

export default function TurfMap({ turfs, turfKings = [] }: { turfs: Turf[]; turfKings?: TurfKingInfo[] }) {
  const user = useAuthStore((s) => s.user);
  const userInitials = useMemo(() => getUserInitials(user?.email), [user?.email]);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<{ id: string; marker: maplibregl.Marker; el: HTMLElement }[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const loadedRef = useRef(false);
  const themeSeqRef = useRef(0);
  const pendingUserRef = useRef<{ lat: number; lng: number } | null>(null);
  const isLowEndRef = useRef(false);
  if (typeof window !== 'undefined' && !isLowEndRef.current) {
    isLowEndRef.current = detectLowEndDevice();
  }

  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<'locating' | 'ok' | 'denied'>('locating');
  const [selected, setSelected] = useState<Turf | null>(null);
  const [radiusKm, setRadiusKm] = useState(15);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving-car');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeInfo, setRouteInfo] = useState<{ dist: string; time: string; mode: TravelMode; coords?: [number, number][] } | null>(null);
  const [routeError, setRouteError] = useState(false);
  const [mapReady, setMapReady] = useState(0);
  const [styleError, setStyleError] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [booted, setBooted] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [isGlobeView, setIsGlobeView] = useState(true);
  const [mapTheme, setMapTheme] = useState<MapTheme>(() => {
    if (typeof window === 'undefined') return 'apple-dark';
    try {
      const saved = localStorage.getItem(THEME_STORAGE);
      return saved === 'grayscale' ? 'grayscale' : 'apple-dark';
    } catch {
      return 'apple-dark';
    }
  });

  const userPosRef = useRef(userPos);
  userPosRef.current = userPos;
  const radiusRef = useRef(radiusKm);
  radiusRef.current = radiusKm;
  const routeRef = useRef(routeInfo);
  routeRef.current = routeInfo;
  const themeRef = useRef(mapTheme);
  themeRef.current = mapTheme;

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) setPanelOpen(true);
  }, []);

  const sortedTurfs = useMemo(() => {
    return userPos
      ? [...turfs].sort(
          (a, b) =>
            haversineKm(userPos.lat, userPos.lng, a.lat, a.lng) -
            haversineKm(userPos.lat, userPos.lng, b.lat, b.lng),
        )
      : turfs;
  }, [turfs, userPos]);

  const nearbyTurfs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byRadius = userPos
      ? sortedTurfs.filter((t) => haversineKm(userPos.lat, userPos.lng, t.lat, t.lng) <= radiusKm)
      : sortedTurfs;
    if (!q) return byRadius;
    return byRadius.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.address.toLowerCase().includes(q) ||
        (t.city || '').toLowerCase().includes(q),
    );
  }, [sortedTurfs, userPos, radiusKm, searchQuery]);

  const syncUserRadarLayer = useCallback((map: maplibregl.Map, lat: number, lng: number, radKm: number) => {
    try {
      if (!loadedRef.current || !map.isStyleLoaded()) return;
      const ring = {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Polygon' as const, coordinates: [circlePolygon(lat, lng, radKm, isLowEndRef.current ? 32 : 48)] },
      };
      const accent = themeRef.current === 'grayscale' ? '#aeb8c6' : '#2b8cf8';
      const src = map.getSource('radar') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(ring);
      } else {
        map.addSource('radar', { type: 'geojson', data: ring });
        map.addLayer({
          id: 'radar-fill',
          type: 'fill',
          source: 'radar',
          paint: { 'fill-color': accent, 'fill-opacity': 0.08 },
        });
        map.addLayer({
          id: 'radar-line',
          type: 'line',
          source: 'radar',
          paint: { 'line-color': accent, 'line-width': 1.5, 'line-dasharray': [3, 3], 'line-opacity': 0.65 },
        });
      }
    } catch {
      /* style transitioning during rapid zoom/theme switch */
    }
  }, []);

  const syncRouteLayer = useCallback((map: maplibregl.Map, info: typeof routeInfo) => {
    if (!info?.coords?.length) return;
    try {
      if (!loadedRef.current || !map.isStyleLoaded()) return;
      const modeInfo = MODES.find((m) => m.key === info.mode)!;
      const line = {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: info.coords.map(([lat, lng]) => [lng, lat]) },
      };
      const src = map.getSource('route') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(line);
        if (map.getLayer('route-line')) {
          map.setPaintProperty('route-line', 'line-color', modeInfo.color);
        }
      } else {
        map.addSource('route', { type: 'geojson', data: line });
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route',
          paint: { 'line-color': modeInfo.color, 'line-width': 5, 'line-opacity': 0.9 },
        });
      }
    } catch {
      /* style transitioning */
    }
  }, []);

  const placeUser = useCallback(
    (lat: number, lng: number, fly = true) => {
      const map = mapInstanceRef.current;
      if (!map || !loadedRef.current) {
        pendingUserRef.current = { lat, lng };
        return;
      }
      if (userMarkerRef.current) userMarkerRef.current.remove();
      const el = document.createElement('div');
      el.className = 'gc-apple-user-puck';
      const halo = document.createElement('span');
      halo.className = 'gc-apple-user-halo';
      const dot = document.createElement('span');
      dot.className = 'gc-apple-user-dot';
      el.appendChild(halo);
      el.appendChild(dot);
      userMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
      syncUserRadarLayer(map, lat, lng, radiusRef.current);
      if (fly) {
        setIsGlobeView(false);
        map.flyTo({ center: [lng, lat], zoom: 12.6, duration: isLowEndRef.current ? 450 : 900 });
      }
    },
    [syncUserRadarLayer],
  );

  function locate() {
    if (!navigator.geolocation) {
      setLocState('denied');
      return;
    }
    setLocState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocState('ok');
        placeUser(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => setLocState('denied'),
      { timeout: 10000 },
    );
  }

  function toggleGlobeOverview() {
    const map = mapInstanceRef.current;
    if (!map) return;
    setStyleMenuOpen(false);
    if (isGlobeView) {
      const target = userPos ? [userPos.lng, userPos.lat] : selected ? [selected.lng, selected.lat] : [72.8777, 19.076];
      setIsGlobeView(false);
      map.flyTo({ center: target as [number, number], zoom: 12.2, duration: 1000 });
    } else {
      const center = userPos ? [userPos.lng, userPos.lat] : [72.8777, 20.5937];
      setIsGlobeView(true);
      map.flyTo({ center: center as [number, number], zoom: 2.35, pitch: 0, bearing: 0, duration: 1000 });
    }
  }

  async function switchMapTheme(nextTheme: MapTheme) {
    setMapTheme(nextTheme);
    setStyleMenuOpen(false);
    try {
      localStorage.setItem(THEME_STORAGE, nextTheme);
    } catch {
      /* ignore */
    }
    const map = mapInstanceRef.current;
    if (!map) return;
    const seq = ++themeSeqRef.current;
    try {
      const raw = await fetchRawLibertyStyle();
      if (seq !== themeSeqRef.current || mapInstanceRef.current !== map) return;
      const themed = applyAppleMapTheme(raw, nextTheme, isLowEndRef.current);
      loadedRef.current = false;
      map.once('style.load', () => {
        if (seq !== themeSeqRef.current || mapInstanceRef.current !== map) return;
        loadedRef.current = true;
        try {
          map.setSky(getSkySpec(nextTheme) as any);
        } catch {
          /* sky already embedded in style */
        }
        if (userPosRef.current) {
          syncUserRadarLayer(map, userPosRef.current.lat, userPosRef.current.lng, radiusRef.current);
        }
        if (routeRef.current) {
          syncRouteLayer(map, routeRef.current);
        }
      });
      map.setStyle(themed);
    } catch (e) {
      console.error('[maplibre] theme switch failed', e);
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined' || !mapRef.current) return;
    if (mapInstanceRef.current) return;
    let destroyed = false;
    let localMap: maplibregl.Map | null = null;
    let resizeTimer: number | null = null;
    let ro: ResizeObserver | null = null;

    (async () => {
      try {
        const lowEnd = isLowEndRef.current;
        const raw = await fetchRawLibertyStyle();
        const style = applyAppleMapTheme(raw, themeRef.current, lowEnd);
        if (destroyed || !mapRef.current || mapInstanceRef.current) return;

        const map = new maplibregl.Map({
          container: mapRef.current,
          style,
          center: [76.5, 20.5937],
          zoom: 2.4,
          minZoom: 1.4,
          maxZoom: lowEnd ? 17 : 18,
          maxPitch: lowEnd ? 35 : 60,
          renderWorldCopies: false,
          pixelRatio: lowEnd ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
          maxTileCacheSize: lowEnd ? 20 : 48,
          attributionControl: false,
          fadeDuration: 0,
          canvasContextAttributes: {
            antialias: !lowEnd,
            powerPreference: lowEnd ? 'low-power' : 'default',
            preserveDrawingBuffer: false,
          },
        });
        localMap = map;
        mapInstanceRef.current = map;
        map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');

        const canvasEl = map.getCanvas();
        const onContextLost = (ev: Event) => {
          ev.preventDefault();
          if (!destroyed) setContextLost(true);
        };
        const onContextRestored = () => {
          if (!destroyed) setContextLost(false);
        };
        canvasEl?.addEventListener('webglcontextlost', onContextLost);
        canvasEl?.addEventListener('webglcontextrestored', onContextRestored);

        map.on('error', (e) => {
          const msg = (e as any)?.error?.message || String(e || '');
          // Ignore aborted/cancelled tile fetches during rapid zooming or panning
          if (/abort|cancel|signal|ERR_ABORTED/i.test(msg)) return;
          if (!loadedRef.current && /style|failed to fetch|http [45]/i.test(msg)) {
            setStyleError(true);
          }
          console.warn('[maplibre]', msg);
        });

        map.on('zoomend', () => {
          const next = map.getZoom() < 5.5;
          setIsGlobeView((prev) => (prev === next ? prev : next));
        });

        map.on('load', () => {
          if (destroyed) return;
          loadedRef.current = true;
          setBooted(true);
          try {
            map.setSky(getSkySpec(themeRef.current) as any);
          } catch {
            /* sky already embedded in style */
          }
          const p = pendingUserRef.current;
          if (p) {
            pendingUserRef.current = null;
            placeUser(p.lat, p.lng, true);
          }
        });

        if (typeof ResizeObserver !== 'undefined' && mapRef.current) {
          ro = new ResizeObserver(() => {
            if (!destroyed) map.resize();
          });
          ro.observe(mapRef.current);
        }

        resizeTimer = window.setTimeout(() => {
          if (!destroyed) map.resize();
        }, 200);
        setMapReady((n) => n + 1);
      } catch (err) {
        console.error('[maplibre] init failed', err);
        if (!destroyed) setStyleError(true);
      }
    })();

    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        if (destroyed) return;
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocState('ok');
        placeUser(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {
        if (!destroyed) setLocState('denied');
      },
      { timeout: 10000 },
    );

    return () => {
      destroyed = true;
      loadedRef.current = false;
      ro?.disconnect();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      pinsRef.current.forEach((p) => p.marker.remove());
      pinsRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      localMap?.remove();
      if (mapInstanceRef.current === localMap) mapInstanceRef.current = null;
    };
  }, [placeUser]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !loadedRef.current || !userPos) return;
    try {
      const src = map.getSource('radar') as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      src.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [circlePolygon(userPos.lat, userPos.lng, radiusKm, isLowEndRef.current ? 32 : 48)] },
      });
    } catch {
      /* style transitioning */
    }
  }, [radiusKm, userPos]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !turfs.length) return;
    const MAX_DOM_MARKERS = 180;

    const renderVisiblePins = () => {
      let visible = turfs;
      if (turfs.length > MAX_DOM_MARKERS) {
        try {
          const b = map.getBounds();
          const c = map.getCenter();
          const inView = turfs.filter(
            (t) =>
              t.lat >= b.getSouth() &&
              t.lat <= b.getNorth() &&
              t.lng >= b.getWest() &&
              t.lng <= b.getEast()
          );
          const pool = inView.length > 0 ? inView : turfs;
          visible = [...pool]
            .sort(
              (a, b2) =>
                (a.lat - c.lat) ** 2 +
                (a.lng - c.lng) ** 2 -
                ((b2.lat - c.lat) ** 2 + (b2.lng - c.lng) ** 2)
            )
            .slice(0, MAX_DOM_MARKERS);
          if (selected && !visible.some((t) => t.id === selected.id)) {
            visible.push(selected);
          }
        } catch {
          visible = turfs.slice(0, MAX_DOM_MARKERS);
        }
      }

      pinsRef.current.forEach((p) => p.marker.remove());
      pinsRef.current = [];
      visible.forEach((turf) => {
        const el = document.createElement('div');
        const pin = document.createElement('div');
        pin.className = 'gc-apple-pin';
        const label = document.createElement('i');
        label.textContent = (turf.name || 'T').trim().charAt(0).toUpperCase();
        pin.appendChild(label);
        el.appendChild(pin);
        el.addEventListener('click', () => {
          setSelected(turf);
          setPanelOpen(true);
          mapInstanceRef.current?.flyTo({ center: [turf.lng, turf.lat], zoom: 14.5, duration: 750 });
        });
        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([turf.lng, turf.lat]).addTo(map);
        pinsRef.current.push({ id: turf.id, marker, el });
      });
      pinsRef.current.forEach((p) =>
        p.el.querySelector('.gc-apple-pin')?.classList.toggle('is-on', selected?.id === p.id),
      );
    };

    renderVisiblePins();
    if (turfs.length > MAX_DOM_MARKERS) {
      map.on('moveend', renderVisiblePins);
      return () => {
        map.off('moveend', renderVisiblePins);
      };
    }
  }, [turfs, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    pinsRef.current.forEach(({ id, el }) =>
      el.querySelector('.gc-apple-pin')?.classList.toggle('is-on', selected?.id === id),
    );
  }, [selected]);

  async function showRoute(turf: Turf) {
    if (!userPos || !mapInstanceRef.current || !loadedRef.current) return;
    const ORS_KEY = process.env.NEXT_PUBLIC_ORS_KEY;
    setLoadingRoute(true);
    setRouteInfo(null);
    setRouteError(false);
    try {
      const map = mapInstanceRef.current;
      let coords: [number, number][] = [];
      let duration = 0;
      let distance = 0;
      if (ORS_KEY) {
        const res = await fetch(
          `https://api.openrouteservice.org/v2/directions/${travelMode}?api_key=${ORS_KEY}&start=${userPos.lng},${userPos.lat}&end=${turf.lng},${turf.lat}`,
        );
        const data = await res.json();
        const route = data.features?.[0];
        if (route) {
          coords = route.geometry.coordinates.map(([lng, lat]: number[]) => [lat, lng] as [number, number]);
          duration = route.properties.summary.duration;
          distance = route.properties.summary.distance;
        }
      } else {
        const osrmMode =
          travelMode === 'foot-walking' ? 'foot' : travelMode === 'cycling-regular' ? 'bike' : 'driving';
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/${osrmMode}/${userPos.lng},${userPos.lat};${turf.lng},${turf.lat}?overview=full&geometries=geojson`,
        );
        const data = await res.json();
        const route = data.routes?.[0];
        if (route) {
          coords = route.geometry.coordinates.map(([lng, lat]: number[]) => [lat, lng] as [number, number]);
          duration = route.duration;
          distance = route.distance;
        }
      }
      if (!coords.length) {
        setRouteError(true);
        setLoadingRoute(false);
        return;
      }
      const nextRoute = {
        dist: (distance / 1000).toFixed(1),
        time: fmtDuration(duration),
        mode: travelMode,
        coords,
      };
      syncRouteLayer(map, nextRoute);
      const bounds = coords.reduce(
        (b, [lat, lng]) => b.extend([lng, lat] as [number, number]),
        new maplibregl.LngLatBounds([coords[0][1], coords[0][0]], [coords[0][1], coords[0][0]]),
      );
      map.fitBounds(bounds, { padding: 80, duration: 900 });
      setRouteInfo(nextRoute);
    } catch (e) {
      console.error(e);
      setRouteError(true);
    }
    setLoadingRoute(false);
  }

  const activeMode = MODES.find((m) => m.key === travelMode)!;

  /* Shared Apple Liquid Glass Turf Details & Controls List */
  const drawerBody = (
    <div className="flex flex-col gap-2.5">
      {/* Desktop theme pill inside sidebar (hidden on mobile where bottom-right map icon handles it) */}
      <div className="hidden lg:flex items-center gap-1.5 rounded-[14px] border border-white/10 bg-white/[0.04] p-1">
        <button
          type="button"
          onClick={() => switchMapTheme('apple-dark')}
          className={`flex-1 h-8 rounded-[10px] text-[11.5px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
            mapTheme === 'apple-dark'
              ? 'bg-white/15 text-white shadow-sm'
              : 'text-white/60 hover:text-white'
          }`}
        >
          Apple Dark
        </button>
        <button
          type="button"
          onClick={() => switchMapTheme('grayscale')}
          className={`flex-1 h-8 rounded-[10px] text-[11.5px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
            mapTheme === 'grayscale'
              ? 'bg-white/15 text-white shadow-sm'
              : 'text-white/60 hover:text-white'
          }`}
        >
          Grayscale
        </button>
        <button
          type="button"
          onClick={toggleGlobeOverview}
          className={`h-8 px-2.5 rounded-[10px] text-[11.5px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
            isGlobeView ? 'bg-[#2b8cf8]/25 text-[#8cc2ff] border border-[#2b8cf8]/40' : 'text-white/60 hover:text-white'
          }`}
        >
          Globe
        </button>
      </div>

      {/* Search Radius */}
      <div className="rounded-[14px] border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-white/75 text-[12px] font-medium">Search radius</span>
          <span className="text-[#6cb3ff] text-[12px] font-bold tabular-nums">{radiusKm} km</span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          value={radiusKm}
          onChange={(e) => setRadiusKm(+e.target.value)}
          aria-label="Search radius in kilometres"
          className="w-full mt-1.5 accent-[#2b8cf8] cursor-pointer"
        />
        <p className="text-white/50 text-[11px] mt-1">
          {userPos ? (
            <>
              {nearbyTurfs.length} turf{nearbyTurfs.length !== 1 ? 's' : ''} within range
            </>
          ) : (
            <>Turn on location to sort by distance</>
          )}
        </p>
      </div>

      {/* Travel Mode */}
      <div className="rounded-[14px] border border-white/10 bg-white/[0.04] p-1">
        <div className="grid grid-cols-3 gap-1">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setTravelMode(m.key)}
              aria-pressed={travelMode === m.key}
              className="flex flex-col items-center gap-1 py-2 rounded-[10px] transition-all text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              style={
                travelMode === m.key
                  ? { background: `${m.color}24`, color: '#ffffff', border: `1px solid ${m.color}66` }
                  : { color: 'rgba(255,255,255,0.55)', border: '1px solid transparent' }
              }
            >
              <span style={{ color: travelMode === m.key ? m.color : 'rgba(255,255,255,0.55)' }} dangerouslySetInnerHTML={{ __html: m.svg }} />
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Route ETA Banner */}
      {routeInfo &&
        (() => {
          const m = MODES.find((x) => x.key === routeInfo.mode)!;
          return (
            <div className="rounded-[14px] border border-white/15 bg-white/[0.06] px-3.5 py-2.5 flex items-center gap-3">
              <div
                className="w-8 h-8 rounded-[10px] grid place-items-center flex-shrink-0"
                style={{ background: `${m.color}26` }}
              >
                <span style={{ color: m.color }} dangerouslySetInnerHTML={{ __html: m.svg }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-[13.5px] font-bold tabular-nums">{routeInfo.time}</p>
                <p className="text-white/60 text-[11.5px] tabular-nums">
                  {routeInfo.dist} km · {m.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const map = mapInstanceRef.current;
                  if (map?.getLayer('route-line')) map.removeLayer('route-line');
                  if (map?.getSource('route')) map.removeSource('route');
                  setRouteInfo(null);
                }}
                aria-label="Clear route"
                className="text-white/55 hover:text-white transition-colors p-1.5 cursor-pointer"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          );
        })()}

      {routeError && (
        <div className="rounded-[14px] px-3.5 py-2.5 flex items-center gap-2 bg-red-500/15 border border-red-400/30">
          <p className="text-[11.5px] text-white/85 flex-1">Couldn&rsquo;t find a route right now — try again.</p>
          <button
            type="button"
            onClick={() => setRouteError(false)}
            aria-label="Dismiss"
            className="text-white/60 hover:text-white p-1"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {locState === 'locating' && (
        <div className="rounded-[14px] border border-white/10 bg-white/[0.04] p-3 flex items-center gap-2.5">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#6cb3ff"
            strokeWidth="2"
            className="animate-spin flex-shrink-0"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          <p className="text-white/75 text-xs">Locating your position…</p>
        </div>
      )}

      {locState === 'denied' && (
        <div className="rounded-[14px] border border-white/12 bg-white/[0.05] p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-white text-xs font-semibold">Location is off</p>
            <p className="text-white/55 text-[11px] truncate">Enable GPS to measure distance</p>
          </div>
          <button
            type="button"
            onClick={locate}
            className="shrink-0 text-[11.5px] font-semibold px-3.5 py-1.5 rounded-full bg-[#2b8cf8] text-white cursor-pointer hover:bg-[#1a7ae6] transition-colors"
          >
            Locate
          </button>
        </div>
      )}

      {/* Turf Cards */}
      {nearbyTurfs.length === 0 && locState !== 'locating' ? (
        <div className="rounded-[14px] border border-white/10 bg-white/[0.04] p-5 flex flex-col items-center gap-1.5 text-center">
          <p className="text-white/85 text-sm font-medium">
            No turfs {searchQuery.trim() ? `matching "${searchQuery.trim()}"` : userPos ? `within ${radiusKm} km` : 'found'}
          </p>
          <p className="text-white/50 text-xs">
            {searchQuery.trim() ? 'Try another area or clear search' : userPos ? 'Widen the radius slider above' : 'Check back soon'}
          </p>
        </div>
      ) : (
        nearbyTurfs.map((turf) => {
          const dist = userPos ? haversineKm(userPos.lat, userPos.lng, turf.lat, turf.lng).toFixed(1) : null;
          const isSel = selected?.id === turf.id;
          return (
            <div
              key={turf.id}
              onClick={() => {
                setSelected(turf);
                setIsGlobeView(false);
                mapInstanceRef.current?.flyTo({ center: [turf.lng, turf.lat], zoom: 14.8, duration: 800 });
              }}
              className="rounded-[15px] cursor-pointer transition-all"
              style={{
                background: isSel ? 'rgba(43, 140, 248, 0.16)' : 'rgba(255, 255, 255, 0.045)',
                border: `1px solid ${isSel ? 'rgba(92, 168, 255, 0.6)' : 'rgba(255, 255, 255, 0.09)'}`,
              }}
            >
              <div className="p-3 flex flex-col gap-2">
                <div className="flex items-start gap-3">
                  <TurfThumb turf={turf} />
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-semibold text-[13.5px] leading-snug truncate">{turf.name}</p>
                    <p className="text-white/55 text-[11.5px] mt-0.5 truncate">{turf.address}</p>
                    {dist && <p className="text-[#6cb3ff] text-[11px] font-semibold tabular-nums mt-0.5">{dist} km away</p>}
                    {(() => {
                      const king = matchTurfKing(turf, turfKings);
                      if (!king) return null;
                      return (
                        <p className="text-[#f3c53a] text-[11px] font-semibold mt-0.5 truncate">
                          King: {king.kingTeam} · {king.wins} win{king.wins === 1 ? '' : 's'}
                        </p>
                      );
                    })()}
                  </div>
                </div>

                {(turf.price_per_hour > 0 || turf.opening_time) && (
                  <div className="flex items-center gap-3 text-[11px] text-white/70">
                    {turf.price_per_hour > 0 && <span className="tabular-nums font-medium">₹{turf.price_per_hour}/hr</span>}
                    {turf.opening_time && (
                      <span className="tabular-nums">
                        {turf.opening_time}–{turf.closing_time}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex gap-2 pt-0.5">
                  {userPos && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(turf);
                        showRoute(turf);
                      }}
                      disabled={loadingRoute}
                      className="flex-1 min-h-[36px] flex items-center justify-center gap-1.5 py-1.5 rounded-[11px] text-xs font-semibold transition-all disabled:opacity-40 cursor-pointer"
                      style={{
                        background: 'rgba(43, 140, 248, 0.22)',
                        color: '#9ecbff',
                        border: '1px solid rgba(43, 140, 248, 0.42)',
                      }}
                    >
                      {loadingRoute ? 'Finding…' : `Directions (${activeMode.label})`}
                    </button>
                  )}
                  {turf.phone && (
                    <a
                      href={`tel:${turf.phone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="min-h-[36px] flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-[11px] text-xs font-semibold bg-white/[0.08] text-white/85 border border-white/12 hover:bg-white/[0.14] transition-all"
                    >
                      Call
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <>
      <style>{`
  .maplibregl-ctrl-attrib {
    background: rgba(12, 16, 24, 0.82) !important;
    color: rgba(255, 255, 255, 0.68) !important;
    border-radius: 999px !important;
    font-size: 10px !important;
    padding: 2px 8px !important;
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    margin: 12px !important;
    max-width: calc(100vw - 170px) !important;
  }
  @media (min-width: 1024px) {
    .maplibregl-ctrl-attrib {
      background: rgba(12, 16, 24, 0.65) !important;
      backdrop-filter: blur(12px) !important;
      max-width: 340px !important;
    }
  }
  .maplibregl-ctrl-attrib a { color: rgba(255, 255, 255, 0.78) !important; }

  /* Apple Maps glowing user location puck */
  .gc-apple-user-puck {
    position: relative;
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
  }
  .gc-apple-user-halo {
    position: absolute;
    inset: -8px;
    border-radius: 9999px;
    background: radial-gradient(circle, rgba(35, 138, 255, 0.5) 0%, rgba(35, 138, 255, 0) 70%);
    pointer-events: none;
  }
  .gc-apple-user-dot {
    width: 17px;
    height: 17px;
    border-radius: 9999px;
    background: #1d85ff;
    border: 3px solid #ffffff;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45), 0 0 0 2px rgba(29, 133, 255, 0.25);
  }

  /* Sleek Apple Maps turf pin */
  .gc-apple-pin {
    width: 30px;
    height: 30px;
    border-radius: 50% 50% 50% 5px;
    transform: rotate(-45deg);
    background: linear-gradient(145deg, #f05a42 0%, #c83324 100%);
    border: 2px solid #ffffff;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.48);
    cursor: pointer;
    transition: transform 0.16s ease, box-shadow 0.16s ease;
  }
  .gc-apple-pin i {
    transform: rotate(45deg);
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    font-style: normal;
    font-family: var(--font-gc-display), Barlow Condensed, sans-serif;
    font-weight: 700;
    font-size: 12px;
    color: #ffffff;
  }
  .gc-apple-pin.is-on {
    background: linear-gradient(145deg, #2b8cf8 0%, #1468cc 100%);
    transform: rotate(-45deg) scale(1.16);
    box-shadow: 0 0 0 4px rgba(43, 140, 248, 0.35), 0 6px 16px rgba(0, 0, 0, 0.55);
  }

  /* Solid crisp panel on phones/tablets so WebGL globe stays smooth without GPU blur stalls */
  .gc-apple-glass {
    background: rgba(14, 20, 32, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  }
  @media (min-width: 1024px) {
    .gc-apple-glass {
      background: rgba(16, 22, 33, 0.72);
      backdrop-filter: blur(22px) saturate(155%);
      -webkit-backdrop-filter: blur(22px) saturate(155%);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.16);
    }
  }

  .turf-panel::-webkit-scrollbar { width: 4px; }
  .turf-panel::-webkit-scrollbar-track { background: transparent; }
  .turf-panel::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.18); border-radius: 4px; }
      `}</style>

      <div className="relative h-full w-full overflow-hidden bg-[#02040a]">
        {/* Full-bleed Map / 3D Globe */}
        <div ref={mapRef} className="h-full w-full" />

        {/* Boot loader */}
        {!booted && !styleError && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-[#04070e]">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-white/15 border-t-[#2b8cf8] rounded-full animate-spin" />
              <p className="text-white/70 text-xs tracking-wide">Loading 3D globe…</p>
            </div>
          </div>
        )}

        {/* WebGL context lost / low-memory recovery */}
        {contextLost && (
          <div className="absolute inset-0 z-50 grid place-items-center bg-[#04070e]/95 px-6 text-center">
            <div className="flex flex-col items-center gap-3 max-w-xs">
              <p className="text-white text-sm font-semibold">Graphics paused on this device</p>
              <p className="text-white/60 text-xs">Tap reload to restore the 3D turf globe.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[40px] px-5 rounded-full bg-[#2b8cf8] text-white text-xs font-bold cursor-pointer"
              >
                Reload Globe
              </button>
            </div>
          </div>
        )}

        {/* Style failure fallback */}
        {styleError && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-[#04070e]">
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <p className="text-white/80 text-sm">Map couldn&rsquo;t load — check your connection.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="text-[#6cb3ff] text-xs border border-white/20 px-4 py-1.5 rounded-full hover:bg-white/10 transition-all cursor-pointer"
              >
                Reload
              </button>
            </div>
          </div>
        )}

        {/* ── TOP-LEFT STATUS PILL ── */}
        <button
          type="button"
          onClick={() => setPanelOpen((o) => !o)}
          aria-label={panelOpen ? 'Hide turf explorer' : 'Open turf explorer'}
          aria-expanded={panelOpen}
          className="gc-apple-glass absolute top-3 left-3 sm:top-4 sm:left-4 z-30 h-10 max-w-[165px] px-3 rounded-full flex items-center gap-2 text-white/95 hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: mapTheme === 'grayscale' ? '#d1d5db' : '#2fd18c' }}
          />
          <span className="text-[12.5px] font-semibold tabular-nums whitespace-nowrap">
            {nearbyTurfs.length} Turfs
          </span>
          <span className="text-white/40 text-xs" aria-hidden="true">·</span>
          <span className="text-[11.5px] text-white/70 font-medium tabular-nums whitespace-nowrap">
            {mapTheme === 'grayscale' ? 'Grayscale' : `${radiusKm} km`}
          </span>
        </button>

        {/* ── DESKTOP APPLE MAPS WEB FLOATING LEFT SIDEBAR ── */}
        <aside
          aria-label="Turf directory"
          className={`hidden lg:flex flex-col absolute z-20 left-4 top-[64px] bottom-4 w-[352px] transition-all duration-300 ${
            panelOpen ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-4 pointer-events-none'
          }`}
        >
          <div className="gc-apple-glass turf-panel rounded-[24px] h-full overflow-y-auto p-3 flex flex-col gap-3">
            {/* Sidebar Integrated Apple Search Input */}
            <div className="flex items-center gap-2">
              <div className="flex-1 h-[42px] rounded-full bg-white/[0.08] border border-white/12 px-3.5 flex items-center gap-2 focus-within:border-[#6cb3ff]/60 transition-colors">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.58)" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="20" y1="20" x2="16.2" y2="16.2" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search turfs or area"
                  className="w-full bg-transparent text-[13px] text-white placeholder:text-white/50 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="text-white/50 hover:text-white p-1 cursor-pointer"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                )}
              </div>
              <span
                className="w-[42px] h-[42px] rounded-full bg-gradient-to-b from-[#6c7d9c]/75 to-[#44516b]/85 border border-white/25 text-white font-semibold text-[13px] grid place-items-center shrink-0 select-none"
                title={user?.email || 'GullyCast'}
              >
                {userInitials}
              </span>
            </div>

            {drawerBody}
          </div>
        </aside>

        {/* ── MOBILE & TABLET SLIDE-UP SHEET (sits cleanly above search bar & floating dock) ── */}
        <div
          className={`lg:hidden absolute z-30 left-3 right-3 bottom-[calc(158px+env(safe-area-inset-bottom,0px))] max-h-[calc(100%-222px-env(safe-area-inset-bottom,0px))] transition-all duration-200 flex flex-col ${
            panelOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          <div className="gc-apple-glass turf-panel rounded-[22px] max-h-full overflow-y-auto px-3 pb-3 pt-2 flex flex-col gap-2.5">
            {/* Sheet grab handle + header */}
            <div className="flex items-center justify-between px-1 pb-1 sticky top-0 bg-[#0e1420]/95 z-10 -mx-1 px-2 pt-1 rounded-t-[18px]">
              <span className="text-[12px] font-semibold text-white/80">
                {nearbyTurfs.length} nearby {nearbyTurfs.length === 1 ? 'turf' : 'turfs'}
              </span>
              <div className="w-8 h-1 rounded-full bg-white/30" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Close turf list"
                className="w-8 h-8 rounded-full grid place-items-center text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            {drawerBody}
          </div>
        </div>

        {/* ── BOTTOM-RIGHT STACKED CONTROLS (hidden on mobile when sheet is open to prevent overlap) ── */}
        <div
          className={`absolute right-3 sm:right-4 bottom-[calc(158px+env(safe-area-inset-bottom,0px))] lg:bottom-6 z-20 flex flex-col items-end gap-2.5 transition-opacity duration-150 ${
            panelOpen ? 'opacity-0 pointer-events-none lg:opacity-100 lg:pointer-events-auto' : 'opacity-100'
          }`}
        >
          {/* Style Popover */}
          {styleMenuOpen && (
            <div className="gc-apple-glass rounded-[18px] p-2 w-[174px] flex flex-col gap-1 animate-fade-in">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/45 px-2 pt-1 pb-0.5">
                Map Style
              </p>
              <button
                type="button"
                onClick={() => switchMapTheme('apple-dark')}
                className={`h-9 px-2.5 rounded-[11px] flex items-center justify-between text-[12.5px] font-medium cursor-pointer transition-colors ${
                  mapTheme === 'apple-dark' ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10'
                }`}
              >
                <span>Apple Dark</span>
                <span className="w-3 h-3 rounded-full bg-[#0c594c] border border-[#102472] ring-1 ring-white/30" />
              </button>
              <button
                type="button"
                onClick={() => switchMapTheme('grayscale')}
                className={`h-9 px-2.5 rounded-[11px] flex items-center justify-between text-[12.5px] font-medium cursor-pointer transition-colors ${
                  mapTheme === 'grayscale' ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10'
                }`}
              >
                <span>Grayscale</span>
                <span className="w-3 h-3 rounded-full bg-[#6b727e] ring-1 ring-white/30" />
              </button>
              <div className="my-0.5 border-t border-white/10" />
              <button
                type="button"
                onClick={toggleGlobeOverview}
                className="h-9 px-2.5 rounded-[11px] flex items-center justify-between text-[12.5px] font-medium text-white/85 hover:bg-white/10 cursor-pointer transition-colors"
              >
                <span>{isGlobeView ? 'Street View' : '3D Globe'}</span>
                <span className="text-[11px] text-[#6cb3ff] font-semibold">{isGlobeView ? 'Zoom' : 'Space'}</span>
              </button>
            </div>
          )}

          {/* Zoom +/- liquid glass capsule on desktop */}
          <div className="hidden lg:flex flex-col gc-apple-glass rounded-full overflow-hidden">
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomIn({ duration: 260 })}
              aria-label="Zoom in"
              className="w-[44px] h-[42px] grid place-items-center text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <div className="h-[1px] bg-white/12 mx-2.5" />
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomOut({ duration: 260 })}
              aria-label="Zoom out"
              className="w-[44px] h-[42px] grid place-items-center text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>

          {/* Primary Apple Maps Vertical Capsule: Map Style + Locate Me */}
          <div className="gc-apple-glass rounded-full overflow-hidden flex flex-col">
            <button
              type="button"
              onClick={() => setStyleMenuOpen((o) => !o)}
              aria-label="Map layers and grayscale mode"
              aria-expanded={styleMenuOpen}
              className={`w-[46px] h-[46px] grid place-items-center transition-colors cursor-pointer ${
                styleMenuOpen ? 'text-[#6cb3ff] bg-white/10' : 'text-white/90 hover:text-white hover:bg-white/10'
              }`}
            >
              {/* Folded map icon matching screenshot */}
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M9 4.2 3.6 6.4A1 1 0 0 0 3 7.3v12.1a.6.6 0 0 0 .83.55L9 17.8l6 2.2 5.4-2.16a1 1 0 0 0 .6-.92V4.82a.6.6 0 0 0-.82-.56L15 6.3 9 4.2Zm1 1.98 4 1.46v10.58l-4-1.46V6.18Z" />
              </svg>
            </button>
            <div className="h-[1px] bg-white/12 mx-2.5" />
            <button
              type="button"
              onClick={locate}
              aria-label="Locate my position"
              className={`w-[46px] h-[46px] grid place-items-center transition-colors cursor-pointer ${
                locState === 'ok' && !isGlobeView
                  ? 'text-[#6cb3ff]'
                  : 'text-white/90 hover:text-white hover:bg-white/10'
              }`}
            >
              {/* Navigation arrow icon matching screenshot */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="3 11 22 2 13 21 11 13 3 11" />
              </svg>
            </button>
          </div>
        </div>

        {/* ── MOBILE & TABLET BOTTOM SEARCH BAR (floats cleanly above the mobile dock) ── */}
        <div className="lg:hidden absolute bottom-[calc(90px+env(safe-area-inset-bottom,0px))] left-3 right-3 z-30">
          <div className="gc-apple-glass rounded-[30px] p-1.5 flex items-center gap-2 max-w-[560px] mx-auto">
            <div className="flex-1 h-[44px] rounded-full bg-white/[0.08] border border-white/10 px-3.5 flex items-center gap-2.5">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.62)" strokeWidth="2.2" className="shrink-0">
                <circle cx="11" cy="11" r="7" />
                <line x1="20" y1="20" x2="16.2" y2="16.2" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setPanelOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!panelOpen) setPanelOpen(true);
                }}
                placeholder="Search turfs"
                aria-label="Search turfs or area"
                className="w-full bg-transparent text-[14px] text-white placeholder:text-white/55 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-full grid place-items-center text-white/65 hover:text-white cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMapTheme(mapTheme === 'apple-dark' ? 'grayscale' : 'apple-dark')}
                  aria-label={mapTheme === 'grayscale' ? 'Switch to Apple Dark map' : 'Switch to Grayscale map'}
                  title={mapTheme === 'grayscale' ? 'Apple Dark' : 'Grayscale'}
                  className="w-8 h-8 rounded-full grid place-items-center text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 3a9 9 0 0 0 0 18V3z" fill="currentColor" />
                  </svg>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              aria-label={panelOpen ? 'Hide turf list' : 'Show turf list'}
              className="w-[44px] h-[44px] rounded-full bg-gradient-to-b from-[#6e7e9d]/80 to-[#47536e]/90 border border-white/25 text-white font-semibold text-[13.5px] tracking-tight grid place-items-center shrink-0 shadow-inner active:scale-95 transition-transform cursor-pointer"
            >
              {userInitials}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
