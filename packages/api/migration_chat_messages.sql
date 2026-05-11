create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  username text not null default 'Guest',
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_match_id_created_at on chat_messages(match_id, created_at desc);
