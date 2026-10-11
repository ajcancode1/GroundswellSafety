-- Username privacy fix — public.profiles.username
-- NOT EXECUTED — run once in the Supabase SQL Editor (Project > SQL Editor >
-- New query). Transactional (BEGIN/COMMIT): applies atomically or not at
-- all. Idempotent: safe to run more than once.
--
-- Problem: some public.profiles.username values are historically email
-- addresses. Community Top Reporters, Blocked Users, and Local Chat all
-- display `username` verbatim to other users, so this has been exposing
-- some users' email addresses publicly. This file:
--   1. Nulls out every existing email-shaped username (defense in depth —
--      the app itself now also treats any email-shaped username as invalid
--      and falls back to "Anonymous Local", never displaying it, but the
--      underlying bad data should not remain in the table either).
--   1b. Defensively de-duplicates any pre-existing case-insensitive
--       username collisions before step 3 adds a uniqueness constraint,
--       so this migration cannot fail on unexpected existing data.
--   2. Adds a CHECK constraint so no future username can be email-shaped or
--      outside the 3-20 char letters/numbers/underscore format. NULL
--      (no username chosen) remains explicitly allowed.
--   3. Adds a case-insensitive UNIQUE index on username.
--   4. Revokes SELECT on public.profiles from anon/authenticated and
--      re-grants SELECT scoped to (id, username) only.
--
-- Preserves everything else: no rows are deleted, no user IDs change, and
-- this file does not touch public.user_reports, public.beach_chat_messages,
-- public.content_reports, public.blocked_users, public.saved_spots,
-- public.spot_hypes, public.delete_own_account_data(), the delete-account
-- Edge Function, any INSERT/UPDATE policy on profiles, or any trigger.
--
-- NOTE on why step 4 is a column-level GRANT change rather than an RLS
-- policy change: this environment has no Supabase dashboard/service-role
-- access, so the actual current row-level SELECT policy on public.profiles
-- could not be inspected directly before writing this file. Rather than
-- guess at and rewrite an unknown policy (real risk of breaking the
-- already-working sign-up/sign-in flow, which upserts this table), step 4
-- uses a column-level privilege restriction instead. Column privileges are
-- checked independently of, and prior to, row-level policies — so this
-- closes the email-read vector unconditionally, regardless of whatever the
-- row-level policy currently is, without touching or needing to know it.
-- Every current SELECT of public.profiles in the app (the sign-up upsert's
-- own `.select('id')`, CommunityScreen, src/lib/moderation.ts,
-- src/lib/supabaseService.ts's getMyProfile/updateUsername) already only
-- ever requests `id` and/or `username`, so this is a no-op for the app's
-- existing behavior and required no query changes.
-- If a stricter row-level fix later turns out to be needed too (e.g. if
-- `profiles` SELECT is currently unrestricted at the row level and you want
-- to also prevent one authenticated user from reading arbitrary *rows* of
-- other users' `id`/`username` outside the intentionally-public Community/
-- Blocked-Users/chat lookups), that would require inspecting the live
-- `pg_policies` entries for public.profiles first — deliberately left out of
-- this file rather than guessed at.

begin;

-- 1. Null out existing email-shaped usernames.
update public.profiles
set username = null
where username is not null
  and (
    username ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    or username like '%@%'
  );

-- 1b. Defensive de-duplication ahead of the unique index in step 3. Keeps
-- one row per case-insensitive username value (deterministic by id) and
-- nulls out the rest. Idempotent: a second run finds no remaining
-- duplicates and updates zero rows.
with dupes as (
  select id,
         row_number() over (partition by lower(username) order by id) as rn
  from public.profiles
  where username is not null
)
update public.profiles p
set username = null
from dupes d
where p.id = d.id
  and d.rn > 1;

-- 2. Format constraint — 3-20 chars, letters/numbers/underscore only.
-- NULL (no username chosen yet) remains allowed.
alter table public.profiles
  drop constraint if exists profiles_username_format;

alter table public.profiles
  add constraint profiles_username_format
  check (
    username is null
    or username ~ '^[A-Za-z0-9_]{3,20}$'
  );

-- 3. Case-insensitive uniqueness. Postgres treats NULL as distinct from
-- NULL in a unique index, so any number of profiles with no username is
-- still allowed.
drop index if exists profiles_username_unique_ci;
create unique index profiles_username_unique_ci
  on public.profiles (lower(username));

-- 4. Column-level privilege fix — see NOTE above. REVOKE/GRANT are
-- idempotent; re-running this has no additional effect.
revoke select on public.profiles from anon, authenticated;
grant select (id, username) on public.profiles to anon, authenticated;

commit;
