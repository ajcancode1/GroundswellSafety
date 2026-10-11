-- PROPOSED — NOT EXECUTED. Review before running in the Supabase SQL Editor.
--
-- STATUS: confirmation table identified (public.report_confirmations —
-- id, report_id, user_id, created_at) and now handled below. Still open: the
-- full FK/cascade results from supabase/readonly_schema_inspection.sql
-- haven't been shared yet. That doesn't block correctness here — every table
-- this function touches is deleted explicitly, not via assumed cascade — but
-- it's still worth confirming before deployment in case some other,
-- currently-unknown table holds a RESTRICT/NO ACTION FK into one of these
-- rows (see OPEN ITEM below).
--
-- Purpose: give the `delete-account` Edge Function (see
-- supabase/functions/delete-account/index.ts) a single atomic transaction for
-- deleting a user's application data, instead of several separate REST
-- deletes that could partially fail out of order.
--
-- Security model:
--   - SECURITY DEFINER: runs with the privileges of the function owner, so it
--     can delete from `beach_chat_messages` even though that table currently
--     has NO delete policy for regular users (see supabase/beach_chat_messages.sql
--     — select/insert only, by design, for the MVP chat feature).
--   - The user to delete is taken exclusively from auth.uid() — the Postgres/
--     PostgREST session's own verified JWT claim. No parameter is accepted,
--     so this function can never be used to delete someone else's data,
--     regardless of who calls it or what they pass.
--   - `set search_path = ''` (empty, not just pinned to `public`) is the
--     stronger of the two common hardening patterns for SECURITY DEFINER
--     functions: with an empty search_path, nothing resolves implicitly, so
--     every table AND every built-in type must be schema-qualified inside the
--     function body (see `pg_catalog.uuid` below) — this closes the
--     search-path-hijacking class of attack more completely than pinning to
--     `public`, since a caller can't get anything to resolve from an
--     unexpected schema even if `public` itself were somehow compromised.
--   - auth.uid() and every table reference in the body are fully schema-
--     qualified for the same reason.
--   - EXECUTE is revoked from PUBLIC and from `anon` explicitly (the PUBLIC
--     revoke already implies anon has nothing, but both are stated for
--     clarity/defense-in-depth), and granted only to `authenticated`.
--     Anonymous/unauthenticated roles cannot call this at all, and even if
--     they somehow did, auth.uid() would be NULL and the function raises.
--
-- Must be called by a client scoped to the deleting user's own JWT (NOT the
-- service-role client) so that auth.uid() resolves to that user. The Edge
-- Function calls this first, then performs supabase.auth.admin.deleteUser()
-- as a separate, final step (which requires the service-role key and cannot
-- be done from inside a Postgres function).
--
-- Deletion order and why: report_confirmations rows are removed in two
-- passes before public.user_reports is touched at all —
--   1. confirmations this user made on ANYONE's reports (user_id = uid), and
--   2. confirmations OTHERS made on THIS user's reports (report_id in this
--      user's own report ids) — these would otherwise be orphaned (or, if
--      report_confirmations.report_id turns out to carry a RESTRICT/NO ACTION
--      FK to user_reports.id, would make the subsequent user_reports delete
--      fail outright).
-- Only once both are clear does the function delete user_reports itself,
-- then profiles last among the application tables.
--
-- OPEN ITEM — foreign keys / cascade behavior beyond report_confirmations:
-- still unconfirmed for the rest of the schema. This function does not rely
-- on any assumed cascade regardless — every table listed here is deleted
-- explicitly — so it remains correct either way. The residual risk the full
-- inspection is meant to rule out: some other, still-unknown table holding a
-- FK into profiles/user_reports/etc. with ON DELETE RESTRICT/NO ACTION that
-- this function doesn't yet account for.

create or replace function public.delete_own_account_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid pg_catalog.uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  -- Confirmations must be cleared before user_reports is touched (see note above).
  delete from public.report_confirmations where user_id = uid;
  delete from public.report_confirmations
    where report_id in (
      select id from public.user_reports where user_id = uid
    );

  delete from public.spot_hypes where user_id = uid;
  delete from public.saved_spots where user_id = uid;
  delete from public.beach_chat_messages where user_id = uid;
  delete from public.user_reports where user_id = uid;
  delete from public.profiles where id = uid;
end;
$$;

revoke all on function public.delete_own_account_data() from public;
revoke all on function public.delete_own_account_data() from anon;
grant execute on function public.delete_own_account_data() to authenticated;
