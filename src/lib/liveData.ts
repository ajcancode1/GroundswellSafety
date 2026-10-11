import AsyncStorage from '@react-native-async-storage/async-storage';
import { NOAA_ZONE_ALERTS, OPEN_METEO_BASE, NOAA_BUOY_44025, NWS_OKX_SURF_ZONE_FORECAST } from './config';

export interface LiveAlert {
  id: string;
  title: string;
  body: string;
  category: 'surf' | 'hike' | 'weather' | 'safety';
  severity: 'extreme' | 'severe' | 'moderate' | 'minor';
  time: string;
  source: string;
  note?: string;
  // Raw CAP fields retained so a cached alert can be re-validated with the
  // exact same rules (status/expiry/zone) on every read, not just at fetch
  // time — see isDisplayableAlert/getCachedAlerts.
  status?: string;
  messageType?: string;
  expiresRaw?: string;
  zoneCodes?: string[];
}

// Every field is optional: each one is only ever populated when the
// underlying Open-Meteo value was a genuine finite number this cycle. A
// field is omitted (not defaulted) when its source value was missing/invalid
// — callers must treat an absent field as "unavailable," never as 0 mph,
// North, 60°F, or any other fabricated specific reading.
export interface SpotWeather {
  windSpeed?: string;
  windDirection?: string;
  temperature?: string;
  weatherCode?: number;
  precipitation?: number;
}

// v2: bumped so any alert cached by the pre-fix code (no status/expiry/zone
// validation — the cause of a Test/expired/geographically-irrelevant "Tsunami
// Warning" surviving in cache) can never be read back. The old v1 entries are
// simply orphaned in AsyncStorage and never touched again.
const CACHE_ALERTS = 'gs_alerts_v2';
const CACHE_ALERTS_TS = 'gs_alerts_ts_v2';
// Beyond this age, a cached alert list is too stale to trust for something
// safety-relevant (e.g. a tsunami warning) — if the live request also fails,
// callers should show "Unable to verify" rather than a possibly-outdated cache.
const MAX_CACHED_ALERT_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours
const cacheWeatherKey = (id: string) => `gs_wx_${id}_v1`;
const cacheWeatherTsKey = (id: string) => `gs_wx_ts_${id}_v1`;

// Every cached-JSON read in this file goes through here: a malformed/corrupt
// entry (or a storage-layer failure) must never throw past the caller — it
// should just be discarded in favor of the safe typed fallback, so onboarding,
// alerts, weather, buoy, and surf-zone screens can never hang or crash on it.
async function safeGetCachedJSON<T>(
  key: string,
  tsKey: string,
  fallback: T,
): Promise<{ data: T; ts: number | null }> {
  try {
    const results = await AsyncStorage.multiGet([key, tsKey]);
    const raw = results[0][1];
    const tsRaw = results[1][1];
    let data: T = fallback;
    if (raw) {
      try {
        data = JSON.parse(raw) as T;
      } catch (e) {
        if (__DEV__) console.warn(`[liveData] Invalid cached JSON for ${key} — discarding`, e);
        AsyncStorage.removeItem(key).catch(() => {});
      }
    }
    return { data, ts: tsRaw ? parseInt(tsRaw, 10) : null };
  } catch (e) {
    if (__DEV__) console.warn(`[liveData] Cache read failed for ${key}`, e);
    return { data: fallback, ts: null };
  }
}

function degreesToCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function mapSeverity(s: string): LiveAlert['severity'] {
  const lower = s.toLowerCase();
  if (lower === 'extreme') return 'extreme';
  if (lower === 'severe') return 'severe';
  if (lower === 'minor') return 'minor';
  return 'moderate';
}

function mapCategory(event: string): LiveAlert['category'] {
  const e = event.toLowerCase();
  if (e.includes('beach') || e.includes('rip') || e.includes('marine') || e.includes('coastal')) return 'surf';
  if (e.includes('flood')) return 'hike';
  return 'weather';
}

function formatAlertTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  } catch {
    return 'Today';
  }
}

async function fetchNOAAFeatures(url: string, signal?: AbortSignal): Promise<any[]> {
  const res = await fetch(url, {
    signal,
    headers: {
      'User-Agent': '(Groundswell App, app@groundswell.surf)',
      Accept: 'application/geo+json',
    },
  });
  if (!res.ok) throw new Error(`NWS API error: ${res.status}`);
  const json = await res.json();
  return Array.isArray(json.features) ? json.features : [];
}

// The exact zone codes Groundswell intentionally queries (parsed from
// NOAA_ZONE_ALERTS itself, so there's a single source of truth — this can
// never drift out of sync with the query URL). An alert is only geographically
// relevant if it overlaps this set; this is what keeps out unrelated
// nationwide/Pacific/Alaska/Hawaii/Caribbean products while still accepting a
// genuine alert that explicitly includes a Long Island/NY marine zone.
export const RELEVANT_ALERT_ZONE_CODES: ReadonlySet<string> = new Set(
  (() => {
    try {
      const zoneParam = new URL(NOAA_ZONE_ALERTS).searchParams.get('zone') ?? '';
      return zoneParam.split(',').map(z => z.trim().toUpperCase()).filter(Boolean);
    } catch {
      return [];
    }
  })(),
);

// NWS zone codes look like ANZ335 / NYZ178 — two letters, a literal "Z", three
// digits. `affectedZones` entries are full API URLs ending in this code.
const ZONE_CODE_RE = /([A-Z]{2}Z\d{3})$/i;

export function extractZoneCodes(affectedZones?: unknown, geocodeUGC?: unknown): string[] {
  const codes = new Set<string>();
  if (Array.isArray(geocodeUGC)) {
    for (const c of geocodeUGC) {
      if (typeof c === 'string' && c.trim()) codes.add(c.trim().toUpperCase());
    }
  }
  if (Array.isArray(affectedZones)) {
    for (const url of affectedZones) {
      if (typeof url !== 'string') continue;
      const match = url.match(ZONE_CODE_RE);
      if (match) codes.add(match[1].toUpperCase());
    }
  }
  return Array.from(codes);
}

const REJECTED_ALERT_STATUSES = new Set(['Test', 'Exercise', 'System', 'Draft']);

export interface AlertValidationInput {
  id?: string | null;
  status?: string | null;
  messageType?: string | null;
  expires?: string | null;
  event?: string | null;
  headline?: string | null;
  zoneCodes?: string[] | null;
}

// Pure — no I/O, no Date.now() unless the caller omits `now`. Decides whether
// a single CAP-derived alert is safe to display: actionable (status must be
// exactly "Actual", never Test/Exercise/System/Draft), not a cancellation,
// not already expired, carries a stable official id, and geographically
// overlaps the zones Groundswell intentionally queries. Used both when
// filtering a fresh live fetch AND when re-validating cached alerts on every
// read, so a cache entry can never display something the live path would
// have rejected.
export function isDisplayableAlert(
  input: AlertValidationInput,
  relevantZones: ReadonlySet<string> = RELEVANT_ALERT_ZONE_CODES,
  now: number = Date.now(),
): boolean {
  if (!input.id || typeof input.id !== 'string' || input.id.trim().length === 0) return false;

  if ((input.status ?? '').trim() !== 'Actual') return false;
  if (REJECTED_ALERT_STATUSES.has((input.status ?? '').trim())) return false;

  if ((input.messageType ?? '').trim() === 'Cancel') return false;
  const text = `${input.event ?? ''} ${input.headline ?? ''}`.toLowerCase();
  if (/\bcancel(l?ed|lation|led)?\b/.test(text)) return false;

  if (input.expires) {
    const expiresMs = Date.parse(input.expires);
    if (!isNaN(expiresMs) && expiresMs < now) return false;
  }

  const zoneCodes = input.zoneCodes ?? [];
  if (zoneCodes.length === 0) return false;
  const overlaps = zoneCodes.some(z => relevantZones.has(z.toUpperCase()));
  if (!overlaps) return false;

  return true;
}

// Pure — what fetchAndCacheAlerts persists to the alert cache for a given
// validated fetch result. Always the fetch's own result, including an empty
// array: a successful live fetch that validates down to zero alerts must
// still overwrite (clear) whatever was cached before, never silently leave
// stale alerts in place.
export function buildAlertCacheWrite(validatedAlerts: LiveAlert[]): LiveAlert[] {
  return validatedAlerts;
}

// Pure — de-duplicates already-validated alerts by their official id,
// keeping the first occurrence. A single NWS alert can legitimately overlap
// several of Groundswell's queried zones at once (e.g. a warning affecting
// both a marine zone and an adjoining land zone) — this guarantees it can
// never be displayed twice regardless of how many of our zones it matches.
export function dedupeAlertsById(alerts: LiveAlert[]): LiveAlert[] {
  const seen = new Set<string>();
  const result: LiveAlert[] = [];
  for (const a of alerts) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    result.push(a);
  }
  return result;
}

export async function fetchAndCacheAlerts(signal?: AbortSignal): Promise<LiveAlert[]> {
  if (__DEV__) console.log("ALERTS LIVE FETCH START");
  const features = await fetchNOAAFeatures(NOAA_ZONE_ALERTS, signal);

  const now = Date.now();
  const validated: LiveAlert[] = [];

  for (const f of features) {
    const p = f?.properties;
    if (!p) continue;

    // A stable official id is required — never fabricate one (the old
    // `?? \`${Date.now()}-${Math.random()}\`` fallback let un-identifiable
    // records through, which also defeated de-duplication).
    const id: string | null =
      (typeof p.id === 'string' && p.id.trim()) ? p.id :
      (typeof p['@id'] === 'string' && p['@id'].trim()) ? p['@id'] :
      (typeof f.id === 'string' && f.id.trim()) ? f.id :
      null;

    const zoneCodes = extractZoneCodes(p.affectedZones, p.geocode?.UGC);

    const isValid = isDisplayableAlert(
      {
        id,
        status: p.status,
        messageType: p.messageType,
        expires: p.expires,
        event: p.event,
        headline: p.headline,
        zoneCodes,
      },
      RELEVANT_ALERT_ZONE_CODES,
      now,
    );
    if (!isValid || !id) {
      if (__DEV__) console.log("ALERT REJECTED", p.event, "status=", p.status, "messageType=", p.messageType, "id=", id);
      continue;
    }

    validated.push({
      id,
      title: p.event || 'NOAA Alert',
      body: p.headline ?? p.description ?? '',
      category: mapCategory(p.event ?? ''),
      severity: mapSeverity(p.severity ?? 'Moderate'),
      time: formatAlertTime(p.effective ?? p.sent ?? ''),
      // Real sender when NWS provides one; only fall back to the generic
      // label when the product genuinely doesn't include it.
      source: (typeof p.senderName === 'string' && p.senderName.trim()) ? p.senderName.trim()
        : (typeof p.sender === 'string' && p.sender.trim()) ? p.sender.trim()
        : 'NWS New York',
      status: typeof p.status === 'string' ? p.status : undefined,
      messageType: typeof p.messageType === 'string' ? p.messageType : undefined,
      expiresRaw: typeof p.expires === 'string' ? p.expires : undefined,
      zoneCodes,
    });
  }

  // A single alert can overlap more than one queried zone (e.g. Groundswell
  // now queries both a beach's marine zone and its adjoining land zone) —
  // de-dupe by official id so it can never be displayed twice.
  const alerts = dedupeAlertsById(validated);

  if (__DEV__) {
    console.log("ALERTS LIVE FETCH COMPLETE", alerts.length);
    console.log("ALERTS LAST UPDATED", new Date().toISOString());
  }

  // A successful fetch always overwrites the cache with exactly its own
  // validated result — even zero alerts. buildAlertCacheWrite is an
  // identity function in production; it exists so this "always overwrite,
  // never keep stale data around" behavior is directly unit-testable.
  const toCache = buildAlertCacheWrite(alerts);
  if (__DEV__ && toCache.length === 0) {
    console.log("ALERTS NO VALID ACTIVE ALERTS - CLEARING STALE CACHE");
  }
  await AsyncStorage.multiSet([
    [CACHE_ALERTS, JSON.stringify(toCache)],
    [CACHE_ALERTS_TS, String(Date.now())],
  ]);
  return alerts;
}

export async function getCachedAlerts(): Promise<{ data: LiveAlert[]; ts: number | null }> {
  const { data, ts } = await safeGetCachedJSON<LiveAlert[]>(CACHE_ALERTS, CACHE_ALERTS_TS, []);

  // Too old to trust for something safety-relevant — treat as no cache at
  // all so the caller falls back to "Unable to verify" rather than showing a
  // possibly-outdated warning if the live request then also fails.
  if (ts != null && Date.now() - ts > MAX_CACHED_ALERT_AGE_MS) {
    return { data: [], ts: null };
  }

  // Re-validate every cached entry with the exact same rules as a live fetch.
  // This is what actually keeps a cache entry from ever displaying something
  // the live path would reject — e.g. one that was valid when cached but has
  // since expired by wall-clock time.
  const now = Date.now();
  const valid = data.filter(a => isDisplayableAlert(
    {
      id: a.id,
      status: a.status,
      messageType: a.messageType,
      expires: a.expiresRaw,
      event: a.title,
      headline: a.body,
      zoneCodes: a.zoneCodes,
    },
    RELEVANT_ALERT_ZONE_CODES,
    now,
  ));

  return { data: valid, ts };
}

export async function fetchAndCacheWeather(
  id: string,
  lat: number,
  lon: number,
  isTrail = false,
  signal?: AbortSignal,
): Promise<SpotWeather | null> {
  try {
    const currentVars = isTrail
      ? 'windspeed_10m,temperature_2m,winddirection_10m,weathercode,precipitation'
      : 'windspeed_10m,temperature_2m,winddirection_10m,weathercode';

    const url =
      `${OPEN_METEO_BASE}?latitude=${lat}&longitude=${lon}` +
      `&current=${currentVars}` +
      `&windspeed_unit=mph&temperature_unit=fahrenheit`;

    const res = await fetch(url, { signal });
    if (!res.ok) return null;

    const json = await res.json();
    const cur = json.current;
    if (!cur) return null;

    // Never coerce a missing/invalid reading into a specific fabricated value
    // (0 mph, North, 60°F, etc.) — Number.isFinite rejects null, undefined,
    // NaN, and non-numeric types alike, so each field is only populated when
    // Open-Meteo actually returned a genuine number.
    const hasWind = Number.isFinite(cur.windspeed_10m) && Number.isFinite(cur.winddirection_10m);
    const hasTemp = Number.isFinite(cur.temperature_2m);
    const hasWeatherCode = Number.isFinite(cur.weathercode);
    const hasPrecipitation = Number.isFinite(cur.precipitation);

    // Beach callers need wind; trail callers need temperature. If the metric
    // this specific call exists to fetch isn't a valid number, there is
    // nothing legitimate to show — return null so the caller neither displays
    // a fabricated reading nor overwrites any legitimate cached data with
    // this incomplete response.
    if (!isTrail && !hasWind) return null;
    if (isTrail && !hasTemp) return null;

    const weather: SpotWeather = {
      ...(hasWind ? {
        windSpeed: `${Math.round(cur.windspeed_10m)} mph`,
        windDirection: degreesToCompass(cur.winddirection_10m),
      } : {}),
      ...(hasTemp ? { temperature: `${Math.round(cur.temperature_2m)}°F` } : {}),
      ...(hasWeatherCode ? { weatherCode: cur.weathercode } : {}),
      ...(hasPrecipitation ? { precipitation: cur.precipitation } : {}),
    };

    await AsyncStorage.multiSet([
      [cacheWeatherKey(id), JSON.stringify(weather)],
      [cacheWeatherTsKey(id), String(Date.now())],
    ]);

    return weather;
  } catch {
    return null;
  }
}

export async function getCachedWeather(id: string): Promise<{ data: SpotWeather | null; ts: number | null }> {
  return safeGetCachedJSON<SpotWeather | null>(cacheWeatherKey(id), cacheWeatherTsKey(id), null);
}

export function formatElapsed(ts: number | null): string {
  if (!ts) return 'cached';
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs === 1 ? '1 hr ago' : `${hrs} hrs ago`;
}

// ── NOAA NDBC Buoy 44025 ──────────────────────────────────────────────────

export interface BuoyData {
  waveHeight: string;     // e.g. "4.2 ft"
  period: string;         // e.g. "8s period"
  swellDirection: string; // cardinal, e.g. "SW"
  waterTemp: string;      // e.g. "64°F"
}

const CACHE_BUOY = 'gs_buoy44025_v1';
const CACHE_BUOY_TS = 'gs_buoy44025_ts_v1';

// Columns: YY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES ATMP WTMP DEWP VIS PTDY TIDE
//           0  1  2  3  4   5    6   7    8   9  10  11  12   13   14  15   16  17   18
export async function fetchAndCacheBuoyData(signal?: AbortSignal): Promise<BuoyData | null> {
  try {
    const res = await fetch(NOAA_BUOY_44025, {
      signal,
      headers: { 'User-Agent': '(Groundswell App, app@groundswell.surf)' },
    });
    if (!res.ok) return null;
    const text = await res.text();
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const cols = trimmed.split(/\s+/);
      if (cols.length < 15) continue;
      const wvht = cols[8];
      const dpd = cols[9];
      const mwd = cols[11];
      const wtmp = cols[14];
      if (wvht === 'MM' || dpd === 'MM' || mwd === 'MM' || wtmp === 'MM') continue;

      const waveM = parseFloat(wvht);
      const periodS = parseFloat(dpd);
      const mwdDeg = parseFloat(mwd);
      const tempC = parseFloat(wtmp);
      if (isNaN(waveM) || isNaN(periodS) || isNaN(mwdDeg) || isNaN(tempC)) continue;

      const buoy: BuoyData = {
        waveHeight: `${(waveM * 3.281).toFixed(1)} ft`,
        period: `${Math.round(periodS)}s period`,
        swellDirection: dirs[Math.round(mwdDeg / 45) % 8],
        waterTemp: `${Math.round(tempC * 9 / 5 + 32)}°F`,
      };

      await AsyncStorage.multiSet([
        [CACHE_BUOY, JSON.stringify(buoy)],
        [CACHE_BUOY_TS, String(Date.now())],
      ]);
      return buoy;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCachedBuoyData(): Promise<{ data: BuoyData | null; ts: number | null }> {
  return safeGetCachedJSON<BuoyData | null>(CACHE_BUOY, CACHE_BUOY_TS, null);
}

// Returns undefined when there's no legitimate basis for an estimate (no
// weather code) — callers must show an "Unavailable" state, never default to
// 'Dry', which would silently assert a specific condition with zero data
// behind it. This is always an estimate from weather-model data, never an
// observation of the physical trail.
export function wmoToCondition(
  code: number | undefined,
  precipitation?: number,
): 'Dry' | 'Muddy' | 'Icy' | undefined {
  if (code == null) return undefined;
  if (code >= 71 && code <= 77) return 'Icy';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'Muddy';
  // Active precipitation not captured by the weather code alone still implies
  // a wet trail.
  if (typeof precipitation === 'number' && precipitation > 0.5) return 'Muddy';
  return 'Dry';
}

// ── NWS OKX Surf Zone Forecast ────────────────────────────────────────────
// Plain-text zone forecast (not JSON). Parsing is best-effort: any failure or
// missing field simply leaves that field undefined so callers fall back to
// buoy/static data. This must never throw and must never affect the Alerts
// page or hazards/rating fields.

export type SurfZoneId = 'NYZ178' | 'NYZ179' | 'NYZ080' | 'NYZ081';

export interface SurfZoneForecast {
  zoneId: SurfZoneId;
  ripCurrentRisk?: 'low' | 'medium' | 'high';
  waveHeight?: string;
  waterTemp?: string;
  tide?: string;
  tideDirection?: 'rising' | 'falling' | 'high' | 'low';
  weatherText?: string;
  windText?: string;
}

export const SURF_SPOT_TO_NWS_ZONE: Record<string, SurfZoneId> = {
  rockaway: 'NYZ178',
  long_beach: 'NYZ179',
  jones_beach: 'NYZ179',
  tobay: 'NYZ179',
  gilgo: 'NYZ080',
  robert_moses: 'NYZ080',
  ditch_plains: 'NYZ081',
};

const CACHE_SURF_ZONE = 'gs_okx_surf_zone_v1';
const CACHE_SURF_ZONE_TS = 'gs_okx_surf_zone_ts_v1';
// If a zone's current-period block can't be parsed (format drift, missed
// heading, etc.), fetchAndCacheSurfZoneForecast simply skips writing over it
// for that spot, so a previously cached rip-risk value would otherwise keep
// being presented as current forever. Beyond this age, treat it as absent —
// same "prefer Unavailable over stale safety data" rule already applied to
// cached alerts (MAX_CACHED_ALERT_AGE_MS above).
const MAX_CACHED_SURF_ZONE_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

// Pure — exported so the cutoff is directly unit-testable without touching
// AsyncStorage or waiting on the clock.
export function isSurfZoneCacheFresh(ts: number | null, now: number = Date.now()): boolean {
  if (ts == null) return false;
  return now - ts <= MAX_CACHED_SURF_ZONE_AGE_MS;
}

// The NWS OKX surf-zone endpoint has been observed serving an old seasonal
// bulletin with HTTP 200 (no error to catch) — so freshness has to be judged
// from the bulletin's OWN issuance line, not just "the HTTP request
// succeeded." Beyond this age, its wave height / rip-current risk are no
// longer trustworthy enough to show as current conditions.
const MAX_BULLETIN_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

// NWS zone-forecast products always use US Eastern time for OKX.
const BULLETIN_TZ_OFFSET_HOURS: Record<string, number> = { EST: 5, EDT: 4 };
const BULLETIN_MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

// Parses the bulletin's own issuance line, e.g. "315 AM EDT Tue Jul 28 2026"
// — NWS writes clock time without a colon ("315" = 3:15, "1215" = 12:15) —
// into a real UTC timestamp. Returns null (never throws) if the line is
// missing or uses a timezone abbreviation this parser doesn't recognize;
// callers must treat that as "age unknown," never as "definitely stale."
export function parseBulletinIssuedAt(block: string): number | null {
  try {
    const m = block.match(/\b(\d{3,4})\s*([AaPp][Mm])\s+(E[SD]T)\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{4})\b/);
    if (!m) return null;

    const rawTime = m[1];
    const hour0 = rawTime.length === 3 ? parseInt(rawTime[0], 10) : parseInt(rawTime.slice(0, 2), 10);
    const minute = rawTime.length === 3 ? parseInt(rawTime.slice(1), 10) : parseInt(rawTime.slice(2), 10);
    if (isNaN(hour0) || isNaN(minute) || hour0 < 1 || hour0 > 12 || minute < 0 || minute > 59) return null;

    let hour = hour0;
    const meridiem = m[2].toLowerCase();
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;

    const offsetHours = BULLETIN_TZ_OFFSET_HOURS[m[3].toUpperCase()];
    const month = BULLETIN_MONTHS[m[4]];
    const day = parseInt(m[5], 10);
    const year = parseInt(m[6], 10);
    if (offsetHours == null || month == null || isNaN(day) || isNaN(year)) return null;

    const ms = Date.UTC(year, month, day, hour + offsetHours, minute);
    return isNaN(ms) ? null : ms;
  } catch {
    return null;
  }
}

function mapRipRisk(raw: string | undefined): 'low' | 'medium' | 'high' | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toLowerCase().replace(/\.+$/, '');
  if (key.startsWith('low')) return 'low';
  if (key.startsWith('moderate')) return 'medium';
  if (key.startsWith('high')) return 'high';
  return undefined;
}

interface TideEvent {
  type: 'High' | 'Low';
  hour: number;   // 0-23, local time-of-day
  minute: number;
}

// Extracts (type, time) pairs from the raw NWS tide text, e.g. "High...4:32 AM"
// or "Low  10:48 AM". Returns [] if no event carries a parseable clock time —
// callers must not guess a direction from unstamped text.
function parseTideEvents(tideText: string): TideEvent[] {
  const events: TideEvent[] = [];
  const re = /\b(High|Low)\b[^0-9]{0,25}?(\d{1,2}):(\d{2})\s*([AaPp]\.?[Mm]\.?)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(tideText)) !== null) {
    const type = match[1] as 'High' | 'Low';
    let hour = parseInt(match[2], 10);
    const minute = parseInt(match[3], 10);
    const meridiem = match[4].toLowerCase().replace(/\./g, '');
    if (isNaN(hour) || isNaN(minute) || hour < 1 || hour > 12 || minute < 0 || minute > 59) continue;
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    events.push({ type, hour, minute });
  }
  return events;
}

function formatTideTime(e: TideEvent): string {
  const h12 = e.hour % 12 === 0 ? 12 : e.hour % 12;
  const meridiem = e.hour < 12 ? 'AM' : 'PM';
  return `${h12}:${String(e.minute).padStart(2, '0')} ${meridiem}`;
}

// Tides strictly alternate High/Low, so the type of the next chronological
// event alone determines the current phase: heading toward a High means the
// tide is rising; heading toward a Low means it's falling. This replaces the
// old (incorrect) assumption that the first "High"/"Low" word found in the
// text tells you the current direction — that ignored both the actual clock
// time and today's current local time entirely.
function inferTideDirectionFromEvents(
  events: TideEvent[],
  now: Date,
): { direction: 'rising' | 'falling'; event: TideEvent } | null {
  if (events.length === 0) return null;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...events].sort((a, b) => (a.hour * 60 + a.minute) - (b.hour * 60 + b.minute));
  const next = sorted.find(e => e.hour * 60 + e.minute >= nowMinutes);
  if (next) {
    return { direction: next.type === 'High' ? 'rising' : 'falling', event: next };
  }
  // Every listed event has already passed today (the NWS "TODAY" block won't
  // include tomorrow's tides) — the phase still follows tide physics from the
  // last known event: after a High the tide is now falling, after a Low it's
  // now rising, heading toward the next (unlisted) event.
  const last = sorted[sorted.length - 1];
  return { direction: last.type === 'High' ? 'falling' : 'rising', event: last };
}

function cleanFieldValue(v: string): string {
  return v.replace(/\.+\s*$/, '').trim();
}

// Exported (not just used internally by fetchAndCacheSurfZoneForecast) so
// the TODAY / REST OF TODAY heading handling is directly unit-testable
// against raw NWS zone-forecast text, without mocking fetch.
export function parseOkxSurfZoneForecast(
  text: string,
  now: number = Date.now(),
): Record<SurfZoneId, SurfZoneForecast> {
  const result: Partial<Record<SurfZoneId, SurfZoneForecast>> = {};
  try {
    if (!text || typeof text !== 'string') return result as Record<SurfZoneId, SurfZoneForecast>;

    const knownZones: SurfZoneId[] = ['NYZ178', 'NYZ179', 'NYZ080', 'NYZ081'];
    const blocks = text.split(/\n(?=NYZ\d{3}-)/);

    for (const block of blocks) {
      const headerMatch = block.match(/^(NYZ\d{3})-/);
      if (!headerMatch) continue;
      const zoneId = headerMatch[1] as SurfZoneId;
      if (!knownZones.includes(zoneId)) continue;

      // Afternoon NWS updates re-head the current period as ".REST OF
      // TODAY..." instead of ".TODAY...". Both must be accepted so the
      // current-conditions block (rip risk, surf height, etc.) is still
      // found after that re-head — otherwise this zone is silently dropped
      // for the rest of the day and any previously cached value keeps
      // showing as if it were still current. The stop-lookahead now also
      // allows spaces in the next period's heading (e.g. "TONIGHT",
      // "REST OF TONIGHT") so it can't overrun into the following period.
      const todayMatch = block.match(/\.(?:REST OF TODAY|TODAY)\.\.\.[\s\S]*?(?=\n\.[A-Z][A-Z ]*\.\.\.|\n&&|$)/);
      if (!todayMatch) continue;

      const forecast: SurfZoneForecast = { zoneId };
      let currentField: 'weatherText' | 'windText' | null = null;
      let inTides = false;
      const tideLines: string[] = [];

      for (const rawLine of todayMatch[0].split('\n')) {
        const line = rawLine.trim();
        if (!line) { inTides = false; currentField = null; continue; }

        if (/^Tides\.*$/i.test(line)) { inTides = true; currentField = null; continue; }
        if (/^Sunrise/i.test(line) || /^Sunset/i.test(line)) { inTides = false; currentField = null; continue; }

        if (inTides) {
          tideLines.push(line.replace(/^[A-Za-z .'-]+?\.{2,}\s*/, ''));
          continue;
        }

        const fieldMatch = line.match(/^([A-Za-z][A-Za-z0-9 *]*?)\.{2,}\s*(.*)$/);
        if (fieldMatch) {
          const label = fieldMatch[1].replace(/\*/g, '').trim().toLowerCase();
          const value = cleanFieldValue(fieldMatch[2]);
          currentField = null;
          if (label === 'rip current risk') {
            forecast.ripCurrentRisk = mapRipRisk(value);
          } else if (label === 'surf height' && value) {
            forecast.waveHeight = value;
          } else if (label === 'surf temperature' && value) {
            forecast.waterTemp = value;
          } else if (label === 'weather' && value) {
            forecast.weatherText = value;
            currentField = 'weatherText';
          } else if (label === 'winds' && value) {
            forecast.windText = value;
            currentField = 'windText';
          }
          continue;
        }

        if (currentField) {
          forecast[currentField] = `${forecast[currentField] ?? ''} ${line}`.trim();
        }
      }

      if (tideLines.length > 0) {
        const tideText = cleanFieldValue(tideLines.join(' ').replace(/\s+/g, ' '));
        const events = parseTideEvents(tideText);
        if (events.length > 0) {
          const tideResult = inferTideDirectionFromEvents(events, new Date());
          if (tideResult) {
            const dirLabel = tideResult.direction === 'rising' ? 'Rising' : 'Falling';
            forecast.tide = `${tideResult.event.type} ${formatTideTime(tideResult.event)} — ${dirLabel}`;
            forecast.tideDirection = tideResult.direction;
          }
        } else {
          // No reliably time-stamped event found — show the official next
          // high/low mention without ever asserting a direction we can't compute.
          const wordMatch = tideText.match(/\b(Low|High)\b/i);
          if (wordMatch) {
            const word = wordMatch[1][0].toUpperCase() + wordMatch[1].slice(1).toLowerCase();
            forecast.tide = word;
            // tideDirection intentionally left unset — never guessed.
          }
        }
      }

      // A stale bulletin (its own issuance line over 24h old — e.g. an old
      // seasonal bulletin NWS keeps serving with HTTP 200) can't be trusted
      // for wave height or rip-current risk: strip just those two fields so
      // the caller's existing buoy-44025 fallback (wave height, labeled
      // offshore) and "unavailable" rip-risk default take over. Other fields
      // (water temp, tide, weather/wind text) aren't touched — they weren't
      // part of the reported issue. If the issuance line can't be parsed at
      // all, age is unknown and nothing is stripped on that basis alone.
      const issuedAtMs = parseBulletinIssuedAt(block);
      if (issuedAtMs != null && now - issuedAtMs > MAX_BULLETIN_AGE_MS) {
        delete forecast.waveHeight;
        delete forecast.ripCurrentRisk;
      }

      result[zoneId] = forecast;
    }
  } catch {
    return {} as Record<SurfZoneId, SurfZoneForecast>;
  }
  return result as Record<SurfZoneId, SurfZoneForecast>;
}

export async function fetchAndCacheSurfZoneForecast(signal?: AbortSignal): Promise<Record<string, SurfZoneForecast>> {
  try {
    const res = await fetch(NWS_OKX_SURF_ZONE_FORECAST, {
      signal,
      headers: { 'User-Agent': '(Groundswell App, app@groundswell.surf)' },
    });
    if (!res.ok) return {};
    const text = await res.text();
    const zoneData = parseOkxSurfZoneForecast(text);
    if (!zoneData || Object.keys(zoneData).length === 0) return {};

    const spotData: Record<string, SurfZoneForecast> = {};
    for (const [spotId, zoneId] of Object.entries(SURF_SPOT_TO_NWS_ZONE)) {
      const z = zoneData[zoneId];
      if (z) spotData[spotId] = z;
    }
    if (Object.keys(spotData).length === 0) return {};

    await AsyncStorage.multiSet([
      [CACHE_SURF_ZONE, JSON.stringify(spotData)],
      [CACHE_SURF_ZONE_TS, String(Date.now())],
    ]);
    return spotData;
  } catch {
    return {};
  }
}

export async function getCachedSurfZoneForecast(): Promise<{ data: Record<string, SurfZoneForecast>; ts: number | null }> {
  const { data, ts } = await safeGetCachedJSON<Record<string, SurfZoneForecast>>(CACHE_SURF_ZONE, CACHE_SURF_ZONE_TS, {});
  if (!isSurfZoneCacheFresh(ts)) {
    return { data: {}, ts: null };
  }
  return { data, ts };
}
