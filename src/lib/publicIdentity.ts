// Shared helpers for the one public identity field this app has:
// public.profiles.username. Used by every surface that displays another
// user's name (Community leaderboard, Blocked Users, Local Chat) and by the
// username-editing flow (EditProfileScreen, ChooseUsernameModal).
//
// Never derive a public display name from a user's email address — this
// file exists specifically because some historical profiles.username values
// were email addresses, which must never be shown to other users.

export const ANONYMOUS_PUBLIC_NAME = 'Anonymous Local';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

// Letters, numbers, and underscores only — matches the CHECK constraint in
// supabase/username_privacy.sql. Keep these two definitions in sync.
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

const EMAIL_LIKE_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Treats anything containing "@", or matching a full email shape, as
// email-like. Deliberately broad (the bare "@" check) — a stray "@" in a
// name is not a real use case worth protecting, whereas under-detecting an
// email address is a real privacy failure.
export function isEmailLike(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (v.includes('@')) return true;
  return EMAIL_LIKE_REGEX.test(v);
}

// Strips a leading "@" (if the user typed one) and surrounding whitespace.
// Does not change case — usernames are stored case-preserving; uniqueness
// and comparison are handled case-insensitively separately (see
// usernamesEqual and the database's case-insensitive unique index).
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export interface UsernameValidation {
  valid: boolean;
  error?: string;
}

// Validates a normalized username against the same rules enforced at the
// database level (supabase/username_privacy.sql). Client-side validation is
// a UX convenience only — the database is the source of truth.
export function validateUsername(raw: string): UsernameValidation {
  const value = normalizeUsername(raw);
  if (!value) {
    return { valid: false, error: 'Username is required.' };
  }
  if (isEmailLike(value)) {
    return { valid: false, error: "Username can't look like an email address." };
  }
  if (!USERNAME_PATTERN.test(value)) {
    return {
      valid: false,
      error: `Use ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} letters, numbers, or underscores.`,
    };
  }
  return { valid: true };
}

export function usernamesEqual(a: string, b: string): boolean {
  return normalizeUsername(a).toLowerCase() === normalizeUsername(b).toLowerCase();
}

// The single source of truth for "what name do we show for this user
// publicly." Any value that is missing, blank, email-like, or otherwise
// fails the username format is treated as absent — callers never see a raw,
// unsanitized value out of this function.
export function getSafePublicName(rawUsername: string | null | undefined): string {
  if (!rawUsername) return ANONYMOUS_PUBLIC_NAME;
  const trimmed = rawUsername.trim();
  if (!trimmed) return ANONYMOUS_PUBLIC_NAME;
  if (isEmailLike(trimmed)) return ANONYMOUS_PUBLIC_NAME;
  if (!USERNAME_PATTERN.test(trimmed)) return ANONYMOUS_PUBLIC_NAME;
  return trimmed;
}
