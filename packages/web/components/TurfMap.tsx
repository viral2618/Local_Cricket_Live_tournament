'use client';
import { useEffect, useRef, useState } from 'react';

interface Turf {
  id: string; name: string; address: string; city: string;
  phone: string; price_per_hour: number;
  opening_time: string; closing_time: string;
  amenities: string[]; lat: number; lng: number; image_url: string;
}

type TravelMode = 'driving-car' | 'cycling-regular' | 'foot-walking';

const MODES: { key: TravelMode; label: string; color: string; svg: string }[] = [
  {
    key: 'driving-car', label: 'Drive', color: '#22c55e',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v9a2 2 0 0 1-2 2h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`,
  },
  {
    key: 'cycling-regular', label: 'Bike', color: '#f59e0b',
    svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V11l-3-3 3-3h4l2 4"/></svg>`,
  },
  {
    key: 'foot-walking', label: 'Walk', color: '#3b82f6',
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

function fmtDuration(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

export default function TurfMap({ turfs }: { turfs: Turf[] }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const routeLayerRef = useRef<any>(null);
  const radarRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [selected, setSelected] = useState<Turf | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving-car');
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeInfo, setRouteInfo] = useState<{ dist: string; time: string; mode: TravelMode } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [locating, setLocating] = useState(true);

  const sortedTurfs = userPos
    ? [...turfs].sort((a, b) =>
        haversineKm(userPos.lat, userPos.lng, a.lat, a.lng) -
        haversineKm(userPos.lat, userPos.lng, b.lat, b.lng))
    : turfs;

  const nearbyTurfs = userPos
    ? sortedTurfs.filter(t => haversineKm(userPos.lat, userPos.lng, t.lat, t.lng) <= radiusKm)
    : sortedTurfs;

  useEffect(() => {
    if (typeof window === 'undefined' || !mapRef.current) return;
    if (mapInstanceRef.current) return;
    const el = mapRef.current as any;
    if (el._leaflet_id != null) delete el._leaflet_id;
    let destroyed = false;

    import('leaflet').then(L => {
      if (destroyed || !mapRef.current || mapInstanceRef.current) return;
      delete (L.Icon.Default.prototype as any)._getIconUrl;

      const map = L.map(mapRef.current, { zoomControl: false }).setView([20.5937, 78.9629], 5);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      L.control.zoom({ position: 'bottomright' }).addTo(map);
      mapInstanceRef.current = map;

      // Force Leaflet to recalculate container size after DOM settles
      setTimeout(() => map.invalidateSize(), 100);

      // markers added via separate useEffect below

      navigator.geolocation?.getCurrentPosition(pos => {
        if (destroyed) return;
        const { latitude: lat, longitude: lng } = pos.coords;
        setUserPos({ lat, lng });
        setLocating(false);
        map.setView([lat, lng], 13);
        const userIcon = L.divIcon({
          className: '',
          html: `<div style="width:16px;height:16px;background:#2563eb;border-radius:50%;border:2.5px solid white;box-shadow:0 0 0 4px rgba(37,99,235,0.25),0 2px 6px rgba(0,0,0,0.2)"></div>`,
          iconSize: [16, 16], iconAnchor: [8, 8],
        });
        L.marker([lat, lng], { icon: userIcon }).addTo(map);
        radarRef.current = L.circle([lat, lng], {
          radius: 5000, color: '#16a34a', fillColor: '#16a34a',
          fillOpacity: 0.06, weight: 1.5, dashArray: '5 5',
        }).addTo(map);
      }, () => { setLocating(false); });
    });

    return () => {
      destroyed = true;
      if (mapInstanceRef.current) { mapInstanceRef.current.remove(); mapInstanceRef.current = null; }
    };
  }, []); // eslint-disable-line

  useEffect(() => { radarRef.current?.setRadius(radiusKm * 1000); }, [radiusKm]);

  useEffect(() => {
    if (!turfs.length) return;
    // Wait for map to be ready, retry if not yet initialized
    const addMarkers = () => {
      if (!mapInstanceRef.current) {
        setTimeout(addMarkers, 200);
        return;
      }
      import('leaflet').then(L => {
        markersRef.current.forEach(m => m.remove());
        markersRef.current = [];
        turfs.forEach(turf => {
          const icon = L.divIcon({
            className: '',
            html: `<div style="width:28px;height:36px;position:relative">
              <div style="width:28px;height:28px;background:#16a34a;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>
              <div style="position:absolute;top:5px;left:5px;width:18px;height:18px;background:white;border-radius:50%"></div>
            </div>`,
            iconSize: [28, 36], iconAnchor: [14, 36],
          });
          const marker = L.marker([turf.lat, turf.lng], { icon })
            .addTo(mapInstanceRef.current)
            .on('click', () => setSelected(turf));
          markersRef.current.push(marker);
        });
      });
    };
    addMarkers();
  }, [turfs]); // eslint-disable-line

  async function showRoute(turf: Turf) {
    if (!userPos || !mapInstanceRef.current) return;
    const ORS_KEY = process.env.NEXT_PUBLIC_ORS_KEY;
    setLoadingRoute(true); setRouteInfo(null);
    try {
      const L = await import('leaflet');
      if (routeLayerRef.current) { mapInstanceRef.current.removeLayer(routeLayerRef.current); routeLayerRef.current = null; }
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
      if (!coords.length) { setLoadingRoute(false); return; }
      const modeInfo = MODES.find(m => m.key === travelMode)!;
      const layer = L.polyline(coords, { color: modeInfo.color, weight: 5, opacity: 0.85 }).addTo(mapInstanceRef.current);
      routeLayerRef.current = layer;
      mapInstanceRef.current.fitBounds(layer.getBounds(), { padding: [60, 60] });
      setRouteInfo({ dist: (distance / 1000).toFixed(1), time: fmtDuration(duration), mode: travelMode });
    } catch (e) { console.error(e); }
    setLoadingRoute(false);
  }

  const activeMode = MODES.find(m => m.key === travelMode)!;
  const card = 'bg-zinc-900 border border-zinc-700/60 rounded-2xl shadow-xl';

  return (
    <>
      {/* Leaflet zoom button style override */}
      <style>{`
        .leaflet-control-zoom { border: none !important; box-shadow: 0 2px 12px rgba(0,0,0,0.25) !important; border-radius: 12px !important; overflow: hidden; }
        .leaflet-control-zoom a { background: #18181b !important; color: white !important; border: none !important; border-bottom: 1px solid #3f3f46 !important; width: 36px !important; height: 36px !important; line-height: 36px !important; font-size: 18px !important; }
        .leaflet-control-zoom a:last-child { border-bottom: none !important; }
        .leaflet-control-zoom a:hover { background: #27272a !important; }
        .leaflet-bottom.leaflet-right { bottom: 24px !important; right: 16px !important; }
        .turf-sidebar::-webkit-scrollbar { width: 4px; }
        .turf-sidebar::-webkit-scrollbar-track { background: transparent; }
        .turf-sidebar::-webkit-scrollbar-thumb { background: #3f3f46; border-radius: 4px; }
        .turf-sidebar::-webkit-scrollbar-thumb:hover { background: #52525b; }
      `}</style>

      <div className="relative flex h-full" style={{ minHeight: 0 }}>

        {/* Map — full screen */}
        <div className="absolute inset-0" style={{ zIndex: 0 }}>
          <div ref={mapRef} style={{ width: '100%', height: '100%', minHeight: 0 }} />
        </div>

        {/* Sidebar toggle button — always visible on mobile */}
        <button
          onClick={() => setSidebarOpen(o => !o)}
          className="absolute top-3 left-3 z-20 w-9 h-9 flex items-center justify-center rounded-xl bg-zinc-900/90 border border-zinc-700/60 text-zinc-300 shadow-lg backdrop-blur-sm sm:hidden"
        >
          {sidebarOpen
            ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          }
        </button>

        {/* Sidebar — floats over map, collapsible on mobile */}
        <div className={`relative z-10 h-full flex flex-col pointer-events-none transition-all duration-300
          ${sidebarOpen ? 'w-[300px] sm:w-[320px]' : 'w-0 overflow-hidden'}
        `}>
          <div className="turf-sidebar flex flex-col gap-2 p-3 h-full overflow-y-auto pointer-events-auto">

            {/* Header */}
            <div className={card}>
              <div className="px-4 py-3 flex items-center gap-2.5 border-b border-zinc-700/50">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                <span className="text-zinc-300 text-sm font-medium">Cricket Turfs Near You</span>
              </div>
              <div className="px-4 py-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 text-xs">Search Radius</span>
                  <span className="text-green-400 text-xs font-semibold tabular-nums">{radiusKm} km</span>
                </div>
                <input type="range" min={1} max={100} value={radiusKm}
                  onChange={e => setRadiusKm(+e.target.value)} className="w-full accent-green-500" />
                <p className="text-zinc-500 text-[11px]">{nearbyTurfs.length} turf{nearbyTurfs.length !== 1 ? 's' : ''} found</p>
              </div>
            </div>

            {/* Travel mode */}
            <div className={`${card} p-1.5`}>
              <div className="grid grid-cols-3 gap-1">
                {MODES.map(m => (
                  <button key={m.key} onClick={() => setTravelMode(m.key)}
                    className="flex flex-col items-center gap-1 py-2.5 rounded-xl transition-all text-[11px] font-medium"
                    style={travelMode === m.key
                      ? { background: `${m.color}20`, color: m.color, border: `1px solid ${m.color}40` }
                      : { color: '#71717a', border: '1px solid transparent' }}>
                    <span style={{ color: travelMode === m.key ? m.color : '#71717a' }}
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
                <div className={`${card} px-4 py-3 flex items-center gap-3`}>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ background: `${m.color}20` }}>
                    <span style={{ color: m.color }} dangerouslySetInnerHTML={{ __html: m.svg }} />
                  </div>
                  <div className="flex-1">
                    <p className="text-white text-sm font-semibold">{routeInfo.time}</p>
                    <p className="text-zinc-400 text-xs">{routeInfo.dist} km · {m.label}</p>
                  </div>
                  <button onClick={() => {
                    if (routeLayerRef.current) { mapInstanceRef.current?.removeLayer(routeLayerRef.current); routeLayerRef.current = null; }
                    setRouteInfo(null);
                  }} className="text-zinc-500 hover:text-white transition-colors p-1">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              );
            })()}

            {/* Turf list */}
            {locating ? (
              <div className={`${card} p-5 flex items-center gap-3`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" className="animate-spin flex-shrink-0"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                <p className="text-zinc-400 text-xs">Getting your location...</p>
              </div>
            ) : nearbyTurfs.length === 0 ? (
              <div className={`${card} p-6 flex flex-col items-center gap-2`}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                <p className="text-zinc-400 text-sm">No turfs within {radiusKm} km</p>
                <p className="text-zinc-600 text-xs">Increase the radius slider</p>
              </div>
            ) : nearbyTurfs.map(turf => {
              const dist = userPos ? haversineKm(userPos.lat, userPos.lng, turf.lat, turf.lng).toFixed(1) : null;
              const isSel = selected?.id === turf.id;
              return (
                <div key={turf.id}
                  onClick={() => { setSelected(turf); mapInstanceRef.current?.setView([turf.lat, turf.lng], 15); }}
                  className="bg-zinc-900 rounded-2xl shadow-xl cursor-pointer transition-all hover:bg-zinc-800/80"
                  style={{ border: isSel ? '1px solid #22c55e50' : '1px solid rgba(63,63,70,0.7)' }}>

                  {isSel && <div className="h-[2px] bg-gradient-to-r from-green-500 to-transparent rounded-t-2xl" />}

                  <div className="p-4 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-semibold text-sm leading-snug">{turf.name}</p>
                        <p className="text-zinc-500 text-xs mt-0.5 truncate">{turf.address}</p>
                      </div>
                      {dist && (
                        <p className="text-green-400 text-xs font-semibold tabular-nums flex-shrink-0">{dist} km</p>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      {turf.price_per_hour > 0 && (
                        <div className="flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                          <span className="text-zinc-400 text-[11px]">₹{turf.price_per_hour}/hr</span>
                        </div>
                      )}
                      {turf.opening_time && (
                        <div className="flex items-center gap-1.5">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                          <span className="text-zinc-400 text-[11px]">{turf.opening_time}–{turf.closing_time}</span>
                        </div>
                      )}
                    </div>

                    {turf.amenities?.length > 0 && (
                      <div className="flex gap-1 flex-wrap">
                        {turf.amenities.slice(0, 3).map(a => (
                          <span key={a} className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">{a}</span>
                        ))}
                        {turf.amenities.length > 3 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-500 border border-zinc-700">+{turf.amenities.length - 3}</span>
                        )}
                      </div>
                    )}

                    <div className="flex gap-2 pt-0.5">
                      {userPos && (
                        <button onClick={e => { e.stopPropagation(); setSelected(turf); showRoute(turf); }}
                          disabled={loadingRoute}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-all disabled:opacity-40"
                          style={{ background: `${activeMode.color}18`, color: activeMode.color, border: `1px solid ${activeMode.color}35` }}>
                          {loadingRoute
                            ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                            : <span dangerouslySetInnerHTML={{ __html: activeMode.svg }} />}
                          {loadingRoute ? 'Finding...' : 'Directions'}
                        </button>
                      )}
                      {turf.phone && (
                        <a href={`tel:${turf.phone}`} onClick={e => e.stopPropagation()}
                          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-zinc-800 text-blue-400 border border-zinc-700 hover:bg-zinc-700 transition-all">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 13.5a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 2.69h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 10.09a16 16 0 0 0 6 6l1.27-.95a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 17.42z"/></svg>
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
