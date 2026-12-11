create table if not exists public.reel_cache (
  id uuid primary key default gen_random_uuid(),
  cache_key text not null unique,
  cloudinary_url text not null,
  cloudinary_public_id text,
  created_at timestamptz not null default now()
);

create index if not exists reel_cache_cache_key_idx on public.reel_cache(cache_key);
