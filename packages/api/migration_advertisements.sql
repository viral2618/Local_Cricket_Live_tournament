-- Advertisements table
create table if not exists advertisements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image_url text not null,          -- Cloudinary main folder URL
  cloudinary_public_id text not null,
  link_url text,                    -- optional click-through URL
  is_active boolean default true,
  display_order integer default 0,
  created_by uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

-- RLS
alter table advertisements enable row level security;

-- Public can read active ads
create policy "public read active ads"
  on advertisements for select
  using (is_active = true);

-- Admin can do everything on their own ads
create policy "admin manage own ads"
  on advertisements for all
  using (created_by = auth.uid())
  with check (created_by = auth.uid());
