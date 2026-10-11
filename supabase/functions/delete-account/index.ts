// PROPOSED — NOT DEPLOYED. Review the plan in the assistant's response before
// running `supabase functions deploy delete-account`.
//
// Deletes the CALLING user's own account and associated application data.
// The target user is derived exclusively from the verified JWT sent in the
// Authorization header — this function never accepts a user id, email, or
// any other account identifier from the request body. A user can only ever
// delete their own account.
//
// Deletion order:
//   1. Verify the caller's JWT (via a client scoped to their own Authorization
//      header) and read auth.uid() from it. Unauthenticated / invalid JWT -> 401.
//   2. Delete associated application records via the `delete_own_account_data()`
//      SECURITY DEFINER Postgres function (see
//      supabase/proposed_delete_own_account_function.sql), invoked through the
//      CALLER-scoped client so auth.uid() resolves correctly inside it. This
//      wraps all five table deletes in one Postgres transaction.
//   3. Only after that succeeds, delete the Auth user via the service-role
//      Admin API (supabase.auth.admin.deleteUser) — this is the last step and
//      cannot be undone.
//
// Partial-failure handling: if step 2 fails, the function returns a generic
// 500 and does NOT proceed to step 3 — the auth account still exists and the
// user is still signed in; nothing has been silently half-deleted from the
// client's perspective (though a table-level statement inside step 2 could
// have partially run before erroring, since PostgREST RPC calls are wrapped
// in a transaction by Postgres itself, this is actually atomic: either all
// five deletes in delete_own_account_data() commit or none do). If step 3
// fails (rare — e.g. Admin API hiccup), the user's application data is
// already gone but their auth login still exists; this is a genuine partial-
// failure edge case with no fully atomic fix available across Postgres and
// the separate Auth/GoTrue service without a saga/outbox pattern, which is
// out of scope here. It is logged server-side for manual follow-up.
//
// Repeated requests are safe: deleting from a table with zero matching rows
// is a no-op, and once the Auth user is gone, the caller's JWT can no longer
// pass step 1 on a retry (verification fails -> 401), so this cannot be
// re-run to any harmful effect.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
// Pinned to the exact version the RN app uses (see package.json) rather than
// an unpinned `@2` — keeps client/server SDK behavior consistent and avoids
// an unreviewed transitive upgrade silently changing this function's behavior.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    // Missing platform-provided secrets — never expose which one to the client.
    console.error('[delete-account] Missing required environment configuration');
    return jsonResponse({ error: 'Account deletion is temporarily unavailable. Please try again later.' }, 500);
  }

  // Scoped to the caller's own JWT — used only to verify identity and to run
  // the SECURITY DEFINER data-deletion function as that user (auth.uid()).
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: { user }, error: userError } = await callerClient.auth.getUser();
  if (userError || !user) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const userId = user.id; // sole source of truth — never taken from the request body

  // Step 1: delete associated application records, atomically, as this user.
  const { error: dataDeleteError } = await callerClient.rpc('delete_own_account_data');
  if (dataDeleteError) {
    console.error(`[delete-account] data deletion failed for user ${userId}:`, dataDeleteError.message);
    return jsonResponse({ error: 'We could not delete your account. Please try again.' }, 500);
  }

  // Step 2: delete the Auth user last — requires the service-role Admin API.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (authDeleteError) {
    // Application data is already gone at this point but the login remains —
    // see the partial-failure note above. Logged for manual follow-up.
    console.error(`[delete-account] auth user deletion failed for user ${userId}:`, authDeleteError.message);
    return jsonResponse({ error: 'We could not finish deleting your account. Please try again or contact support.' }, 500);
  }

  return jsonResponse({ success: true }, 200);
});
