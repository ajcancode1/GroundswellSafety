import { supabase } from './supabase';
import { getSafePublicName } from './publicIdentity';

// Requires the `content_reports` / `blocked_users` tables — see
// supabase/moderation_and_blocking.sql. If those tables don't exist yet,
// every function here fails soft (empty set / { success: false }) so the
// rest of the app is unaffected.

export type ReportedContentType = 'chat_message' | 'safety_report' | 'community_post';

export type ReportReason =
  | 'harassment'
  | 'hate_speech'
  | 'spam'
  | 'misinformation'
  | 'explicit_content'
  | 'impersonation'
  | 'illegal_content'
  | 'other';

export const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'harassment', label: 'Threats or harassment' },
  { key: 'hate_speech', label: 'Hate speech' },
  { key: 'spam', label: 'Spam' },
  { key: 'misinformation', label: 'Dangerous misinformation' },
  { key: 'impersonation', label: 'Impersonation' },
  { key: 'explicit_content', label: 'Sexually explicit content' },
  { key: 'illegal_content', label: 'Illegal content' },
  { key: 'other', label: 'Other' },
];

function logError(fn: string, error: unknown) {
  console.warn(`[moderation] ${fn} ERROR:`, error);
}

// ── Report Content ──────────────────────────────────────────────────────────

export interface ReportContentParams {
  reporterId: string;
  reportedUserId?: string | null;
  contentType: ReportedContentType;
  contentId: string;
  reason: ReportReason;
}

export async function reportContent(params: ReportContentParams): Promise<{ success: boolean; error?: string }> {
  if (!params.reporterId) {
    return { success: false, error: 'Please sign in to report content.' };
  }
  if (params.reportedUserId && params.reportedUserId === params.reporterId) {
    return { success: false, error: "You can't report your own content." };
  }
  const row = {
    reporter_id: params.reporterId,
    reported_user_id: params.reportedUserId ?? null,
    content_type: params.contentType,
    content_id: String(params.contentId),
    reason: params.reason,
  };
  try {
    const { error } = await supabase.from('content_reports').insert(row);
    if (error) {
      const code = String((error as { code?: string }).code ?? '');
      if (code === '23505') {
        return { success: false, error: "You've already reported this." };
      }
      logError('reportContent', error);
      return { success: false, error: "Couldn't submit your report. Please try again." };
    }
    return { success: true };
  } catch (e) {
    logError('reportContent (exception)', e);
    return { success: false, error: "Couldn't submit your report. Please try again." };
  }
}

// ── Block / Unblock ─────────────────────────────────────────────────────────

export async function blockUser(blockerId: string, blockedUserId: string): Promise<{ success: boolean; error?: string }> {
  if (!blockerId) return { success: false, error: 'Please sign in to block users.' };
  if (blockerId === blockedUserId) return { success: false, error: "You can't block yourself." };
  try {
    const { error } = await supabase.from('blocked_users').insert({
      blocker_id: blockerId,
      blocked_id: blockedUserId,
    });
    if (error) {
      const code = String((error as { code?: string }).code ?? '');
      if (code === '23505') {
        // Already blocked — treat as success, this call is idempotent.
        return { success: true };
      }
      logError('blockUser', error);
      return { success: false, error: "Couldn't block this user. Please try again." };
    }
    return { success: true };
  } catch (e) {
    logError('blockUser (exception)', e);
    return { success: false, error: "Couldn't block this user. Please try again." };
  }
}

export async function unblockUser(blockerId: string, blockedUserId: string): Promise<{ success: boolean; error?: string }> {
  if (!blockerId) return { success: false, error: 'Please sign in to manage blocked users.' };
  try {
    const { error } = await supabase
      .from('blocked_users')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedUserId);
    if (error) {
      logError('unblockUser', error);
      return { success: false, error: "Couldn't unblock this user. Please try again." };
    }
    return { success: true };
  } catch (e) {
    logError('unblockUser (exception)', e);
    return { success: false, error: "Couldn't unblock this user. Please try again." };
  }
}

const BLOCKED_IDS_TIMEOUT_MS = 6000;

// Used to filter blocked users' content out of chat/report lists. Always
// resolves (never throws) — a fetch failure just means nothing is filtered
// this pass rather than crashing or hanging the caller.
export async function getBlockedUserIds(userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('getBlockedUserIds timed out')), BLOCKED_IDS_TIMEOUT_MS),
    );
    const result = await Promise.race([
      supabase.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
      timeout,
    ]);
    if (result.error) {
      logError('getBlockedUserIds', result.error);
      return new Set();
    }
    const rows = (result.data as { blocked_id: string }[] | null) ?? [];
    return new Set(rows.map((r) => r.blocked_id));
  } catch (e) {
    logError('getBlockedUserIds (exception)', e);
    return new Set();
  }
}

export interface BlockedUser {
  id: string; // blocked_users row id
  blockedUserId: string;
  displayName: string;
  createdAt: number;
}

// Two-step fetch (blocks, then profiles by id) rather than a PostgREST embed —
// keeps this independent of whatever FK constraint name Postgres assigns, and
// matches the pattern already used by CommunityScreen for reporter names.
export async function getBlockedUsers(userId: string): Promise<BlockedUser[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('blocked_users')
      .select('id, blocked_id, created_at')
      .eq('blocker_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      logError('getBlockedUsers', error);
      return [];
    }
    const rows = (data as { id: string; blocked_id: string; created_at: string }[] | null) ?? [];
    if (rows.length === 0) return [];

    const blockedIds = rows.map((r) => r.blocked_id);
    const { data: profileRows } = await supabase
      .from('profiles')
      .select('id, username')
      .in('id', blockedIds);
    const profileMap = new Map<string, string | undefined>();
    for (const p of (profileRows as { id: string; username?: string }[] | null) ?? []) {
      profileMap.set(p.id, p.username);
    }

    return rows.map((r) => ({
      id: r.id,
      blockedUserId: r.blocked_id,
      displayName: getSafePublicName(profileMap.get(r.blocked_id)),
      createdAt: new Date(r.created_at).getTime(),
    }));
  } catch (e) {
    logError('getBlockedUsers (exception)', e);
    return [];
  }
}
