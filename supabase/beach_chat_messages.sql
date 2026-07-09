-- Local Chat MVP — beach_chat_messages
-- Run this once in the Supabase SQL Editor (Project > SQL Editor > New query)
-- before using Local Chat in the app. This project has no existing migration
-- workflow, so this file is not applied automatically.

create table if not exists public.beach_chat_messages (
  id uuid primary key default gen_random_uuid(),
  spot_id text not null,
  message text not null,
  display_name text,
  user_id uuid,
  created_at timestamptz not null default now()
);

alter table public.beach_chat_messages
  add constraint beach_chat_messages_message_length
  check (char_length(message) >= 1 and char_length(message) <= 180);

alter table public.beach_chat_messages
  add constraint beach_chat_messages_spot_id_length
  check (char_length(spot_id) >= 1 and char_length(spot_id) <= 80);

create index if not exists beach_chat_messages_spot_created_idx
on public.beach_chat_messages (spot_id, created_at desc);

-- RLS: consistent with this app's existing anonymous-friendly report submission
-- (user_reports allows anon insert/select). No update/delete policies for MVP.
alter table public.beach_chat_messages enable row level security;

create policy "Anyone can read beach chat messages"
on public.beach_chat_messages
for select
using (true);

create policy "Anyone can insert beach chat messages"
on public.beach_chat_messages
for insert
with check (
  char_length(message) between 1 and 180
  and char_length(spot_id) between 1 and 80
);
