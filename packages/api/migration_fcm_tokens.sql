create table if not exists public.fcm_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  token       text not null,
  match_id    text not null default 'all',
  created_at  timestamptz not null default now(),
  unique (user_id, token)
);

create index if not exists fcm_tokens_user_id_idx  on public.fcm_tokens(user_id);
create index if not exists fcm_tokens_match_id_idx on public.fcm_tokens(match_id);
