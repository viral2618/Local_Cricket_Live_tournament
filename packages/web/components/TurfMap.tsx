'use client';
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/* Turbopack rewrites import.meta.url, so maplibre can't locate its own worker
   chunk — point it at the copy in /public instead (maplibre-gl-worker.mjs
   from node_modules, kept in sync with the installed version) */
maplibregl.setWorkerUrl('/maplibre-gl-worker.js');

interface Turf {
  id: string; name: string; address: string; city: string;
  phone: string; price_per_hour: number;
  opening_time: string; closing_time: string;
  amenities: string[]; lat: number; lng: number; image_url: string;
}

type TravelMode = 'driving-car' | 'cycling-regular' | 'foot-walking';

const MODES: { key: TravelMode; label: string; color: string; svg: string }[] = [
  {
    key: 'driving-car', label: 'Drive', color: '#4f8a5b',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v9a2 2 0 0 1-2 2h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`,
  },
  {
    key: 'cycling-regular', label: 'Bike', color: '#d9a441',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V11l-3-3 3-3h4l2 4"/></svg>`,
  },
  {
    key: 'foot-walking', label: 'Walk', color: '#5b7c99',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="m12 10-2 5"/></svg>`,
  },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* a filled circle around the user, as a polygon — maplibre circles are
   pixel-based, so a real geographic ring needs real geometry */
function circlePolygon(lat: number, lng: number, radiusKm: number): [number, number][] {
  const pts: [number, number][] = [];
  const d = radiusKm / 6371;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= 64; i++) {
    const br = (i * 2 * Math.PI) / 64;
    const lat2 = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(br));
    const lng2 = lng + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(latRad), Math.cos(d) - Math.sin(latRad) * Math.sin(lat2));
    pts.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return pts;
}

function fmtDuration(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

/* Liberty style, fetched once and cached for a day. Projection is injected
   into the style itself so the globe is live from the very first frame —
   calling setProjection after load makes maplibre re-apply the whole style,
   which is what made the globe feel slow to form. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const STYLE_CACHE = 'gc-map-style-v1';

async function loadStyle(): Promise<any> {
  try {
    const raw = localStorage.getItem(STYLE_CACHE);
    if (raw) {
      const cached = JSON.parse(raw);
      if (cached?.gcTs && Date.now() - cached.gcTs < 864e5 && cached.style) return cached.style;
    }
  } catch { /* private mode */ }
  const res = await fetch(STYLE_URL);
  const style = await res.json();
  style.projection = { type: 'globe' };
  try {
    const serialized = JSON.stringify({ gcTs: Date.now(), style });
    if (serialized.length < 3e6) localStorage.setItem(STYLE_CACHE, serialized);
  } catch { /* quota */ }
  return style;
}

/* turf photo thumb with a warm initials fallback when the image is missing */
function TurfThumb({ turf }: { turf: Turf }) {
  const [broken, setBroken] = useState(false);
  if (turf.image_url && !broken) {
    return (
      <img
        src={turf.image_url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="w-[52px] h-[52px] rounded-[10px] object-cover flex-shrink-0 border border-[var(--gc-border)]"
      />
    );
  }
  return (
    <span
      className="w-[52px] h-[52px] rounded-[10px] flex-shrink-0 grid place-items-center border border-[var(--gc-border)]"
      style={{ background: 'var(--gc-sunken)' }}
    >
      <span className="font-gc-display text-[20px]" style={{ color: 'var(--gc-ochre)' }}>
        {(turf.name || 'T').trim().charAt(0).toUpperCase()}
      </span>
    </span>
  );
}

export default function TurfMap({ turfs }: { turfs: Turf[] }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<{ id: string; el: HTMLElement }[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  /* maplibre throws "Style is not done loading" if sources/layers are added
     before the load event — geolocation can beat the style, so queue it */
  const loadedRef = useRef(false);
  const pendingUserRef = useRef<{ lat: number; lng: number } | null>(null);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<'locating' | 'ok' | 'denied'>('locating');
  const [selected, setSelected] = useState<Turf | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving-car');
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeInfo, setRouteInfo] = useState<{ dist: string; time: string; mode: TravelMode } | null>(null);
  const [routeError, setRouteError] = useState(false);
  /* bumped once the map instance exists, so pins re-attach after StrictMode's
     double mount wipes the first one */
  const [mapReady, setMapReady] = useState(0);
  const [styleError, setStyleError] = useState(false);
  const [booted, setBooted] = useState(false);
  /* the list starts closed on phones so the map gets the whole screen */
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 640) setPanelOpen(true);
  }, []);

  const sortedTurfs = userPos
    ? [...turfs].sort((a, b) =>
      haversineKm(userPos.lat, userPos.lng, a.lat, a.lng) -
      haversineKm(userPos.lat, userPos.lng, b.lat, b.lng))
    : turfs;

  const nearbyTurfs = userPos
    ? sortedTurfs.filter(t => haversineKm(userPos.lat, userPos.lng, t.lat, t.lng) <= radiusKm)
    : sortedTurfs;

  /* the user dot + radar ring, shared by first fix and "enable location" retries */
  function placeUser(lat: number, lng: number) {
    const map = mapInstanceRef.current;
    /* no map yet (style still fetching) or style still loading — park it,
       the load handler flushes it the moment it's ready */
    if (!map || !loadedRef.current) { pendingUserRef.current = { lat, lng }; return; }
    if (userMarkerRef.current) userMarkerRef.current.remove();
    const el = document.createElement('div');
    el.innerHTML = `<div style="width:16px;height:16px;background:#5b7c99;border-radius:50%;border:2.5px solid #f3ece0;box-shadow:0 1px 6px rgba(0,0,0,.35)"></div>`;
    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([lng, lat])
      .addTo(map);
    const ring = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Polygon' as const, coordinates: [circlePolygon(lat, lng, radiusKm)] },
    };
    if (map.getSource('radar')) {
      (map.getSource('radar') as maplibregl.GeoJSONSource).setData(ring);
    } else {
      map.addSource('radar', { type: 'geojson', data: ring });
      map.addLayer({
        id: 'radar-fill', type: 'fill', source: 'radar',
        paint: { 'fill-color': '#5b7c99', 'fill-opacity': 0.08 },
      });
      map.addLayer({
        id: 'radar-line', type: 'line', source: 'radar',
        paint: { 'line-color': '#5b7c99', 'line-width': 1.5, 'line-dasharray': [2, 2] },
      });
    }
    map.flyTo({ center: [lng, lat], zoom: 13, duration: 900 });
  }

  function locate() {
    if (!navigator.geolocation) { setLocState('denied'); return; }
    setLocState('locating');
    navigator.geolocation.getCurrentPosition(
      pos => {
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocState('ok');
        placeUser(pos.coords.latitude, pos.coords.longitude);
      },
      () => setLocState('denied'),
      { timeout: 10000 },
    );
  }

  useEffect(() => {
    if (typeof window === 'undefined' || !mapRef.current) return;
    if (mapInstanceRef.current) return;
    let destroyed = false;
    let localMap: maplibregl.Map | null = null;

    (async () => {
      const style = await loadStyle();
      if (destroyed || !mapRef.current || mapInstanceRef.current) return;
      const map = new maplibregl.Map({
        container: mapRef.current,
        /* OpenFreeMap Liberty — keyless, unlimited, the closest free match to
           Apple Maps cartography (soft land, white roads, coloured parks) */
        style,
        center: [78.9629, 20.5937],
        zoom: 4.2,
        attributionControl: false,
        fadeDuration: 0,
      });
      localMap = map;
      mapInstanceRef.current = map;
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      map.addControl(new maplibregl.AttributionControl({ compact: true }));
      /* dev/test hook — lets tooling reach the map instance for zoom demos */
      (window as any).__gcmap = map;

      /* surface map failures in the dev log — silent blank maps are miserable */
      map.on('error', e => {
        const msg = (e as any)?.error?.message || String(e);
        console.error('[maplibre]', msg);
        if (/style/i.test(msg)) setStyleError(true);
      });
      map.on('load', () => {
        loadedRef.current = true;
        setBooted(true);
        /* atmosphere hangs over the globe like Apple's space backdrop */
        map.setSky({
          'sky-color': '#070b14',
          'sky-horizon-blend': 0.6,
          'horizon-color': '#28406b',
          'fog-color': '#7ea6d9',
          'fog-ground-blend': 0.6,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 1, 9, 0.4, 12, 0],
        });
        const p = pendingUserRef.current;
        if (p) { pendingUserRef.current = null; placeUser(p.lat, p.lng); }
      });
      /* container can settle after fonts/layout — re-measure once */
      setTimeout(() => map.resize(), 200);
      setMapReady(n => n + 1);
    })();

    navigator.geolocation?.getCurrentPosition(
      pos => {
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocState('ok');
        placeUser(pos.coords.latitude, pos.coords.longitude);
      },
      () => { if (!destroyed) setLocState('denied'); },
      { timeout: 10000 },
    );

    return () => {
      destroyed = true;
      localMap?.remove();
      if (mapInstanceRef.current === localMap) mapInstanceRef.current = null;
    };
  }, []); // eslint-disable-line

  /* radar ring follows the radius slider */
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !userPos || !map.getSource('radar')) return;
    (map.getSource('radar') as maplibregl.GeoJSONSource).setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [circlePolygon(userPos.lat, userPos.lng, radiusKm)] },
    });
  }, [radiusKm, userPos]);

  /* turf pins: flat teardrop with the turf's initial, one per turf */
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !turfs.length) return;
    pinsRef.current.forEach(p => p.el.remove());
    pinsRef.current = [];
    turfs.forEach(turf => {
      const el = document.createElement('div');
      el.innerHTML = `<div class="gc-pin" style="background:#c2462f"><i>${(turf.name || 'T').trim().charAt(0).toUpperCase()}</i></div>`;
      el.addEventListener('click', () => setSelected(turf));
      new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([turf.lng, turf.lat])
        .addTo(map);
      pinsRef.current.push({ id: turf.id, el });
    });
    /* re-apply the current selection to the fresh pins */
    pinsRef.current.forEach(p =>
      p.el.querySelector('.gc-pin')?.classList.toggle('is-on', selected?.id === p.id));
  }, [turfs, mapReady]); // eslint-disable-line

  /* selection sync: the chosen pin gets the brand outline, the rest go flat */
  useEffect(() => {
    pinsRef.current.forEach(({ id, el }) =>
      el.querySelector('.gc-pin')?.classList.toggle('is-on', selected?.id === id));
  }, [selected]);

  async function showRoute(turf: Turf) {
    if (!userPos || !mapInstanceRef.current) return;
    if (!loadedRef.current) return;
    const ORS_KEY = process.env.NEXT_PUBLIC_ORS_KEY;
    setLoadingRoute(true); setRouteInfo(null); setRouteError(false);
    try {
      const map = mapInstanceRef.current;
      let coords: [number, number][] = [], duration = 0, distance = 0;
      if (ORS_KEY) {
        const res = await fetch(`https://api.openrouteservice.org/v2/directions/${travelMode}?api_key=${ORS_KEY}&start=${userPos.lng},${userPos.lat}&end=${turf.lng},${turf.lat}`);
        const data = await res.json();
        const route = data.features?.[0];
        if (route) {
          coords = route.geometry.coordinates.map(([lng, lat]: number[]) => [lat, lng] as [number, number]);
          duration = route.properties.summary.duration;
          distance = route.properties.summary.distance;
        }
      } else {
        const osrmMode = travelMode === 'foot-walking' ? 'foot' : travelMode === 'cycling-regular' ? 'bike' : 'driving';
        const res = await fetch(`https://router.project-osrm.org/route/v1/${osrmMode}/${userPos.lng},${userPos.lat};${turf.lng},${turf.lat}?overview=full&geometries=geojson`);
        const data = await res.json();
        const route = data.routes?.[0];
        if (route) {
          coords = route.geometry.coordinates.map(([lng, lat]: number[]) => [lat, lng] as [number, number]);
          duration = route.duration; distance = route.distance;
        }
      }
      if (!coords.length) { setRouteError(true); setLoadingRoute(false); return; }
      const modeInfo = MODES.find(m => m.key === travelMode)!;
      const line = {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: coords.map(([lat, lng]) => [lng, lat]) },
      };
      if (map.getSource('route')) {
        (map.getSource('route') as maplibregl.GeoJSONSource).setData(line);
        map.setPaintProperty('route-line', 'line-color', modeInfo.color);
      } else {
        map.addSource('route', { type: 'geojson', data: line });
        map.addLayer({
          id: 'route-line', type: 'line', source: 'route',
          paint: { 'line-color': modeInfo.color, 'line-width': 5, 'line-opacity': 0.85 },
        });
      }
      const bounds = coords.reduce(
        (b, [lat, lng]) => b.extend([lng, lat] as [number, number]),
        new maplibregl.LngLatBounds([coords[0][1], coords[0][0]], [coords[0][1], coords[0][0]]),
      );
      map.fitBounds(bounds, { padding: 70, duration: 900 });
      setRouteInfo({ dist: (distance / 1000).toFixed(1), time: fmtDuration(duration), mode: travelMode });
    } catch (e) {
      console.error(e);
      setRouteError(true);
    }
    setLoadingRoute(false);
  }

  const activeMode = MODES.find(m => m.key === travelMode)!;

  return (
    <>
      {/* MapLibre overrides: flat controls, Apple-style attribution placement */}
      <style>{`
  .maplibregl-ctrl-group {
    border: 1px solid var(--gc-border-strong) !important;
    border-radius: 10px !important;
    overflow: hidden;
    box-shadow: none !important;
  }
  .maplibregl-ctrl-group button {
    background: var(--gc-raised) !important;
    color: var(--gc-text) !important;
    width: 38px !important; height: 38px !important;
    border-bottom: 1px solid var(--gc-border) !important;
  }
  .maplibregl-ctrl-group button:last-child { border-bottom: none !important; }
  .maplibregl-ctrl-group button:hover { background: var(--gc-sunken) !important; }
  .maplibregl-ctrl-group button + button { border-top: none !important; }
  .maplibregl-ctrl-group button span { filter: invert(0.8) sepia(0.2); }

  .maplibregl-ctrl-attrib {
    background: var(--gc-surface) !important;
    color: var(--gc-text-3) !important;
    border-top-left-radius: 8px;
    font-size: 10px !important;
    padding: 2px 6px !important;
  }
  .maplibregl-ctrl-attrib a { color: var(--gc-slate-ink) !important; }
  /* clear of the floating tab bar on phones, cosy on desktop */
  .maplibregl-ctrl-bottom-right { bottom: 96px !important; right: 12px !important; }
  @media (min-width: 1024px) { .maplibregl-ctrl-bottom-right { bottom: 12px !important; } }

  /* turf pins: flat teardrop, 1px cream ring, no glow */
  .gc-pin {
    width: 28px; height: 28px;
    border-radius: 50% 50% 50% 4px;
    transform: rotate(-45deg);
    border: 2px solid #f3ece0;
    box-shadow: 0 2px 6px rgba(0,0,0,.35);
    cursor: pointer;
  }
  .gc-pin i {
    transform: rotate(45deg);
    width: 100%; height: 100%;
    display: grid; place-items: center;
    font-style: normal;
    font-family: var(--font-gc-display), Barlow Condensed, sans-serif;
    font-weight: 700; font-size: 11px; color: #fff8f2;
  }
  .gc-pin.is-on { outline: 3px solid var(--gc-brand); outline-offset: 2px; }

  .turf-panel::-webkit-scrollbar { width: 4px; }
  .turf-panel::-webkit-scrollbar-track { background: transparent; }
  .turf-panel::-webkit-scrollbar-thumb { background: var(--gc-border-strong); border-radius: 4px; }
  .turf-panel::-webkit-scrollbar-thumb:hover { background: var(--gc-text-3); }
      `}</style>

      <div className="relative h-full">

        {/* Map — full bleed. NOTE: .maplibregl-map ships position:relative in
            its own css, which would beat an `absolute` utility class and
            collapse inset-0 to zero height — so size it with h-full instead */}
        <div ref={mapRef} className="h-full w-full" />

        {/* branded boot veil: hangs until the style+globe are live, so the
            fetch window reads as intentional instead of a broken void */}
        {!booted && !styleError && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-[var(--gc-bg)] transition-opacity duration-300">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-[var(--gc-border-strong)] border-t-[var(--gc-brand)] rounded-full animate-spin" />
              <p className="text-[var(--gc-text-3)] text-xs tracking-wide">Globe taiyar ho raha hai…</p>
            </div>
          </div>
        )}

        {/* style-level failure: say it instead of showing a void */}
        {styleError && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-[var(--gc-bg)]">
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-live)" strokeWidth="1.5"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
              <p className="text-[var(--gc-text-2)] text-sm">Map couldn&rsquo;t load — check your connection.</p>
              <button
                onClick={() => window.location.reload()}
                className="text-[var(--gc-brand)] text-xs border border-[var(--gc-border-strong)] px-4 py-1.5 rounded-full hover:bg-[var(--gc-brand-tint)] transition-all"
              >
                Reload
              </button>
            </div>
          </div>
        )}

        {/* Panel toggle — glass, always available, both breakpoints */}
        <button
          onClick={() => setPanelOpen(o => !o)}
          aria-label={panelOpen ? 'Hide turf list' : 'Show turf list'}
          aria-expanded={panelOpen}
          className="gc-glass absolute top-3 left-3 z-30 w-10 h-10 flex items-center justify-center rounded-[12px] border border-[var(--gc-glass-line)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors"
        >
          {panelOpen
            ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>}
        </button>

        {/* Turf count chip — top right, Apple-style summary pill */}
        <div className="gc-glass absolute top-3 right-3 z-30 flex items-center gap-1.5 rounded-full border border-[var(--gc-glass-line)] px-3 py-1.5 pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--gc-ochre)' }} />
          <span className="text-[11px] font-semibold text-[var(--gc-text-2)] tabular-nums">{turfs.length} Turfs</span>
        </div>

        {/* Panel — bottom sheet on phones, floating card on desktop */}
        <div
          className={`absolute z-20 transition-all duration-300
            left-3 right-3 bottom-3 max-h-[62%]
            sm:left-3 sm:right-auto sm:bottom-3 sm:top-14 sm:w-[330px] sm:max-h-[calc(100%-72px)]
            ${panelOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'}`}
        >
          <div className="gc-glass turf-panel rounded-[16px] border border-[var(--gc-glass-line)] shadow-[0_18px_50px_rgba(0,0,0,0.35)] h-full overflow-y-auto flex flex-col gap-2 p-2.5">

            {/* Radius */}
            <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="text-[var(--gc-text-2)] text-xs font-medium">Search radius</span>
                <span className="text-[var(--gc-ochre)] text-xs font-bold tabular-nums">{radiusKm} km</span>
              </div>
              <input
                type="range" min={1} max={100} value={radiusKm}
                onChange={e => setRadiusKm(+e.target.value)}
                aria-label="Search radius in kilometres"
                className="w-full mt-2 accent-[var(--gc-brand)]"
              />
              <p className="text-[var(--gc-text-3)] text-[11px] mt-1">
                {userPos
                  ? <>{nearbyTurfs.length} turf{nearbyTurfs.length !== 1 ? 's' : ''} within range</>
                  : <>Turn on location to sort by distance</>}
              </p>
            </div>

            {/* Travel mode */}
            <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-1.5">
              <div className="grid grid-cols-3 gap-1">
                {MODES.map(m => (
                  <button
                    key={m.key}
                    onClick={() => setTravelMode(m.key)}
                    aria-pressed={travelMode === m.key}
                    className="flex flex-col items-center gap-1 py-2.5 rounded-[10px] transition-all text-[11px] font-semibold"
                    style={travelMode === m.key
                      ? { background: `${m.color}1f`, color: m.color, border: `1px solid ${m.color}45` }
                      : { color: 'var(--gc-text-3)', border: '1px solid transparent' }}
                  >
                    <span style={{ color: travelMode === m.key ? m.color : 'var(--gc-text-3)' }}
                      dangerouslySetInnerHTML={{ __html: m.svg }} />
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Route result */}
            {routeInfo && (() => {
              const m = MODES.find(x => x.key === routeInfo.mode)!;
              return (
                <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-[10px] grid place-items-center flex-shrink-0" style={{ background: `${m.color}1f` }}>
                    <span style={{ color: m.color }} dangerouslySetInnerHTML={{ __html: m.svg }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[var(--gc-text)] text-sm font-bold">{routeInfo.time}</p>
                    <p className="text-[var(--gc-text-3)] text-xs">{routeInfo.dist} km · {m.label}</p>
                  </div>
                  <button
                    onClick={() => {
                      const map = mapInstanceRef.current;
                      if (map?.getLayer('route-line')) map.removeLayer('route-line');
                      if (map?.getSource('route')) map.removeSource('route');
                      setRouteInfo(null);
                    }}
                    aria-label="Clear route"
                    className="text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors p-1"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
              );
            })()}

            {/* Route failure — say it out loud instead of failing silently */}
            {routeError && (
              <div className="rounded-[12px] px-4 py-2.5 flex items-center gap-2" style={{ background: 'var(--gc-live-tint)', border: '1px solid rgba(210,67,46,0.25)' }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#d2432e" strokeWidth="2" className="flex-shrink-0"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                <p className="text-[11.5px] text-[var(--gc-text-2)] flex-1">Couldn&rsquo;t find a route right now — try again in a bit.</p>
                <button onClick={() => setRouteError(false)} aria-label="Dismiss" className="text-[var(--gc-text-3)] hover:text-[var(--gc-text)] p-0.5">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
              </div>
            )}

            {/* Location states */}
            {locState === 'locating' && (
              <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex items-center gap-3">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-ochre)" strokeWidth="2" className="animate-spin flex-shrink-0"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
                <p className="text-[var(--gc-text-2)] text-xs">Getting your location…</p>
              </div>
            )}
            {locState === 'denied' && (
              <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-ochre)" strokeWidth="2" className="flex-shrink-0"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                  <p className="text-[var(--gc-text)] text-xs font-semibold">Location is off</p>
                </div>
                <p className="text-[var(--gc-text-3)] text-[11px]">Allow location to see distances, sort nearby turfs and get directions.</p>
                <button
                  onClick={locate}
                  className="self-start text-[11.5px] font-bold px-3.5 py-1.5 rounded-full transition-all"
                  style={{ background: 'var(--gc-brand)', color: '#fff8f2' }}
                >
                  Enable location
                </button>
              </div>
            )}

            {/* Turf list */}
            {nearbyTurfs.length === 0 && locState !== 'locating' ? (
              <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 flex flex-col items-center gap-2 text-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                <p className="text-[var(--gc-text-2)] text-sm">No turfs {userPos ? `within ${radiusKm} km` : 'found'}</p>
                <p className="text-[var(--gc-text-3)] text-xs">{userPos ? 'Try widening the radius slider' : 'Check back once turfs are added'}</p>
              </div>
            ) : nearbyTurfs.map(turf => {
              const dist = userPos ? haversineKm(userPos.lat, userPos.lng, turf.lat, turf.lng).toFixed(1) : null;
              const isSel = selected?.id === turf.id;
              return (
                <div
                  key={turf.id}
                  onClick={() => {
                    setSelected(turf);
                    mapInstanceRef.current?.flyTo({ center: [turf.lng, turf.lat], zoom: 15, duration: 800 });
                  }}
                  className="rounded-[12px] cursor-pointer transition-all"
                  style={{
                    background: isSel ? 'var(--gc-brand-tint)' : 'var(--gc-surface)',
                    border: `1px solid ${isSel ? 'var(--gc-brand)' : 'var(--gc-border)'}`,
                  }}
                >
                  <div className="p-3 flex flex-col gap-2.5">
                    <div className="flex items-start gap-3">
                      <TurfThumb turf={turf} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[var(--gc-text)] font-bold text-sm leading-snug gc-truncate">{turf.name}</p>
                        <p className="text-[var(--gc-text-3)] text-xs mt-0.5 truncate">{turf.address}</p>
                        {dist && (
                          <p className="text-[var(--gc-ochre)] text-[11px] font-bold tabular-nums mt-1">{dist} km away</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      {turf.price_per_hour > 0 && (
                        <div className="flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                          <span className="text-[var(--gc-text-2)] text-[11px]">₹{turf.price_per_hour}/hr</span>
                        </div>
                      )}
                      {turf.opening_time && (
                        <div className="flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                          <span className="text-[var(--gc-text-2)] text-[11px]">{turf.opening_time}–{turf.closing_time}</span>
                        </div>
                      )}
                    </div>

                    {turf.amenities?.length > 0 && (
                      <div className="flex gap-1 flex-wrap">
                        {turf.amenities.slice(0, 3).map(a => (
                          <span key={a} className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--gc-sunken)] text-[var(--gc-text-2)] border border-[var(--gc-border)]">{a}</span>
                        ))}
                        {turf.amenities.length > 3 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]">+{turf.amenities.length - 3}</span>
                        )}
                      </div>
                    )}

                    <div className="flex gap-2 pt-0.5">
                      {userPos && (
                        <button
                          onClick={e => { e.stopPropagation(); setSelected(turf); showRoute(turf); }}
                          disabled={loadingRoute}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-xs font-bold transition-all disabled:opacity-40"
                          style={{ background: `${activeMode.color}18`, color: activeMode.color, border: `1px solid ${activeMode.color}38` }}
                        >
                          {loadingRoute
                            ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
                            : <span dangerouslySetInnerHTML={{ __html: activeMode.svg }} />}
                          {loadingRoute ? 'Finding…' : 'Directions'}
                        </button>
                      )}
                      {turf.phone && (
                        <a
                          href={`tel:${turf.phone}`}
                          onClick={e => e.stopPropagation()}
                          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] text-xs font-bold bg-[var(--gc-sunken)] text-[var(--gc-text-2)] border border-[var(--gc-border)] hover:border-[var(--gc-border-strong)] transition-all"
                        >
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 13.5a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 2.69h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 10.09a16 16 0 0 0 6 6l1.27-.95a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 17.42z" /></svg>
                          Call
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
