'use client';
import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { io, Socket } from 'socket.io-client';

interface ChallengeMsg {
  id: string;
  username: string;
  teamName: string;
  location: string;
  lat: number | null;
  lng: number | null;
  message: string;
  type: 'challenge' | 'chat';
  created_at: string;
}

interface UserCoords { lat: number; lng: number; city: string; }

const COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316'];
function userColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
}
function initials(name: string) { return name.slice(0, 2).toUpperCase(); }

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const NEARBY_KM = 25;
const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

// Icons
function IconSword({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/></svg>;
}
function IconChat({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
}
function IconPin({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>;
}
function IconShield({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
}
function IconEdit({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
}
function IconSend({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m22 2-7 20-4-9-9-4 20-7z"/></svg>;
}
function IconUsers({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
}
function IconGlobe({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>;
}

export default function ChallengeChat({ fullPage = false }: { fullPage?: boolean }) {
  const { user } = useAuthStore();
  const [messages, setMessages] = useState<ChallengeMsg[]>([]);
  const [input, setInput] = useState('');
  const [teamName, setTeamName] = useState('');
  const [msgType, setMsgType] = useState<'challenge' | 'chat'>('chat');
  const [connected, setConnected] = useState(false);
  const [setupDone, setSetupDone] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [coords, setCoords] = useState<UserCoords | null>(null);

  useEffect(() => {
    const savedTeam = localStorage.getItem('challenge_team') || '';
    const savedCoords = localStorage.getItem('challenge_coords');
    setTeamName(savedTeam);
    setSetupDone(!!savedTeam);
    setCoords(savedCoords ? JSON.parse(savedCoords) : null);
    setHydrated(true);
  }, []);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('challenge:join');
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('challenge:history', (msgs: ChallengeMsg[]) => setMessages(msgs));
    socket.on('challenge:message', (msg: ChallengeMsg) =>
      setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
    );
    return () => { socket.disconnect(); };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function detectLocation() {
    setLocating(true);
    setLocError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        // Reverse geocode to get city name
        let city = `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
          const data = await res.json();
          city = data.address?.city || data.address?.town || data.address?.village || data.address?.county || city;
        } catch { /* use coords as fallback */ }
        const c: UserCoords = { lat, lng, city };
        setCoords(c);
        localStorage.setItem('challenge_coords', JSON.stringify(c));
        setLocating(false);
      },
      (err) => {
        setLocError(err.code === 1 ? 'Location permission denied' : 'Location detect nahi hua');
        setLocating(false);
      },
      { timeout: 10000 }
    );
  }

  function saveAndJoin() {
    localStorage.setItem('challenge_team', teamName.trim());
    setSetupDone(true);
  }

  function resetSetup() {
    localStorage.removeItem('challenge_team');
    localStorage.removeItem('challenge_coords');
    setSetupDone(false);
    setCoords(null);
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || !socketRef.current) return;
    socketRef.current.emit('challenge:send', {
      username: user?.email?.split('@')[0] || 'Guest',
      teamName: teamName.trim() || 'My Team',
      location: coords?.city || 'Unknown',
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      message: input.trim(),
      type: msgType,
    });
    setInput('');
  }

  const myUsername = user?.email?.split('@')[0] || 'Guest';

  function isNearby(msg: ChallengeMsg): boolean {
    if (!nearbyOnly) return true;
    if (!coords || msg.lat == null || msg.lng == null) return true; // no coords = show anyway
    return haversineKm(coords.lat, coords.lng, msg.lat, msg.lng) <= NEARBY_KM;
  }

  function distLabel(msg: ChallengeMsg): string | null {
    if (!coords || msg.lat == null || msg.lng == null) return null;
    const km = haversineKm(coords.lat, coords.lng, msg.lat, msg.lng);
    return km < 1 ? '<1 km' : `${km.toFixed(0)} km`;
  }

  const visibleMessages = messages.filter(isNearby);

  // ── Setup Screen ──────────────────────────────────────────────
  if (!hydrated) return null;

  if (!setupDone) {
    return (
      <div className="flex flex-col h-full bg-[#09090f] overflow-y-auto">
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500/20 to-red-500/10 border border-orange-500/20 mb-4">
                <IconSword size={28} />
              </div>
              <h1 className="text-white text-2xl font-bold mb-1">Challenge Arena</h1>
              <p className="text-zinc-500 text-sm">Apni team setup karo aur nearby teams ko challenge karo</p>
            </div>

            <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-6 flex flex-col gap-5">
              {/* Team name */}
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-zinc-300 text-sm font-medium">
                  <span className="text-green-400"><IconShield size={14} /></span>
                  Team Name
                </label>
                <input
                  value={teamName}
                  onChange={e => setTeamName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && teamName.trim() && !coords && detectLocation()}
                  placeholder="e.g. Mumbai Tigers"
                  className="bg-white/[0.05] border border-white/[0.1] rounded-xl px-4 py-3 text-white text-sm placeholder-zinc-600 outline-none focus:border-green-500/50 focus:bg-white/[0.07] transition-all"
                />
              </div>

              {/* Location detect */}
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-zinc-300 text-sm font-medium">
                  <span className="text-blue-400"><IconPin size={14} /></span>
                  Your Location
                </label>
                {coords ? (
                  <div className="flex items-center gap-3 bg-green-500/[0.08] border border-green-500/[0.2] rounded-xl px-4 py-3">
                    <span className="text-green-400"><IconPin size={16} /></span>
                    <div className="flex-1">
                      <p className="text-green-300 text-sm font-semibold">{coords.city}</p>
                      <p className="text-green-600 text-xs">{coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}</p>
                    </div>
                    <button onClick={() => { setCoords(null); localStorage.removeItem('challenge_coords'); }} className="text-zinc-600 hover:text-zinc-300 transition-colors">
                      <IconEdit size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={detectLocation}
                    disabled={locating}
                    className="flex items-center justify-center gap-2 bg-blue-500/[0.1] hover:bg-blue-500/[0.15] border border-blue-500/[0.2] rounded-xl px-4 py-3 text-blue-400 text-sm font-medium transition-all disabled:opacity-50"
                  >
                    {locating ? (
                      <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                    ) : (
                      <IconPin size={16} />
                    )}
                    {locating ? 'Detecting...' : 'Detect My Location'}
                  </button>
                )}
                {locError && <p className="text-red-400 text-xs px-1">{locError}</p>}
              </div>

              <div className="flex gap-3 bg-orange-500/[0.07] border border-orange-500/[0.15] rounded-xl px-4 py-3">
                <span className="text-orange-400 flex-shrink-0 mt-0.5"><IconSword size={14} /></span>
                <p className="text-orange-300/80 text-xs leading-relaxed">
                  Location se {NEARBY_KM}km ke andar ki teams ke messages dikhenge — match fix karo apne area mein
                </p>
              </div>

              <button
                onClick={saveAndJoin}
                disabled={!teamName.trim()}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 disabled:opacity-30 disabled:cursor-not-allowed text-white text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-green-500/20"
              >
                <IconUsers size={16} />
                Join Challenge Arena
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Main Chat ─────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full bg-[#09090f] overflow-hidden">

      {/* Team bar */}
      <div className="flex-shrink-0 px-4 py-2.5 border-b border-white/[0.06] bg-white/[0.02] flex items-center gap-3">
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0"
          style={{ background: userColor(myUsername) + '30', color: userColor(myUsername) }}
        >
          {initials(myUsername)}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-semibold leading-none truncate">{teamName}</p>
          <p className="flex items-center gap-1 text-zinc-500 text-xs mt-0.5">
            <IconPin size={10} />
            {coords?.city || 'Location not set'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${connected ? 'bg-green-500 animate-pulse' : 'bg-zinc-600'}`} />

          {/* Nearby / All toggle */}
          <button
            onClick={() => setNearbyOnly(o => !o)}
            className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-all font-medium ${
              nearbyOnly
                ? 'bg-green-500/15 text-green-400 border-green-500/30'
                : 'bg-white/[0.04] text-zinc-400 border-white/[0.08]'
            }`}
          >
            {nearbyOnly ? <IconPin size={11} /> : <IconGlobe size={11} />}
            {nearbyOnly ? `${NEARBY_KM}km` : 'All'}
          </button>

          <button
            onClick={resetSetup}
            className="flex items-center gap-1 text-zinc-600 hover:text-zinc-300 text-xs transition-colors p-1.5 rounded-lg hover:bg-white/[0.06]"
          >
            <IconEdit size={12} />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 flex flex-col gap-3 min-h-0">
        {visibleMessages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-4">
            <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-zinc-700">
              <IconChat size={28} />
            </div>
            <div>
              <p className="text-zinc-400 text-base font-semibold">
                {nearbyOnly ? `Koi team nahi ${NEARBY_KM}km mein` : 'Koi message nahi abhi'}
              </p>
              <p className="text-zinc-600 text-sm mt-1">
                {nearbyOnly ? '"All" toggle karo ya pehle challenge bhejo' : 'Pehle challenge bhejo!'}
              </p>
            </div>
          </div>
        )}

        {visibleMessages.map((msg, i) => {
          const color = userColor(msg.username);
          const isMe = msg.username === myUsername;
          const isChallenge = msg.type === 'challenge';
          const prevMsg = visibleMessages[i - 1];
          const showMeta = !prevMsg || prevMsg.username !== msg.username;
          const dist = distLabel(msg);

          return (
            <div key={msg.id} className={`flex gap-2.5 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className="flex-shrink-0 flex flex-col justify-end">
                {showMeta ? (
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black" style={{ background: color + '25', color }}>
                    {initials(msg.username)}
                  </div>
                ) : <div className="w-8" />}
              </div>

              <div className={`flex flex-col gap-1 max-w-[75%] sm:max-w-[65%] ${isMe ? 'items-end' : 'items-start'}`}>
                {showMeta && (
                  <div className={`flex items-center gap-2 flex-wrap ${isMe ? 'flex-row-reverse' : ''}`}>
                    <span className="text-xs font-semibold" style={{ color }}>{isMe ? 'You' : msg.username}</span>
                    <span className="flex items-center gap-1 text-zinc-600 text-[11px]">
                      <IconShield size={10} />{msg.teamName}
                    </span>
                    <span className="flex items-center gap-1 text-zinc-600 text-[11px]">
                      <IconPin size={10} />{msg.location}
                    </span>
                    {dist && !isMe && (
                      <span className="text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 rounded-full">{dist}</span>
                    )}
                  </div>
                )}

                <div className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                  isChallenge
                    ? isMe
                      ? 'bg-gradient-to-br from-orange-500/25 to-red-500/15 border border-orange-500/30 text-orange-100 rounded-tr-sm'
                      : 'bg-gradient-to-br from-orange-500/15 to-red-500/10 border border-orange-500/20 text-orange-200 rounded-tl-sm'
                    : isMe
                      ? 'bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-tr-sm shadow-lg shadow-green-500/20'
                      : 'bg-white/[0.08] border border-white/[0.06] text-zinc-200 rounded-tl-sm'
                }`}>
                  {isChallenge && (
                    <div className="flex items-center gap-1.5 mb-1.5 opacity-80">
                      <span className={isMe ? 'text-orange-300' : 'text-orange-400'}><IconSword size={11} /></span>
                      <span className="text-[10px] font-black tracking-wider uppercase text-orange-400">Challenge</span>
                    </div>
                  )}
                  {msg.message}
                </div>

                <span className="text-zinc-700 text-[10px] px-1">
                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Bottom bar */}
      <div className="flex-shrink-0 border-t border-white/[0.06] bg-[#09090f]">
        <div className="px-3 sm:px-4 pt-3 flex gap-2">
          <button
            onClick={() => setMsgType('chat')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
              msgType === 'chat'
                ? 'bg-green-500/[0.15] text-green-400 border border-green-500/[0.3]'
                : 'bg-white/[0.03] text-zinc-500 border border-white/[0.06] hover:text-zinc-300'
            }`}
          >
            <IconChat size={13} />Chat
          </button>
          <button
            onClick={() => setMsgType('challenge')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
              msgType === 'challenge'
                ? 'bg-orange-500/[0.15] text-orange-400 border border-orange-500/[0.3]'
                : 'bg-white/[0.03] text-zinc-500 border border-white/[0.06] hover:text-zinc-300'
            }`}
          >
            <IconSword size={13} />Challenge
          </button>
        </div>

        <form onSubmit={sendMessage} className="px-3 sm:px-4 py-3 flex gap-2 items-center">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={msgType === 'challenge' ? 'Challenge bhejo... e.g. Sunday 6am ground?' : 'Message likhoo...'}
            maxLength={200}
            className="flex-1 bg-white/[0.05] border border-white/[0.1] rounded-2xl px-4 py-3 text-white text-sm placeholder-zinc-600 outline-none focus:border-green-500/40 focus:bg-white/[0.07] transition-all"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all flex-shrink-0 disabled:opacity-30 disabled:cursor-not-allowed shadow-lg ${
              msgType === 'challenge'
                ? 'bg-gradient-to-br from-orange-500 to-red-500 hover:from-orange-400 hover:to-red-400 shadow-orange-500/25'
                : 'bg-gradient-to-br from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 shadow-green-500/25'
            }`}
          >
            <IconSend size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
