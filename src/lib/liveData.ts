import AsyncStorage from '@react-native-async-storage/async-storage';
import { NOAA_BEACH_HAZARDS, NOAA_RIP_CURRENT, NOAA_MARINE_STATEMENT, OPEN_METEO_BASE } from './config';

export interface LiveAlert {
  id: string;
  title: string;
  body: string;
  category: 'surf' | 'hike' | 'weather' | 'safety';
  severity: 'extreme' | 'severe' | 'moderate' | 'minor';
  time: string;
  source: string;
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

async function fetchNOAAFeatures(url: string): Promise<any[]> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': '(Groundswell App, app@groundswell.surf)',
        Accept: 'application/geo+json',
      },
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.features) ? json.features : [];
  } catch {
    return [];
  }
}

export async function fetchAndCacheAlerts(): Promise<LiveAlert[]> {
  const [beachFeats, ripFeats, marineFeats] = await Promise.all([
    fetchNOAAFeatures(NOAA_BEACH_HAZARDS),
    fetchNOAAFeatures(NOAA_RIP_CURRENT),
    fetchNOAAFeatures(NOAA_MARINE_STATEMENT),
  ]);

  const seen = new Set<string>();
  const alerts: LiveAlert[] = [];

  for (const f of [...beachFeats, ...ripFeats, ...marineFeats]) {
    const p = f?.properties;
    if (!p) continue;
    const uid = p.id ?? p['@id'] ?? f.id ?? `${Date.now()}-${Math.random()}`;
    if (seen.has(uid)) continue;
    seen.add(uid);

    const title = p.headline || p.event || 'NOAA Alert';
    const shortTitle = title.length > 80 ? title.slice(0, 77) + '...' : title;
    const rawSource: string = p.senderName ?? 'NWS';
    const source = rawSource.toLowerCase().startsWith('nws') ? 'NWS' : rawSource;

    alerts.push({
      id: uid,
      title: shortTitle,
      body: p.description ?? p.instruction ?? '',
      category: mapCategory(p.event ?? ''),
      severity: mapSeverity(p.severity ?? 'Moderate'),
      time: formatAlertTime(p.effective ?? p.sent ?? ''),
      source,
    });
  }

  if (alerts.length > 0) {
    await AsyncStorage.multiSet([
      [CACHE_ALERTS, JSON.stringify(alerts)],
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
): Promise<SpotWeather | null> {
  try {
    const currentVars = isTrail
      ? 'temperature_2m,windspeed_10m,winddirection_10m,precipitation,weathercode'
      : 'temperature_2m,windspeed_10m,winddirection_10m';

    const url =
      `${OPEN_METEO_BASE}?latitude=${lat}&longitude=${lon}` +
      `&current=${currentVars}` +
      `&windspeed_unit=mph&temperature_unit=fahrenheit`;

    const res = await fetch(url);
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

export function wmoToCondition(code: number | undefined): 'Dry' | 'Muddy' | 'Icy' {
  if (code == null) return 'Dry';
  if (code >= 71 && code <= 77) return 'Icy';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'Muddy';
  return 'Dry';
}
