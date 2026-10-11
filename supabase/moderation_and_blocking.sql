-- Moderation & Blocking — content_reports, blocked_users
-- NOT EXECUTED — run once in the Supabase SQL Editor (Project > SQL Editor >
-- New query). Idempotent: safe to run more than once (create table/index use
-- IF NOT EXISTS, policies are dropped-then-recreated).
--
-- Purpose: minimum schema for Apple App Store Guideline 1.2 (user-generated
-- content) — users can report objectionable content and block abusive users.
--
-- Reuses existing tables as the content being reported/blocked-from — no
-- duplicate content tables are created:
--   - public.beach_chat_messages (local chat messages, see
--     supabase/beach_chat_messages.sql) — content_type 'chat_message'
--   - public.user_reports (crowd-sourced hazard/safety reports) —
--     content_type 'safety_report'
--   - public.profiles — for display names on the Blocked Users screen
--
-- content_reports.content_id is `text`, not `uuid` — this file does not rely
-- on beach_chat_messages.id / user_reports.id being any particular type in
-- production. The app converts either id to a string before inserting or
-- comparing (`String(id)`), so this works whether those columns are uuid,
-- bigint, or text.
--
-- Deliberately does NOT touch delete_own_account_data() or the delete-account
-- Edge Function — both are left exactly as currently deployed. Cleanup on
-- account deletion is instead handled declaratively: every FK below points at
-- auth.users(id) with ON DELETE CASCADE (content_reports.reporter_id,
-- blocked_users.blocker_id/blocked_id) or ON DELETE SET NULL
-- (content_reports.reported_user_id), so these rows remove/detach themselves
-- automatically the moment the Auth user is deleted, with no additional code.

-- ── content_reports ─────────────────────────────────────────────────────────
-- One row per user report of a specific piece of content. reported_user_id is
-- nullable because some content (e.g. an anonymous, session-only hazard
-- report with no signed-in author) has no attributable user — the content can
-- still be reported even though there's no account to block.

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid references auth.users(id) on delete set null,
  content_type text not null check (content_type in ('chat_message', 'safety_report', 'community_post')),
  content_id text not null,
  reason text not null check (reason in (
    'harassment', 'hate_speech', 'spam', 'misinformation',
    'explicit_content', 'impersonation', 'illegal_content', 'other'
  )),
  created_at timestamptz not null default now(),
  constraint content_reports_unique_report unique (reporter_id, content_type, content_id)
);

create index if not exists content_reports_reported_user_idx
  on public.content_reports (reported_user_id);

create index if not exists content_reports_content_idx
  on public.content_reports (content_type, content_id);

alter table public.content_reports enable row level security;

-- Users may create reports only as themselves.
drop policy if exists "Users can report content as themselves" on public.content_reports;
create policy "Users can report content as themselves"
on public.content_reports
for insert
to authenticated
with check (reporter_id = auth.uid());

-- Intentionally no select/update/delete policy for the authenticated/anon
-- roles — ordinary users must not be able to read other users' (or even their
-- own) moderation reports. Review happens via the Supabase dashboard /
-- service-role access, which bypasses RLS.

-- ── blocked_users ───────────────────────────────────────────────────────────
-- One row per (blocker, blocked) pair. A user can only ever see and manage
-- their OWN blocks (rows where they are the blocker) — this is what
-- guarantees a blocked user is never told who blocked them; they have no RLS
-- access to rows where they are the target.

create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocked_users_no_self_block check (blocker_id <> blocked_id)
);

create unique index if not exists blocked_users_unique_pair
  on public.blocked_users (blocker_id, blocked_id);

create index if not exists blocked_users_blocked_idx
  on public.blocked_users (blocked_id);

alter table public.blocked_users enable row level security;

drop policy if exists "Users can view their own blocks" on public.blocked_users;
create policy "Users can view their own blocks"
on public.blocked_users
for select
to authenticated
using (blocker_id = auth.uid());

drop policy if exists "Users can create their own blocks" on public.blocked_users;
create policy "Users can create their own blocks"
on public.blocked_users
for insert
to authenticated
with check (blocker_id = auth.uid() and blocked_id <> auth.uid());

drop policy if exists "Users can remove their own blocks" on public.blocked_users;
create policy "Users can remove their own blocks"
on public.blocked_users
for delete
to authenticated
using (blocker_id = auth.uid());
