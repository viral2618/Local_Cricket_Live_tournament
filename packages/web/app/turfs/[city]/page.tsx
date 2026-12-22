import type { Metadata } from 'next';
import Link from 'next/link';

const API_BASE = (() => {
  const raw = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
})();

const POPULAR_CITIES = ['mumbai', 'pune', 'bengaluru', 'hyderabad', 'delhi', 'ahmedabad', 'surat', 'chennai'];

function formatCityName(slug: string): string {
  let decoded = slug || '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw slug if percent-encoding is malformed
  }
  return decoded
    .replace(/-/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ') || 'India';
}

async function fetchCityData(cityName: string) {
  try {
    const [turfsRes, matchesRes] = await Promise.all([
      fetch(`${API_BASE}/api/turfs`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }).catch(() => null),
      fetch(`${API_BASE}/api/matches`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }).catch(() => null),
    ]);
    const allTurfs = turfsRes?.ok ? await turfsRes.json() : [];
    const allMatches = matchesRes?.ok ? await matchesRes.json() : [];
    const turfsArr = Array.isArray(allTurfs) ? allTurfs : allTurfs?.turfs || [];
    const matchesArr = Array.isArray(allMatches) ? allMatches : [];
    const q = cityName.toLowerCase();

    const cityTurfs = turfsArr.filter((t: any) =>
      `${t.city || ''} ${t.area || ''} ${t.address || ''} ${t.name || ''}`.toLowerCase().includes(q)
    );
    const cityMatches = matchesArr.filter((m: any) =>
      `${m.venue || ''} ${m.title || ''}`.toLowerCase().includes(q)
    );
    return {
      turfs: cityTurfs.length > 0 ? cityTurfs : turfsArr.slice(0, 12),
      hasExactTurfs: cityTurfs.length > 0,
      matches: cityMatches.slice(0, 8),
    };
  } catch {
    return { turfs: [], hasExactTurfs: false, matches: [] };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ city: string }>;
}): Promise<Metadata> {
  const { city } = await params;
  const cityLabel = formatCityName(city);
  const title = `Box Cricket Turfs & Live Matches in ${cityLabel}`;
  const description = `Find box cricket turfs, night grounds, live scores, and free turf broadcasts in ${cityLabel} on Gullycast.`;

  return {
    title,
    description,
    openGraph: {
      title: `${title} | Gullycast`,
      description,
      url: `/turfs/${encodeURIComponent(city)}`,
    },
    alternates: {
      canonical: `/turfs/${encodeURIComponent(city)}`,
    },
  };
}

export default async function CityTurfsPage({
  params,
}: {
  params: Promise<{ city: string }>;
}) {
  const { city } = await params;
  const cityLabel = formatCityName(city);
  const { turfs, hasExactTurfs, matches } = await fetchCityData(cityLabel);

  return (
    <div className="min-h-[100dvh] bg-[var(--gc-bg)] text-[var(--gc-text)]">
      <div className="mx-auto max-w-[1120px] px-4 sm:px-6 py-8 flex flex-col gap-7">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--gc-border)] pb-6">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--gc-ochre-ink)]">
              Gullycast · City Turf Guide
            </p>
            <h1 className="font-anton text-[clamp(30px,5vw,48px)] leading-[1.04] mt-1.5">
              Cricket Turfs in {cityLabel}
            </h1>
            <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-[60ch]">
              Browse local box cricket grounds, watch live turf broadcasts free, and track {cityLabel} player leaderboards.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/turfs"
              className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] text-sm font-bold inline-flex items-center"
            >
              Open Live Turf Map
            </Link>
            <Link
              href="/leaderboard"
              className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-sm font-semibold inline-flex items-center"
            >
              City Leaderboard
            </Link>
          </div>
        </header>

        {/* City directory switcher */}
        <nav aria-label="Popular cricket cities" className="flex flex-wrap gap-2">
          {POPULAR_CITIES.map((c) => {
            const active = c.toLowerCase() === city.toLowerCase();
            return (
              <Link
                key={c}
                href={`/turfs/${c}`}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center ${
                  active
                    ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                {formatCityName(c)}
              </Link>
            );
          })}
        </nav>

        {/* Turfs grid */}
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-bold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">
            {hasExactTurfs ? `${cityLabel} Grounds (${turfs.length})` : `Featured Turfs (${turfs.length})`}
          </h2>
          {turfs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--gc-border)] p-8 text-center text-sm text-[var(--gc-text-3)]">
              No turfs listed for {cityLabel} yet. Check the interactive map or add your ground free in Admin.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {turfs.map((t: any) => (
                <article
                  key={t.id || t.name}
                  className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <h3 className="text-[16px] font-bold text-[var(--gc-text)]">{t.name}</h3>
                    <p className="text-[12.5px] text-[var(--gc-text-3)] mt-1">
                      {t.area || t.address || t.city || cityLabel}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--gc-border)] text-xs">
                    <span className="text-[var(--gc-ochre-ink)] font-semibold">
                      {t.price_per_hour ? `₹${t.price_per_hour}/hr` : 'Open Ground'}
                    </span>
                    <Link href="/turfs" className="font-semibold text-[var(--gc-brand)] hover:underline">
                      View on Map →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Recent matches in city */}
        {matches.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">
              Matches near {cityLabel}
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {matches.map((m: any) => (
                <Link
                  key={m.id}
                  href={`/match/${m.id}/watch`}
                  className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 hover:border-[var(--gc-ochre)]/50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold truncate">{m.title}</p>
                    <p className="text-[12px] text-[var(--gc-text-3)] truncate">{m.venue}</p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[var(--gc-brand)]">Watch →</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-bold">Own a turf or run weekend tournaments in {cityLabel}?</h2>
            <p className="text-[13px] text-[var(--gc-text-2)] mt-1">
              Print an A4 Match QR Poster, stream free with YouTube/mobile cam, and keep 100% of your turf sponsor revenue.
            </p>
          </div>
          <Link
            href="/admin"
            className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-sm font-bold inline-flex items-center"
          >
            Start Free Broadcast
          </Link>
        </section>
      </div>
    </div>
  );
}
