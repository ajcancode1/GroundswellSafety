import { Alert } from 'react-native';
import { supabase } from './supabase';
import { UserReport, ReportSource } from '../data/userReports';
import { getExpiryMs } from '../utils/reportExpiry';
import { formatElapsed } from './liveData';
import { moderateText } from './textModeration';
import { validateUsername, normalizeUsername } from './publicIdentity';

function showError(fn: string, error: unknown) {
  const msg = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error);
  console.error(`[supabaseService] ${fn} ERROR:`, error);
  // Never block TestFlight/production users with a popup for a background
  // Supabase/network failure — only surface it as an alert during local dev.
  if (__DEV__) Alert.alert(`Supabase Error — ${fn}`, msg);
}

// ── Profile / Username ──────────────────────────────────────────────────────
// public.profiles only ever exposes `id` and `username` to these queries —
// email is never selected here or anywhere else in the app; it always comes
// from the Supabase Auth `user` object, not from this table. See
// supabase/username_privacy.sql for the database-level enforcement of that.

export interface Profile {
  username: string | null;
}

export async function getMyProfile(userId: string): Promise<Profile | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      if (__DEV__) console.warn('[supabaseService] getMyProfile ERROR:', error);
      return null;
    }
    return { username: (data as { username?: string | null } | null)?.username ?? null };
  } catch (e) {
    if (__DEV__) console.warn('[supabaseService] getMyProfile (exception)', e);
    return null;
  }
}

export interface UpdateUsernameResult {
  success: boolean;
  error?: string;
  username?: string;
}

const UPDATE_USERNAME_FAILURE_MESSAGE = "Couldn't save your username. Please try again.";

export async function updateUsername(userId: string, rawUsername: string): Promise<UpdateUsernameResult> {
  const validation = validateUsername(rawUsername);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }
  const normalized = normalizeUsername(rawUsername);

  // Checked immediately before the Supabase call — a rejected username is
  // never sent.
  const moderation = moderateText(normalized);
  if (!moderation.allowed) {
    return { success: false, error: moderation.message };
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .update({ username: normalized })
      .eq('id', userId)
      .select('username')
      .single();
    if (error) {
      const code = String((error as { code?: string }).code ?? '');
      if (code === '23505') {
        return { success: false, error: 'That username is already taken. Please choose another.' };
      }
      showError('updateUsername', error);
      return { success: false, error: UPDATE_USERNAME_FAILURE_MESSAGE };
    }
    if (!data) return { success: false, error: UPDATE_USERNAME_FAILURE_MESSAGE };
    return { success: true, username: String((data as { username: string }).username) };
  } catch (e) {
    showError('updateUsername (exception)', e);
    return { success: false, error: UPDATE_USERNAME_FAILURE_MESSAGE };
  }
}

const HAZARD_DISPLAY: Record<string, { emoji: string; label: string }> = {
  shark:         { emoji: '🦈', label: 'Shark Sighting' },
  rip_current:   { emoji: '🌀', label: 'Rip Current' },
  jellyfish:     { emoji: '🪼', label: 'Jellyfish' },
  water_quality: { emoji: '🦠', label: 'Water Quality' },
  beach_closed:  { emoji: '🚫', label: 'Beach Closed' },
  beach_patrol:  { emoji: '⚠️', label: 'Beach Patrol' },
  choppy:        { emoji: '🌬️', label: 'Choppy' },
  fire_risk:     { emoji: '🔥', label: 'Fire Risk' },
  deer_ticks:    { emoji: '🦌', label: 'Deer Ticks' },
  snake:         { emoji: '🐍', label: 'Snake Sighting' },
  wet_trail:     { emoji: '🌧️', label: 'Wet Trail' },
  icy_path:      { emoji: '🧊', label: 'Icy Path' },
  lightning:     { emoji: '⚡', label: 'Lightning' },
  crowded:       { emoji: '👥', label: 'Crowded' },
  parking_full:  { emoji: '🅿️', label: 'Parking Full' },
  general:       { emoji: '📍', label: 'General Note' },
  high_wind:     { emoji: '🌬️', label: 'High Wind' },
};

function dbRowToUserReport(row: Record<string, unknown>): UserReport {
  const hazardKey = String(row.report_type ?? row.hazard_key ?? 'general');
  const display = HAZARD_DISPLAY[hazardKey] ?? { emoji: '📍', label: hazardKey };
  const rawCreatedAt = new Date(String(row.created_at)).getTime();
  const createdAt = isFinite(rawCreatedAt) ? rawCreatedAt : Date.now();
  const rawExpiresAt = row.expires_at ? new Date(String(row.expires_at)).getTime() : NaN;
  const expiresAt = isFinite(rawExpiresAt) ? rawExpiresAt : createdAt + getExpiryMs(hazardKey);
  const confirmCount = Number(row.confirmation_count ?? 0);
  const source: ReportSource = confirmCount >= 2 ? 'confirmed' : 'community';

  return {
    id: String(row.id),
    spotId: String(row.spot_id),
    type: (String(row.spot_type ?? 'surf')) as 'surf' | 'hike',
    emoji: display.emoji,
    label: display.label,
    hazardKey,
    coordinate: {
      latitude: Number(row.latitude ?? 0),
      longitude: Number(row.longitude ?? 0),
    },
    timestamp: formatElapsed(createdAt),
    createdAt,
    expiresAt,
    source,
    note: row.note ? String(row.note) : undefined,
    confirmationCount: confirmCount,
    sessionId: row.session_id ? String(row.session_id) : undefined,
    userId: row.user_id ? String(row.user_id) : undefined,
  };
}

const isValidCoordNum = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' && typeof lng === 'number' &&
  isFinite(lat) && isFinite(lng) &&
  lat !== 0 && lng !== 0 &&
  lat >= -90 && lat <= 90 &&
  lng >= -180 && lng <= 180;

export function normalizeReportForMap(report: unknown): UserReport | null {
  if (!report || typeof report !== 'object') return null;
  const r = report as Record<string, unknown>;

  const id = r.id != null ? String(r.id) : '';
  if (!id) {
    if (__DEV__) console.warn('[normalizeReportForMap] SKIP missing id', r);
    return null;
  }

  // Accept coordinate shapes: { coordinate: { latitude, longitude } }, { latitude, longitude }, { lat, lng }
  const coordObj = (r.coordinate && typeof r.coordinate === 'object') ? r.coordinate as Record<string, unknown> : null;
  const rawLat = coordObj?.latitude ?? r.latitude ?? r.lat;
  const rawLng = coordObj?.longitude ?? r.longitude ?? r.lng;
  const latitude = typeof rawLat === 'number' ? rawLat : undefined;
  const longitude = typeof rawLng === 'number' ? rawLng : undefined;

  if (!isValidCoordNum(latitude, longitude)) {
    if (__DEV__) console.warn('[normalizeReportForMap] SKIP invalid coordinates', id, latitude, longitude);
    return null;
  }

  const hazardKey = String(r.hazardKey ?? r.hazard_key ?? r.report_type ?? 'general');
  const display = HAZARD_DISPLAY[hazardKey] ?? { emoji: '📍', label: hazardKey };
  const rawType = String(r.type ?? r.spot_type ?? 'surf');
  const safeType: 'surf' | 'hike' = rawType === 'hike' ? 'hike' : 'surf';
  const rawSource = r.source;
  const safeSource: ReportSource =
    rawSource === 'official' || rawSource === 'confirmed' ? rawSource : 'community';
  const rawCreatedAt = typeof r.createdAt === 'number' ? r.createdAt : NaN;
  const createdAt = isFinite(rawCreatedAt) ? rawCreatedAt : Date.now();
  const rawExpiresAt = typeof r.expiresAt === 'number' ? r.expiresAt : NaN;
  const expiresAt = isFinite(rawExpiresAt) ? rawExpiresAt : createdAt + getExpiryMs(hazardKey);

  const normalized: UserReport = {
    id,
    spotId: String(r.spotId ?? r.spot_id ?? ''),
    type: safeType,
    emoji: String(r.emoji ?? display.emoji),
    label: String(r.label ?? display.label),
    hazardKey,
    coordinate: { latitude: latitude as number, longitude: longitude as number },
    timestamp: String(r.timestamp ?? 'recently'),
    createdAt,
    expiresAt,
    source: safeSource,
    note: r.note != null ? String(r.note) : undefined,
    confirmationCount: typeof r.confirmationCount === 'number' ? r.confirmationCount : 0,
    sessionId: r.sessionId != null ? String(r.sessionId) : undefined,
    userId: r.userId != null ? String(r.userId) : undefined,
  };
  return normalized;
}

const HYPE_COUNT_TIMEOUT_MS = 8000;

// `silent` is kept for call-site compatibility but no longer changes behavior:
// getHypeCount never blocks the user with an alert — network/Supabase failures
// always fall back to a count of 0 and are logged with console.warn only.
export async function getHypeCount(spotId: string, spotType: 'surf' | 'hike', silent = false): Promise<number> {
  void silent;
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('getHypeCount timed out')), HYPE_COUNT_TIMEOUT_MS),
    );
    const result = await Promise.race([
      supabase.rpc('get_hype_count', { p_spot_id: spotId, p_spot_type: spotType }),
      timeout,
    ]);
    if (result.error) {
      console.warn('[supabaseService] getHypeCount ERROR:', result.error);
      return 0;
    }
    const val = Number(result.data ?? 0);
    return isNaN(val) ? 0 : val;
  } catch (e) {
    console.warn('[supabaseService] getHypeCount ERROR:', e);
    return 0;
  }
}

export async function addHype(
  spotId: string,
  spotType: 'surf' | 'hike',
  userId?: string | null,
  sessionId?: string,
): Promise<number> {
  const payload = { spot_id: spotId, spot_type: spotType, user_id: userId ?? null, session_id: sessionId ?? null };
  if (__DEV__) console.log('[supabaseService] addHype request:', JSON.stringify(payload));
  try {
    const result = await supabase.from('spot_hypes').insert(payload);
    if (__DEV__) console.log('[supabaseService] addHype response:', JSON.stringify(result));
    if (result.error) {
      const code = String((result.error as any).code ?? '');
      const msg = String(result.error.message ?? '').toLowerCase();
      const isDuplicate = code === '23505' || msg.includes('already hyped') || msg.includes('duplicate key') || msg.includes('unique constraint');
      if (!isDuplicate) {
        showError('addHype', result.error);
      }
    }
  } catch (e) { showError('addHype (exception)', e); }
  return getHypeCount(spotId, spotType);
}

export interface ReportPayload {
  spotId: string;
  spotType: 'surf' | 'hike';
  hazardKey: string;
  note: string;
  latitude?: number;
  longitude?: number;
  userId?: string | null;
  sessionId?: string;
}

const EMOJI_MAP: Record<string, string> = {
  shark: '🦈', rip_current: '🌀', jellyfish: '🪼', water_quality: '🦠',
  beach_closed: '🚫', beach_patrol: '⚠️', choppy: '🌬️', deer_ticks: '🦌',
  snake: '🐍', wet_trail: '🌧️', icy_path: '🧊', lightning: '⚡',
  fire_risk: '🔥', high_wind: '🌬️', crowded: '👥', parking_full: '🅿️',
  general: '📍',
};

const SUBMIT_REPORT_FAILURE_MESSAGE = "Couldn't submit your report. Please try again.";

export async function submitReport(payload: ReportPayload): Promise<{ success: boolean; error?: string }> {
  // Checked immediately before the Supabase call — a rejected note is never sent.
  const noteCheck = moderateText(payload.note);
  if (!noteCheck.allowed) {
    return { success: false, error: noteCheck.message };
  }

  const expiresAt = new Date(Date.now() + getExpiryMs(payload.hazardKey)).toISOString();
  const emoji = EMOJI_MAP[payload.hazardKey] ?? HAZARD_DISPLAY[payload.hazardKey]?.emoji ?? '📍';
  const row = {
    spot_id: payload.spotId,
    spot_type: payload.spotType,
    report_type: payload.hazardKey,
    emoji,
    note: payload.note || '',
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    user_id: payload.userId ?? null,
    session_id: payload.sessionId ?? null,
    expires_at: expiresAt,
  };
  try {
    const { data, error } = await supabase.from('user_reports').insert(row).select('*').single();
    if (error) { showError('submitReport', error); return { success: false, error: SUBMIT_REPORT_FAILURE_MESSAGE }; }
    // `data` confirms the row was actually committed — this is the only point
    // at which the caller may treat the report as successfully submitted.
    if (!data) return { success: false, error: SUBMIT_REPORT_FAILURE_MESSAGE };
    return { success: true };
  } catch (e) { showError('submitReport (exception)', e); return { success: false, error: SUBMIT_REPORT_FAILURE_MESSAGE }; }
}

const GET_ACTIVE_REPORTS_TIMEOUT_MS = 8000;

// Throws on a genuine fetch failure (RPC error, timeout, network exception) instead
// of swallowing it to an empty array — callers need to tell "confirmed zero active
// reports" apart from "we couldn't reach Supabase" so they don't show an empty
// state (or a demo fallback) for what is actually a failed request.
export async function getActiveReports(spotId: string, spotType: 'surf' | 'hike'): Promise<UserReport[]> {
  const params = { p_spot_id: spotId, p_spot_type: spotType };
  if (__DEV__) console.log('[supabaseService] getActiveReports request:', params);
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('getActiveReports timed out')), GET_ACTIVE_REPORTS_TIMEOUT_MS),
  );
  const result = await Promise.race([supabase.rpc('get_active_reports', params), timeout]);
  if (__DEV__) console.log('[supabaseService] getActiveReports response:', JSON.stringify(result));
  if (result.error) {
    console.warn('[supabaseService] getActiveReports ERROR:', result.error.message ?? result.error);
    throw new Error(`getActiveReports failed: ${result.error.message ?? 'unknown error'}`);
  }
  return ((result.data as Record<string, unknown>[]) ?? []).map(dbRowToUserReport);
}

export async function confirmReport(reportId: string, userId: string): Promise<boolean> {
  const params = { p_report_id: reportId, p_user_id: userId };
  try {
    const result = await supabase.rpc('confirm_report', params);
    if (result.error) { showError('confirmReport', result.error); return false; }
    return true;
  } catch (e) { showError('confirmReport (exception)', e); return false; }
}

export async function deleteReport(
  reportId: string,
  sessionId: string,
  userId?: string | null,
): Promise<boolean> {
  try {
    const q = supabase.from('user_reports').delete().eq('id', reportId);
    const { error } = userId
      ? await q.or(`session_id.eq.${sessionId},user_id.eq.${userId}`)
      : await q.eq('session_id', sessionId);
    if (error) { showError('deleteReport', error); return false; }
    return true;
  } catch (e) { showError('deleteReport (exception)', e); return false; }
}

// ── Saved Spots ────────────────────────────────────────────────────────────

export interface SavedSpot {
  id: string;
  userId: string;
  spotId: string;
  spotType: 'surf' | 'hike';
  createdAt: number;
}

export async function saveSpot(userId: string, spotId: string, spotType: 'surf' | 'hike'): Promise<boolean> {
  try {
    const { error } = await supabase.from('saved_spots').insert({
      user_id: userId,
      spot_id: spotId,
      spot_type: spotType,
    });
    if (error) { showError('saveSpot', error); return false; }
    return true;
  } catch (e) { showError('saveSpot (exception)', e); return false; }
}

export async function unsaveSpot(userId: string, spotId: string, spotType: 'surf' | 'hike'): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('saved_spots')
      .delete()
      .eq('user_id', userId)
      .eq('spot_id', spotId)
      .eq('spot_type', spotType);
    if (error) { showError('unsaveSpot', error); return false; }
    return true;
  } catch (e) { showError('unsaveSpot (exception)', e); return false; }
}

export async function getSavedSpots(userId: string): Promise<SavedSpot[]> {
  try {
    const { data, error } = await supabase
      .from('saved_spots')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) { showError('getSavedSpots', error); return []; }
    return ((data as Record<string, unknown>[]) ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      spotId: String(row.spot_id),
      spotType: String(row.spot_type) as 'surf' | 'hike',
      createdAt: new Date(String(row.created_at)).getTime(),
    }));
  } catch (e) { showError('getSavedSpots (exception)', e); return []; }
}

export async function isSpotSaved(userId: string, spotId: string, spotType: 'surf' | 'hike'): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('saved_spots')
      .select('id')
      .eq('user_id', userId)
      .eq('spot_id', spotId)
      .eq('spot_type', spotType)
      .maybeSingle();
    if (error) return false;
    return data !== null;
  } catch { return false; }
}

// ── My Reports ─────────────────────────────────────────────────────────────

export interface MyReport {
  id: string;
  spotId: string;
  spotType: 'surf' | 'hike';
  hazardKey: string;
  emoji: string;
  label: string;
  note?: string;
  createdAt: number;
  expiresAt: number;
}

export async function getMyReports(userId: string): Promise<MyReport[]> {
  try {
    const { data, error } = await supabase
      .from('user_reports')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) { showError('getMyReports', error); return []; }
    return ((data as Record<string, unknown>[]) ?? []).map((row) => {
      const hazardKey = String(row.report_type ?? 'general');
      const display = HAZARD_DISPLAY[hazardKey] ?? { emoji: '📍', label: hazardKey };
      const createdAt = new Date(String(row.created_at)).getTime();
      const expiresAt = row.expires_at
        ? new Date(String(row.expires_at)).getTime()
        : createdAt + getExpiryMs(hazardKey);
      return {
        id: String(row.id),
        spotId: String(row.spot_id),
        spotType: String(row.spot_type ?? 'surf') as 'surf' | 'hike',
        hazardKey,
        emoji: display.emoji,
        label: display.label,
        note: row.note ? String(row.note) : undefined,
        createdAt,
        expiresAt,
      };
    });
  } catch (e) { showError('getMyReports (exception)', e); return []; }
}

// ── Local Chat (beach_chat_messages) ────────────────────────────────────────
// Requires the `beach_chat_messages` table — see supabase/beach_chat_messages.sql.
// If that table doesn't exist yet, every function here fails soft (empty list /
// { success: false }) so the rest of the app is unaffected.

export interface BeachChatMessage {
  id: string;
  spot_id: string;
  message: string;
  display_name: string | null;
  user_id?: string | null;
  created_at: string;
}

const GET_CHAT_MESSAGES_TIMEOUT_MS = 8000;
const CHAT_MESSAGE_MAX_LEN = 180;

function dbRowToBeachChatMessage(row: Record<string, unknown>): BeachChatMessage {
  return {
    id: String(row.id),
    spot_id: String(row.spot_id ?? ''),
    message: String(row.message ?? ''),
    display_name: row.display_name != null ? String(row.display_name) : null,
    user_id: row.user_id != null ? String(row.user_id) : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function getBeachChatMessages(spotId: string, limit = 25): Promise<BeachChatMessage[]> {
  const safeSpotId = typeof spotId === 'string' ? spotId.trim() : '';
  if (!safeSpotId) return [];
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('getBeachChatMessages timed out')), GET_CHAT_MESSAGES_TIMEOUT_MS),
    );
    const result = await Promise.race([
      supabase
        .from('beach_chat_messages')
        .select('*')
        .eq('spot_id', safeSpotId)
        .order('created_at', { ascending: false })
        .limit(limit),
      timeout,
    ]);
    if (result.error) {
      console.warn('[supabaseService] getBeachChatMessages ERROR:', result.error);
      return [];
    }
    return ((result.data as Record<string, unknown>[]) ?? []).map(dbRowToBeachChatMessage);
  } catch (e) {
    console.warn('[supabaseService] getBeachChatMessages ERROR:', e);
    return [];
  }
}

// Small, non-invasive spam guard — not content moderation, just keeps the
// MVP from being an obvious spam target for a link-only post. Content-based
// rejection (hate speech, explicit content, threats, harassment, repetitive
// spam) is handled by the shared moderateText() utility below.
function looksLikeLinkOnlyMessage(message: string): boolean {
  const hasUrl = /https?:\/\/\S+|www\.\S+/i.test(message);
  if (!hasUrl) return false;
  const withoutUrls = message.replace(/https?:\/\/\S+|www\.\S+/gi, '').trim();
  return withoutUrls.length < 3;
}

// ── Account Deletion ────────────────────────────────────────────────────────
// Invokes the `delete-account` Edge Function. supabase-js automatically attaches
// the caller's current session as the Authorization header, so the target user
// is derived server-side from the verified JWT — this call never sends a user
// id, and the function only ever deletes the caller's own account.

export async function deleteAccount(): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('delete-account', {
      method: 'POST',
    });
    if (error) {
      if (__DEV__) console.warn('[supabaseService] deleteAccount ERROR:', error.message ?? error);
      return { success: false, error: "We couldn't delete your account. Please try again." };
    }
    if (data && (data as { success?: boolean }).success) {
      return { success: true };
    }
    return { success: false, error: "We couldn't delete your account. Please try again." };
  } catch (e) {
    if (__DEV__) console.warn('[supabaseService] deleteAccount (exception)', e);
    return { success: false, error: "We couldn't delete your account. Please try again." };
  }
}

export async function sendBeachChatMessage(params: {
  spotId: string;
  message: string;
  displayName?: string | null;
  userId?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const spotId = typeof params.spotId === 'string' ? params.spotId.trim() : '';
  const message = typeof params.message === 'string' ? params.message.trim() : '';

  if (!spotId) return { success: false, error: 'Missing beach.' };
  if (!message) return { success: false, error: 'Message is empty.' };
  if (message.length > CHAT_MESSAGE_MAX_LEN) return { success: false, error: 'Message is too long.' };
  if (looksLikeLinkOnlyMessage(message)) return { success: false, error: 'Message looks like spam.' };

  // Checked immediately before the Supabase call — a rejected message is
  // never sent. There is currently no active UI path that sets a non-null
  // displayName, but this is checked defensively since it's also a public,
  // user-written field.
  const displayName = params.displayName?.trim() || null;
  const messageCheck = moderateText(message);
  if (!messageCheck.allowed) return { success: false, error: messageCheck.message };
  if (displayName) {
    const nameCheck = moderateText(displayName);
    if (!nameCheck.allowed) return { success: false, error: nameCheck.message };
  }

  const row = {
    spot_id: spotId,
    message,
    display_name: displayName,
    user_id: params.userId ?? null,
  };

  try {
    const { error } = await supabase.from('beach_chat_messages').insert(row);
    if (error) {
      console.warn('[supabaseService] sendBeachChatMessage ERROR:', error);
      return { success: false, error: 'Could not send message.' };
    }
    return { success: true };
  } catch (e) {
    console.warn('[supabaseService] sendBeachChatMessage ERROR:', e);
    return { success: false, error: 'Could not send message.' };
  }
}
