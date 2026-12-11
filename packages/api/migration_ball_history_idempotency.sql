alter table if exists public.ball_history add column if not exists client_event_id text;
create unique index if not exists ball_history_match_client_event_uidx on public.ball_history(match_id, client_event_id) where client_event_id is not null;
