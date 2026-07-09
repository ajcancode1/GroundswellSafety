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
}

export interface SpotWeather {
  windSpeed: string;
  windDirection: string;
  temperature: string;
  weatherCode?: number;
  precipitation?: number;
}

const CACHE_ALERTS = 'gs_alerts_v1';
const CACHE_ALERTS_TS = 'gs_alerts_ts_v1';
const cacheWeatherKey = (id: string) => `gs_wx_${id}_v1`;
const cacheWeatherTsKey = (id: string) => `gs_wx_ts_${id}_v1`;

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

export async function fetchAndCacheAlerts(signal?: AbortSignal): Promise<LiveAlert[]> {
  console.log("ALERTS LIVE FETCH START");
  const features = await fetchNOAAFeatures(NOAA_ZONE_ALERTS, signal);

  const seen = new Set<string>();
  const alerts: LiveAlert[] = [];

  for (const f of features) {
    const p = f?.properties;
    if (!p) continue;
    const uid = p.id ?? p['@id'] ?? f.id ?? `${Date.now()}-${Math.random()}`;
    if (seen.has(uid)) continue;
    seen.add(uid);

    alerts.push({
      id: uid,
      title: p.event || 'NOAA Alert',
      body: p.headline ?? p.description ?? '',
      category: mapCategory(p.event ?? ''),
      severity: mapSeverity(p.severity ?? 'Moderate'),
      time: formatAlertTime(p.effective ?? p.sent ?? ''),
      source: 'NWS New York',
    });
  }

  console.log("ALERTS LIVE FETCH COMPLETE", alerts.length);
  console.log("ALERTS SOURCE", "NWS New York / api.weather.gov (ANZ335,ANZ338,ANZ331,ANZ332,ANZ340,ANZ350,ANZ353,ANZ355)", alerts.length);
  console.log("ALERTS LAST UPDATED", new Date().toISOString());

  if (alerts.length > 0) {
    await AsyncStorage.multiSet([
      [CACHE_ALERTS, JSON.stringify(alerts)],
      [CACHE_ALERTS_TS, String(Date.now())],
    ]);
  } else {
    console.log("ALERTS NO ACTIVE ALERTS - CLEARING STALE CACHE");
    await AsyncStorage.multiSet([
      [CACHE_ALERTS, JSON.stringify([])],
      [CACHE_ALERTS_TS, String(Date.now())],
    ]);
  }
  return alerts;
}

export async function getCachedAlerts(): Promise<{ data: LiveAlert[]; ts: number | null }> {
  const results = await AsyncStorage.multiGet([CACHE_ALERTS, CACHE_ALERTS_TS]);
  const raw = results[0][1];
  const tsRaw = results[1][1];
  return {
    data: raw ? (JSON.parse(raw) as LiveAlert[]) : [],
    ts: tsRaw ? parseInt(tsRaw, 10) : null,
  };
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

    const weather: SpotWeather = {
      windSpeed: `${Math.round(cur.windspeed_10m ?? 0)} mph`,
      windDirection: degreesToCompass(cur.winddirection_10m ?? 0),
      temperature: `${Math.round(cur.temperature_2m ?? 60)}°F`,
      weatherCode: cur.weathercode,
      precipitation: cur.precipitation,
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
  const results = await AsyncStorage.multiGet([cacheWeatherKey(id), cacheWeatherTsKey(id)]);
  const raw = results[0][1];
  const tsRaw = results[1][1];
  return {
    data: raw ? (JSON.parse(raw) as SpotWeather) : null,
    ts: tsRaw ? parseInt(tsRaw, 10) : null,
  };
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
  const results = await AsyncStorage.multiGet([CACHE_BUOY, CACHE_BUOY_TS]);
  const raw = results[0][1];
  const tsRaw = results[1][1];
  return {
    data: raw ? (JSON.parse(raw) as BuoyData) : null,
    ts: tsRaw ? parseInt(tsRaw, 10) : null,
  };
}

export function wmoToCondition(code: number | undefined): 'Dry' | 'Muddy' | 'Icy' {
  if (code == null) return 'Dry';
  if (code >= 71 && code <= 77) return 'Icy';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'Muddy';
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

function mapRipRisk(raw: string | undefined): 'low' | 'medium' | 'high' | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toLowerCase().replace(/\.+$/, '');
  if (key.startsWith('low')) return 'low';
  if (key.startsWith('moderate')) return 'medium';
  if (key.startsWith('high')) return 'high';
  return undefined;
}

function inferTideDirection(tideText: string | undefined): 'rising' | 'falling' | 'high' | 'low' | undefined {
  if (!tideText) return undefined;
  const match = tideText.match(/\b(Low|High)\b/i);
  if (!match) return undefined;
  return match[1].toLowerCase() === 'high' ? 'rising' : 'falling';
}

function cleanFieldValue(v: string): string {
  return v.replace(/\.+\s*$/, '').trim();
}

function parseOkxSurfZoneForecast(text: string): Record<SurfZoneId, SurfZoneForecast> {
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

      const todayMatch = block.match(/\.TODAY\.\.\.[\s\S]*?(?=\n\.[A-Z]+\.\.\.|\n&&|$)/);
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
        const wordMatch = tideText.match(/\b(Low|High)\b/i);
        if (wordMatch) {
          const word = wordMatch[1][0].toUpperCase() + wordMatch[1].slice(1).toLowerCase();
          forecast.tide = `${word} — ${word === 'High' ? 'Rising' : 'Falling'}`;
          forecast.tideDirection = inferTideDirection(tideText);
        }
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
  const results = await AsyncStorage.multiGet([CACHE_SURF_ZONE, CACHE_SURF_ZONE_TS]);
  const raw = results[0][1];
  const tsRaw = results[1][1];
  return {
    data: raw ? (JSON.parse(raw) as Record<string, SurfZoneForecast>) : {},
    ts: tsRaw ? parseInt(tsRaw, 10) : null,
  };
}
