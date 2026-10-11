// Minimum objectionable-content filter for public, user-written text (Local
// Chat messages, hazard/safety report notes, and any future public display
// name). This is intentionally NOT a broad profanity filter — ordinary
// swearing and frank safety language ("dangerous rip current", "shark
// sighting", "call emergency services") must always be allowed. It only
// blocks: hate speech / targeted slurs, explicit sexual content, credible
// direct threats, severe targeted harassment, and obvious repetitive spam.
//
// Never logs or persists the text it checks, and never reveals which term or
// pattern matched — callers only ever see a boolean plus a generic message.

export interface TextModerationResult {
  allowed: boolean;
  // Set only when allowed === false. Generic by design — never names the
  // matched category, term, or pattern.
  message?: string;
}

export const MODERATION_REJECTION_MESSAGE =
  "This content can't be posted because it may violate our Community Guidelines. Please revise it and try again.";

// ── Normalization ───────────────────────────────────────────────────────────
// Lowercases, strips accents, and maps common leetspeak substitutions so
// "sh1t", "@ss", "k!ll" etc. are evaluated the same as their plain-letter
// form. Used only for internal matching — never stored or displayed.

const LEET_SUBSTITUTIONS: [RegExp, string][] = [
  [/[@4]/g, 'a'],
  [/[3]/g, 'e'],
  [/[1!|]/g, 'i'],
  [/[0]/g, 'o'],
  [/[5$]/g, 's'],
  [/[7]/g, 't'],
];

function normalizeForMatching(input: string): string {
  let s = input.toLowerCase();
  try {
    const COMBINING_MARKS = new RegExp('[\\u0300-\\u036f]', 'g');
    s = s.normalize('NFD').replace(COMBINING_MARKS, '');
  } catch {
    // Intl/normalize unsupported in this JS engine — proceed without accent
    // stripping rather than failing the whole check.
  }
  for (const [pattern, replacement] of LEET_SUBSTITUTIONS) {
    s = s.replace(pattern, replacement);
  }
  return s;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Matches `word` as a standalone token, allowing up to 3 punctuation/space/
// underscore characters BETWEEN each of its letters (catches "f u c k",
// "f.u.c.k", "f--u--c--k"). Requires a non-letter/digit boundary (or string
// edge) immediately before and after the whole match, so this never matches
// the word embedded inside a longer, unrelated word — e.g. a slur list entry
// like "ass" will not match inside "assessment", and "cunt" will not match
// inside "Scunthorpe", because the boundary check fails when the neighboring
// character is itself a letter or digit. Deliberately avoids regex lookaround
// assertions for broad JS-engine compatibility (including Hermes).
function buildWordBoundaryRegex(word: string): RegExp {
  const spaced = word
    .split('')
    .map(escapeRegex)
    .join('[\\W_]{0,3}');
  return new RegExp(`(?:^|[^a-z0-9])(?:${spaced})(?:[^a-z0-9]|$)`, 'i');
}

function containsAnyWord(normalizedText: string, words: string[]): boolean {
  return words.some((w) => buildWordBoundaryRegex(w).test(normalizedText));
}

// ── Category word lists ─────────────────────────────────────────────────────
// Intentionally short and curated, not exhaustive — per spec this must not
// become a broad profanity filter. Multi-word phrases are used instead of
// short ambiguous roots (e.g. "anal sex" instead of bare "anal") specifically
// to avoid flagging innocent words like "analysis" or "analog".

const HATE_SPEECH_TERMS = [
  'nigger', 'nigga', 'chink', 'spic', 'kike', 'gook', 'wetback', 'coon',
  'faggot', 'tranny', 'retard',
];

const SEXUAL_EXPLICIT_TERMS = [
  'porn', 'xxx', 'viagra', 'blowjob', 'handjob', 'cumshot', 'dick pic',
  'nude pics', 'anal sex', 'sex tape',
];

// Direct, credible first-person threats — requires an explicit first-person
// intent marker ("I will" / "I'm gonna" / etc.) immediately followed by a
// violent verb within a short window. This deliberately will NOT match
// third-person safety language like "the rip current will kill you if
// you're not careful" or "sharks can attack swimmers", since those have no
// first-person subject making the threat.
const THREAT_REGEX =
  /\bi\s*(?:'m|am)?\s*(?:gonna|going to|will|'ll)\b[\s\S]{0,25}\b(kill|murder|stab|shoot|rape|beat you|beat him|beat her|hurt you|hurt him|hurt her|attack you|hunt you down|come after you|find you and)\b/i;

// Severe, directly-targeted harassment — self-harm incitement and similarly
// unambiguous attacks, not general insults or mild profanity.
const HARASSMENT_REGEX =
  /\b(kill\s?your\s?self|kys|go\s?die|nobody\s?(likes|wants)\s?you|you\s?should\s?die)\b/i;

function containsHateSpeech(normalizedText: string): boolean {
  return containsAnyWord(normalizedText, HATE_SPEECH_TERMS);
}

function containsExplicitSexualContent(normalizedText: string): boolean {
  return containsAnyWord(normalizedText, SEXUAL_EXPLICIT_TERMS);
}

function containsCredibleThreat(normalizedText: string): boolean {
  return THREAT_REGEX.test(normalizedText);
}

function containsSevereHarassment(normalizedText: string): boolean {
  return HARASSMENT_REGEX.test(normalizedText);
}

// Obvious repetitive spam: a long run of the identical character, or the
// same word/short phrase repeated back-to-back several times in a row.
// Ordinary repeated words in casual speech ("no no way") fall well below
// the repeat threshold and are never flagged.
function isRepetitiveSpam(normalizedText: string): boolean {
  const trimmed = normalizedText.trim();
  if (!trimmed) return false;
  if (/(.)\1{9,}/.test(trimmed)) return true;
  if (/\b(\w+(?:\s+\w+){0,2})\b(?:\s+\1\b){3,}/i.test(trimmed)) return true;
  return false;
}

// ── Public API ───────────────────────────────────────────────────────────────

// Checks a single piece of public, user-written text. Callers are
// responsible for their own required/length validation first — empty or
// whitespace-only input is always allowed here (existing validation already
// decides whether empty text is acceptable for a given field).
export function moderateText(text: string): TextModerationResult {
  if (!text || !text.trim()) return { allowed: true };

  const normalized = normalizeForMatching(text);

  const blocked =
    containsHateSpeech(normalized) ||
    containsExplicitSexualContent(normalized) ||
    containsCredibleThreat(normalized) ||
    containsSevereHarassment(normalized) ||
    isRepetitiveSpam(normalized);

  if (blocked) {
    return { allowed: false, message: MODERATION_REJECTION_MESSAGE };
  }
  return { allowed: true };
}
