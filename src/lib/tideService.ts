// Isolated tide data foundation (Phase 1) — NOAA CO-OPS tide predictions for
// Groundswell's existing beaches. Not wired into any screen/UI yet; this
// module only exposes data + pure logic for a later UI phase to consume.
//
// Safety contract (matches liveData.ts's alert/surf-zone handling):
//   - Never fabricate a tide reading. A field is only ever populated from a
//     genuine parsed NOAA value.
//   - A cache entry is only ever presented once it's been re-derived against
//     the *current* clock (deriveTideSchedule), never blindly replayed from
//     fetch time — an old "next high" could otherwise silently show a time
//     that has already passed.
//   - Beyond MAX_CACHED_TIDE_AGE_MS, a cached schedule is not trusted at all
//     (treated as absent) — same "prefer unavailable/error over stale safety
//     data" rule already applied to alerts and the surf-zone forecast cache.
//
// Each beach maps to the nearest NOAA CO-OPS station with an active
// "predictions" product, verified directly against the live CO-OPS API
// (api.tidesandcurrents.noaa.gov) — see BEACH_TIDE_STATIONS below for the
// station id/name and the mapping rationale.

import AsyncStorage from '@react-native-async-storage/async-storage';

// ── Station mapping ───────────────────────────────────────────────────────
// Every id below was verified live against
// https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/{id}.json
// (confirms the station exists and its coordinates) and against
// https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions...
// (confirms it actually returns tide predictions, not just station metadata).
// Distances below are approximate straight-line distance from each beach's
// coordinate (src/data/surfSpots.ts) to the station.
//
//   gilgo         -> 8515228 Democrat Point, Fire Island Inlet, NY  (~6.1 mi — nearest verified station; no dedicated station exists on this stretch of barrier island)
//   long_beach    -> 8516601 Long Beach (Inside), NY                (~1.4 mi)
//   jones_beach   -> 8516385 Jones Inlet (Point Lookout), NY        (~3.4 mi)
//   tobay         -> 8515228 Democrat Point, Fire Island Inlet, NY  (~7.4 mi — nearest verified station; marginally closer than Jones Inlet)
//   robert_moses  -> 8515186 Fire Island, NY                        (~0.4 mi — right at Fire Island Inlet, essentially on-site)
//   ditch_plains  -> 8510560 Montauk, NY                            (~2.2 mi — official NOAA harmonic reference station)
//   rockaway      -> 8517394 Barren Island, Rockaway Inlet, NY      (~3.6 mi — nearest verified station to the Rockaway peninsula)
export interface TideStation {
  id: string;
  name: string;
}

export const BEACH_TIDE_STATIONS: Record<string, TideStation> = {
  gilgo: { id: '8515228', name: 'Democrat Point, Fire Island Inlet, NY' },
  long_beach: { id: '8516601', name: 'Long Beach (Inside), NY' },
  jones_beach: { id: '8516385', name: 'Jones Inlet (Point Lookout), NY' },
  tobay: { id: '8515228', name: 'Democrat Point, Fire Island Inlet, NY' },
  robert_moses: { id: '8515186', name: 'Fire Island, NY' },
  ditch_plains: { id: '8510560', name: 'Montauk, NY' },
  rockaway: { id: '8517394', name: 'Barren Island, Rockaway Inlet, NY' },
};

// ── Core types ─────────────────────────────────────────────────────────────

export interface TideEvent {
  type: 'high' | 'low';
  // Epoch ms. NOAA is queried with time_zone=lst_ldt (station-local
  // standard/daylight time), and the "t" string is parsed as device-local
  // wall-clock time via Date(y, m, d, h, min) — the same local-clock
  // assumption liveData.ts's tide parser already makes (Long Island devices
  // run on US Eastern time, matching lst_ldt for these stations).
  atMs: number;
  timeLabel: string; // e.g. "4:32 AM"
  heightFt: number;
}

export interface TideSchedule {
  spotId: string;
  stationId: string;
  stationName: string;
  nextHigh: TideEvent | null;
  nextLow: TideEvent | null;
  // Tides strictly alternate, so the type of the next upcoming event alone
  // determines direction: heading toward a High means rising, toward a Low
  // means falling. 'unavailable' only when there are zero events to reason
  // from at all (never guessed).
  direction: 'rising' | 'falling' | 'unavailable';
  // All fetched events within the next 24 hours of `now`.
  next24h: TideEvent[];
  // When the underlying event data was fetched (live) or originally cached.
  lastUpdatedMs: number;
}

// Discriminated status a future UI phase can render directly.
// 'loading' is never returned by getTideStatus (an async call only resolves
// to one of the other three) — it exists so a caller has a defined initial
// state to hold before that call resolves. TIDE_LOADING_STATUS below is the
// canonical value for that.
export type TideStatus =
  | { kind: 'loading' }
  | { kind: 'unavailable' } // no station mapping, or NOAA had no usable data and there's no trustworthy cache
  | { kind: 'error' } // live fetch failed (network/HTTP) and there's no trustworthy cache
  | { kind: 'ready'; stale: boolean; data: TideSchedule };

export const TIDE_LOADING_STATUS: TideStatus = { kind: 'loading' };

// ── NOAA CO-OPS request building ────────────────────────────────────────

const NOAA_COOPS_DATAGETTER_URL = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function yyyymmdd(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

// Exported so the request shape is directly unit-testable without a network
// call. Spans today through tomorrow (calendar dates, station-local) so the
// result always covers a full 24h window ahead of `now`, regardless of what
// time of day `now` is.
export function buildTidePredictionsUrl(stationId: string, now: Date = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const params = new URLSearchParams({
    product: 'predictions',
    datum: 'MLLW',
    station: stationId,
    time_zone: 'lst_ldt',
    units: 'english',
    interval: 'hilo',
    format: 'json',
    begin_date: yyyymmdd(now),
    end_date: yyyymmdd(tomorrow),
  });
  return `${NOAA_COOPS_DATAGETTER_URL}?${params.toString()}`;
}

function formatTideEventTime(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const meridiem = hour < 12 ? 'AM' : 'PM';
  return `${h12}:${String(minute).padStart(2, '0')} ${meridiem}`;
}

// ── Parsing ────────────────────────────────────────────────────────────

const TIDE_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

// Pure — no I/O. Accepts NOAA CO-OPS's raw JSON body for
// product=predictions&interval=hilo. Any malformed/unexpected shape (a NOAA
// error object, missing fields, non-numeric height, bad timestamp, a
// completely different payload) simply yields an empty array rather than
// throwing — callers must treat [] as "no usable data," never fabricate an
// event from a partial record.
export function parseTidePredictions(json: unknown): TideEvent[] {
  if (!json || typeof json !== 'object') return [];
  const predictions = (json as { predictions?: unknown }).predictions;
  if (!Array.isArray(predictions)) return [];

  const events: TideEvent[] = [];
  for (const raw of predictions) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as { t?: unknown; v?: unknown; type?: unknown };

    if (typeof p.t !== 'string' || typeof p.type !== 'string') continue;
    const match = TIDE_TIMESTAMP_RE.exec(p.t);
    if (!match) continue;

    const typeUpper = p.type.trim().toUpperCase();
    const type: 'high' | 'low' | null = typeUpper === 'H' ? 'high' : typeUpper === 'L' ? 'low' : null;
    if (!type) continue;

    const heightFt = typeof p.v === 'string' ? parseFloat(p.v) : typeof p.v === 'number' ? p.v : NaN;
    if (!Number.isFinite(heightFt)) continue;

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    const hour = parseInt(match[4], 10);
    const minute = parseInt(match[5], 10);
    if (hour > 23 || minute > 59) continue;

    const atMs = new Date(year, month - 1, day, hour, minute).getTime();
    if (isNaN(atMs)) continue;

    events.push({ type, atMs, timeLabel: formatTideEventTime(hour, minute), heightFt });
  }

  events.sort((a, b) => a.atMs - b.atMs);
  return events;
}

// ── Deriving next-high/next-low/direction/24h window from a fixed clock ──

// Pure — no I/O, no Date.now() unless the caller omits `now`. Always
// re-derives nextHigh/nextLow/direction/next24h relative to `now`, so a
// cached event list read hours after it was fetched still reports a correct
// "next" tide rather than replaying whatever was next at fetch time. Returns
// null when there are no events at all to reason from (never guesses).
export function deriveTideSchedule(
  spotId: string,
  stationId: string,
  stationName: string,
  events: TideEvent[],
  now: Date,
  lastUpdatedMs: number,
): TideSchedule | null {
  if (events.length === 0) return null;

  const nowMs = now.getTime();
  const future = events.filter(e => e.atMs >= nowMs);

  const nextHigh = future.find(e => e.type === 'high') ?? null;
  const nextLow = future.find(e => e.type === 'low') ?? null;

  let direction: TideSchedule['direction'];
  const next = future[0];
  if (next) {
    direction = next.type === 'high' ? 'rising' : 'falling';
  } else {
    // Every fetched event has already passed `now` (e.g. a cached list read
    // long after fetch). Tide physics still determines phase from the last
    // known event: after a High the tide is now falling, after a Low it's
    // now rising, heading toward the next (unfetched) event.
    const last = events[events.length - 1];
    direction = last.type === 'high' ? 'falling' : 'rising';
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const next24h = events.filter(e => e.atMs >= nowMs && e.atMs <= nowMs + DAY_MS);

  return { spotId, stationId, stationName, nextHigh, nextLow, direction, next24h, lastUpdatedMs };
}

// ── Caching ────────────────────────────────────────────────────────────
// Self-contained cache read/write (deliberately not shared with liveData.ts)
// so this file stays fully isolated per this task's scope.

const cacheTideKey = (spotId: string) => `gs_tide_${spotId}_v1`;
const cacheTideTsKey = (spotId: string) => `gs_tide_ts_${spotId}_v1`;

// How often the app would normally refetch — mirrors ALERT/WEATHER/BUOY
// refresh cadence in config.ts. A cache older than this is still shown, but
// flagged `stale: true`.
export const TIDE_REFRESH_MS = 30 * 60 * 1000;
// Beyond this age a cached schedule is no longer trusted at all — same
// "prefer unavailable/error over stale safety data" cutoff already used for
// alerts and the surf-zone forecast cache in liveData.ts.
export const MAX_CACHED_TIDE_AGE_MS = 6 * 60 * 60 * 1000;

// Pure — exported so the two cutoffs above are directly unit-testable
// without touching AsyncStorage or the clock.
export function isTideCacheWithinTrustWindow(ts: number | null, now: number = Date.now()): boolean {
  if (ts == null) return false;
  return now - ts <= MAX_CACHED_TIDE_AGE_MS;
}

export function isTideCacheStale(ts: number | null, now: number = Date.now()): boolean {
  if (ts == null) return true;
  return now - ts > TIDE_REFRESH_MS;
}

// A malformed/corrupt cache entry (or a storage-layer failure) must never
// throw past the caller — discard it in favor of the safe empty fallback.
async function safeGetCachedTideEvents(spotId: string): Promise<{ events: TideEvent[]; ts: number | null }> {
  try {
    const results = await AsyncStorage.multiGet([cacheTideKey(spotId), cacheTideTsKey(spotId)]);
    const raw = results[0][1];
    const tsRaw = results[1][1];
    let events: TideEvent[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) events = parsed as TideEvent[];
      } catch (e) {
        if (__DEV__) console.warn(`[tideService] Invalid cached JSON for ${spotId} — discarding`, e);
        AsyncStorage.removeItem(cacheTideKey(spotId)).catch(() => {});
      }
    }
    return { events, ts: tsRaw ? parseInt(tsRaw, 10) : null };
  } catch (e) {
    if (__DEV__) console.warn(`[tideService] Cache read failed for ${spotId}`, e);
    return { events: [], ts: null };
  }
}

export async function getCachedTideSchedule(
  spotId: string,
  now: Date = new Date(),
): Promise<{ data: TideSchedule | null; ts: number | null; stale: boolean }> {
  const station = BEACH_TIDE_STATIONS[spotId];
  if (!station) return { data: null, ts: null, stale: false };

  const { events, ts } = await safeGetCachedTideEvents(spotId);
  if (!isTideCacheWithinTrustWindow(ts)) {
    return { data: null, ts: null, stale: false };
  }

  const schedule = deriveTideSchedule(spotId, station.id, station.name, events, now, ts as number);
  if (!schedule) return { data: null, ts, stale: true };
  return { data: schedule, ts, stale: isTideCacheStale(ts) };
}

// ── Live fetch ─────────────────────────────────────────────────────────

// Fetches this spot's mapped station, parses it, and — only on a genuinely
// usable (non-empty) result — overwrites the cache. Returns null (without
// touching the cache) when the spot has no station mapping or NOAA's
// response parsed down to zero usable events; throws on a network/HTTP
// failure so callers can distinguish "NOAA had nothing" from "couldn't
// reach NOAA."
export async function fetchAndCacheTideSchedule(
  spotId: string,
  signal?: AbortSignal,
  now: Date = new Date(),
): Promise<TideSchedule | null> {
  const station = BEACH_TIDE_STATIONS[spotId];
  if (!station) return null;

  const url = buildTidePredictionsUrl(station.id, now);
  const res = await fetch(url, {
    signal,
    headers: { 'User-Agent': '(Groundswell App, app@groundswell.surf)' },
  });
  if (!res.ok) throw new Error(`NOAA CO-OPS error: ${res.status}`);
  const json = await res.json();
  const events = parseTidePredictions(json);
  if (events.length === 0) return null;

  await AsyncStorage.multiSet([
    [cacheTideKey(spotId), JSON.stringify(events)],
    [cacheTideTsKey(spotId), String(now.getTime())],
  ]);

  return deriveTideSchedule(spotId, station.id, station.name, events, now, now.getTime());
}

// ── Status resolution ──────────────────────────────────────────────────

export type LiveTideOutcome =
  | { kind: 'success'; data: TideSchedule }
  | { kind: 'empty' } // live fetch succeeded but NOAA had no usable events
  | { kind: 'network_error' } // fetch threw / bad HTTP status
  | { kind: 'no_station' }; // spotId isn't in BEACH_TIDE_STATIONS

// Pure — the decision table behind getTideStatus, factored out so every
// branch (including network failures and "unavailable" cases) is directly
// unit-testable without mocking fetch/AsyncStorage.
export function resolveTideStatus(
  outcome: LiveTideOutcome,
  cached: { data: TideSchedule | null; stale: boolean },
): TideStatus {
  if (outcome.kind === 'no_station') return { kind: 'unavailable' };
  if (outcome.kind === 'success') return { kind: 'ready', stale: false, data: outcome.data };
  if (cached.data) return { kind: 'ready', stale: cached.stale, data: cached.data };
  return outcome.kind === 'network_error' ? { kind: 'error' } : { kind: 'unavailable' };
}

// Top-level orchestrator a future UI phase can call directly. Always tries
// the live NOAA fetch first; only falls back to a within-trust-window cache
// on failure/emptiness; never presents cached data older than
// MAX_CACHED_TIDE_AGE_MS as current.
export async function getTideStatus(
  spotId: string,
  signal?: AbortSignal,
  now: Date = new Date(),
): Promise<TideStatus> {
  const station = BEACH_TIDE_STATIONS[spotId];
  if (!station) return resolveTideStatus({ kind: 'no_station' }, { data: null, stale: false });

  let outcome: LiveTideOutcome;
  try {
    const data = await fetchAndCacheTideSchedule(spotId, signal, now);
    outcome = data ? { kind: 'success', data } : { kind: 'empty' };
  } catch {
    outcome = { kind: 'network_error' };
  }

  if (outcome.kind === 'success') return resolveTideStatus(outcome, { data: null, stale: false });

  const cached = await getCachedTideSchedule(spotId, now);
  return resolveTideStatus(outcome, { data: cached.data, stale: cached.stale });
}
