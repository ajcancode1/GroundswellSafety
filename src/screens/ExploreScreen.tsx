import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { SURF_SPOTS, SurfSpot } from '../data/surfSpots';
import { HIKE_TRAILS, HikeTrail } from '../data/hikeTrails';
import { SURF_REPORTS, HIKE_REPORTS, UserReport } from '../data/userReports';
import AlertBanner from '../components/AlertBanner';
import BestSpotCard from '../components/BestSpotCard';
import DropReportModal, { DropReportData } from '../components/DropReportModal';
import SurfMapView from '../components/SurfMapView';
import HikeMapView from '../components/HikeMapView';
import {
  fetchAndCacheAlerts,
  getCachedAlerts,
  fetchAndCacheWeather,
  getCachedWeather,
  fetchAndCacheBuoyData,
  getCachedBuoyData,
  fetchAndCacheSurfZoneForecast,
  getCachedSurfZoneForecast,
  formatElapsed,
  wmoToCondition,
  LiveAlert,
  SpotWeather,
  BuoyData,
  SurfZoneForecast,
} from '../lib/liveData';
import {
  submitReport,
  getActiveReports,
  confirmReport,
  normalizeReportForMap,
} from '../lib/supabaseService';
import { useAuth } from '../context/AuthContext';
import { ALERT_REFRESH_MS, WEATHER_REFRESH_MS, BUOY_REFRESH_MS } from '../lib/config';

type Tab = 'surf' | 'hike';

// Open-Meteo weather data plus the real time it was fetched/cached — see
// spotWeather/trailWeather below for why this is tracked per-item rather
// than as one shared "weather updated" timestamp.
type TimestampedWeather = SpotWeather & { fetchedAt: number | null };

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const UNAVAILABLE = '—';

function severityToBannerType(s: LiveAlert['severity']): 'danger' | 'warning' | 'info' {
  if (s === 'extreme' || s === 'severe') return 'danger';
  if (s === 'moderate') return 'warning';
  return 'info';
}

export default function ExploreScreen() {
  const { user, sessionId } = useAuth();

  const [activeTab, setActiveTab] = useState<Tab>('surf');
  const activeTabRef = useRef<Tab>('surf');
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  const [modalVisible, setModalVisible] = useState(false);
  const [reportSpotId, setReportSpotId] = useState<string | undefined>();

  const [focusSurfSpotId, setFocusSurfSpotId] = useState<string | null>(null);
  const [focusHikeTrailId, setFocusHikeTrailId] = useState<string | null>(null);

  const [liveAlerts, setLiveAlerts] = useState<LiveAlert[]>([]);
  const [alertsTs, setAlertsTs] = useState<number | null>(null);
  const [alertsLoading, setAlertsLoading] = useState(false);

  // Each entry carries its OWN fetch timestamp (fetchedAt) rather than sharing
  // one blanket "weather updated" timestamp across every spot/trail. A single
  // shared timestamp previously got bumped to Date.now() once the whole
  // staggered batch finished, even for individual spots whose fetch failed
  // and kept stale/absent data — falsely implying everything had just
  // refreshed. Per-item timestamps make "how old is THIS spot's reading"
  // accurate regardless of which other spots succeeded or failed this cycle.
  const [spotWeather, setSpotWeather] = useState<Record<string, TimestampedWeather>>({});
  const [trailWeather, setTrailWeather] = useState<Record<string, TimestampedWeather>>({});
  const [weatherLoading, setWeatherLoading] = useState(false);

  const [buoyData, setBuoyData] = useState<BuoyData | null>(null);
  const [buoyTs, setBuoyTs] = useState<number | null>(null);
  const [buoyLoading, setBuoyLoading] = useState(true);

  const [surfZoneData, setSurfZoneData] = useState<Record<string, SurfZoneForecast>>({});
  const [surfZoneTs, setSurfZoneTs] = useState<number | null>(null);
  const [surfZoneLoading, setSurfZoneLoading] = useState(false);

  const [dbReports, setDbReports] = useState<UserReport[]>([]);
  // Distinguishes "confirmed zero active reports" from "the last fetch failed" —
  // dbReports alone can't tell those apart once it's empty.
  const [reportsLoadFailed, setReportsLoadFailed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const alertTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const weatherTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const buoyTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const surfZoneTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const loadAlerts = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setAlertsLoading(true);
    const { data: cached, ts } = await getCachedAlerts();
    if (cached.length > 0 && !signal?.aborted) {
      setLiveAlerts(cached);
      setAlertsTs(ts);
    }
    try {
      // A confirmed-empty live result is still a real result — write it even
      // when fresh.length === 0, otherwise a stale banner can never clear.
      const fresh = await fetchAndCacheAlerts(signal);
      if (!signal?.aborted) {
        setLiveAlerts(fresh);
        setAlertsTs(Date.now());
      }
    } catch {
      // keep cached
    } finally {
      if (!signal?.aborted) setAlertsLoading(false);
    }
  }, []);

  // Staggered weather loader — fetches one location at a time with 200ms gaps.
  // `tab` controls which spots/trails to load; defaults to 'all' for interval ticks.
  const loadWeather = useCallback(async (tab: 'surf' | 'hike' | 'all' = 'all', signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setWeatherLoading(true);

    const spotsToLoad = (tab === 'surf' || tab === 'all') ? SURF_SPOTS : [];
    const trailsToLoad = (tab === 'hike' || tab === 'all') ? HIKE_TRAILS : [];

    // Serve cache immediately — each entry keeps its own real cached age.
    const cachedSpot: Record<string, TimestampedWeather> = {};
    const cachedTrail: Record<string, TimestampedWeather> = {};
    for (const s of spotsToLoad) {
      const { data, ts } = await getCachedWeather(s.id);
      if (data) cachedSpot[s.id] = { ...data, fetchedAt: ts };
    }
    for (const t of trailsToLoad) {
      const { data, ts } = await getCachedWeather(t.id);
      if (data) cachedTrail[t.id] = { ...data, fetchedAt: ts };
    }
    if (Object.keys(cachedSpot).length > 0) setSpotWeather(prev => ({ ...prev, ...cachedSpot }));
    if (Object.keys(cachedTrail).length > 0) setTrailWeather(prev => ({ ...prev, ...cachedTrail }));

    try {
      // Stagger live fetches — 200ms between each to avoid thundering-herd crashes.
      // Each spot/trail's timestamp is only bumped when ITS OWN fetch actually
      // succeeds — a failure for one spot must never make a different spot's
      // still-stale reading look freshly updated.
      for (const s of spotsToLoad) {
        if (signal?.aborted) return;
        const result = await fetchAndCacheWeather(s.id, s.coordinate.latitude, s.coordinate.longitude, false, signal);
        if (result && !signal?.aborted) {
          setSpotWeather(prev => ({ ...prev, [s.id]: { ...result, fetchedAt: Date.now() } }));
        }
        if (!signal?.aborted) await delay(200);
      }
      for (const t of trailsToLoad) {
        if (signal?.aborted) return;
        const result = await fetchAndCacheWeather(t.id, t.coordinate.latitude, t.coordinate.longitude, true, signal);
        if (result && !signal?.aborted) {
          setTrailWeather(prev => ({ ...prev, [t.id]: { ...result, fetchedAt: Date.now() } }));
        }
        if (!signal?.aborted) await delay(200);
      }
    } catch {
      // keep cached
    } finally {
      if (!signal?.aborted) setWeatherLoading(false);
    }
  }, []);

  const loadBuoyData = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setBuoyLoading(true);
    const { data: cached, ts: cachedTs } = await getCachedBuoyData();
    if (cached && !signal?.aborted) {
      setBuoyData(cached);
      setBuoyTs(cachedTs);
      setBuoyLoading(false);
    }
    try {
      const fresh = await fetchAndCacheBuoyData(signal);
      if (fresh && !signal?.aborted) {
        setBuoyData(fresh);
        setBuoyTs(Date.now());
      }
    } catch {
      // keep cached — real age (buoyTs) stays as-is, never reset to "now"
    } finally {
      if (!signal?.aborted) setBuoyLoading(false);
    }
  }, []);

  const loadSurfZoneData = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;

    setSurfZoneLoading(true);

    try {
      const cachedResult = await getCachedSurfZoneForecast();

      if (
        cachedResult.data &&
        Object.keys(cachedResult.data).length > 0 &&
        !signal?.aborted
      ) {
        setSurfZoneData(cachedResult.data);
        setSurfZoneTs(cachedResult.ts);
        setSurfZoneLoading(false);
      }

      const fresh = await fetchAndCacheSurfZoneForecast(signal);

      if (fresh && Object.keys(fresh).length > 0 && !signal?.aborted) {
        setSurfZoneData(fresh);
        setSurfZoneTs(Date.now());
      }
    } catch {
      // Keep existing cached/current/static data.
    } finally {
      if (!signal?.aborted) {
        setSurfZoneLoading(false);
      }
    }
  }, []);

  const loadReports = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    if (__DEV__) console.log("SURF REPORT REFRESH START");
    try {
      const [surfResults, hikeResults] = await Promise.all([
        Promise.all(SURF_SPOTS.map(s => getActiveReports(s.id, 'surf'))),
        Promise.all(HIKE_TRAILS.map(t => getActiveReports(t.id, 'hike'))),
      ]);

      const seen = new Set<string>();
      const normalizeBatch = (batch: UserReport[]) =>
        batch
          .map(r => {
            const n = normalizeReportForMap(r);
            if (n === null && __DEV__) {
              console.warn("SURF REPORT FILTERED OUT", r.id, "failed normalization (bad id or invalid coordinates)");
            }
            return n;
          })
          .filter((r): r is UserReport => r !== null)
          .filter(r => {
            if (seen.has(r.id)) {
              if (__DEV__) console.warn("SURF REPORT FILTERED OUT", r.id, "duplicate id");
              return false;
            }
            seen.add(r.id);
            return true;
          });

      const freshSurf = normalizeBatch(surfResults.flat());
      const freshHike = normalizeBatch(hikeResults.flat());

      if (__DEV__) console.log("SURF REPORT REFRESH COMPLETE", freshSurf.length + freshHike.length);

      if (!signal?.aborted) {
        requestAnimationFrame(() => {
          if (signal?.aborted) return;
          setReportsLoadFailed(false);
          // getActiveReports now throws on a genuine fetch failure (caught below),
          // so reaching here means the request succeeded — an empty result is a
          // confirmed "no active reports" and must replace stale state, not be
          // papered over with whatever was previously displayed.
          setDbReports([...freshSurf, ...freshHike]);
        });
      }
    } catch (e) {
      // A genuine fetch failure (not "confirmed zero reports") — keep whatever
      // was already displayed and flag it so the UI can tell the two apart.
      if (__DEV__) console.warn("SURF REPORT REFRESH FAILED - keeping previous reports", e);
      if (!signal?.aborted) setReportsLoadFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      const { signal } = controller;
      const tab = activeTabRef.current;
      const otherTab: Tab = tab === 'surf' ? 'hike' : 'surf';

      // Stagger all API loads — spot locations are static so the map renders
      // immediately, then each data source lands one at a time to avoid
      // simultaneous state updates crashing the map on first paint.
      const weatherId = setTimeout(() => {
        if (!signal.aborted) loadWeather(tab, signal);
      }, 1000);
      const weatherOtherId = setTimeout(() => {
        if (!signal.aborted) loadWeather(otherTab, signal);
      }, 1500);
      const reportsId = setTimeout(() => {
        if (!signal.aborted) loadReports(signal);
      }, 2000);
      const buoyId = setTimeout(() => {
        if (!signal.aborted) loadBuoyData(signal);
      }, 3000);
      const surfZoneId = setTimeout(() => {
        if (!signal.aborted) loadSurfZoneData(signal);
      }, 3500);
      const alertsId = setTimeout(() => {
        if (!signal.aborted) loadAlerts(signal);
      }, 4000);

      if (!alertTimerRef.current) alertTimerRef.current = setInterval(() => loadAlerts(), ALERT_REFRESH_MS);
      if (!weatherTimerRef.current) weatherTimerRef.current = setInterval(() => loadWeather('all'), WEATHER_REFRESH_MS);
      if (!buoyTimerRef.current) buoyTimerRef.current = setInterval(() => loadBuoyData(), BUOY_REFRESH_MS);
      if (!surfZoneTimerRef.current) surfZoneTimerRef.current = setInterval(() => loadSurfZoneData(), BUOY_REFRESH_MS);

      return () => {
        controller.abort();
        clearTimeout(weatherId);
        clearTimeout(weatherOtherId);
        clearTimeout(reportsId);
        clearTimeout(buoyId);
        clearTimeout(surfZoneId);
        clearTimeout(alertsId);
        if (alertTimerRef.current) { clearInterval(alertTimerRef.current); alertTimerRef.current = null; }
        if (weatherTimerRef.current) { clearInterval(weatherTimerRef.current); weatherTimerRef.current = null; }
        if (buoyTimerRef.current) { clearInterval(buoyTimerRef.current); buoyTimerRef.current = null; }
        if (surfZoneTimerRef.current) { clearInterval(surfZoneTimerRef.current); surfZoneTimerRef.current = null; }
      };
    }, [loadAlerts, loadWeather, loadReports, loadBuoyData, loadSurfZoneData]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        loadReports();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [loadReports]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([
      loadAlerts(),
      loadWeather('all'),
      loadReports(),
      loadBuoyData(),
      loadSurfZoneData(),
    ]);
    setIsRefreshing(false);
  }, [loadAlerts, loadWeather, loadReports, loadBuoyData, loadSurfZoneData]);

  // Builds each live spot's fields from real sources only, per metric, with
  // its own compact source/freshness caption. A metric with no legitimate
  // live or cached source this cycle becomes UNAVAILABLE — it never falls
  // back to the static seed value (which would silently present hard-coded
  // demo data as a current reading).
  const liveSurfSpots: SurfSpot[] = useMemo(() => {
    const zoneAge = surfZoneTs ? formatElapsed(surfZoneTs) : 'cached';
    const buoyAge = buoyTs ? formatElapsed(buoyTs) : 'cached';

    return SURF_SPOTS.map(spot => {
      const w = spotWeather[spot.id];
      const z = surfZoneData[spot.id];
      const windAge = w?.fetchedAt ? formatElapsed(w.fetchedAt) : 'cached';

      // Wave height: NWS surf-zone forecast, else buoy 44025 as an explicit
      // offshore fallback, else unavailable.
      let waveHeight = UNAVAILABLE;
      let waveHeightCaption: string | undefined;
      if (z?.waveHeight) {
        waveHeight = z.waveHeight;
        waveHeightCaption = `NWS surf zone · ${zoneAge}`;
      } else if (buoyData) {
        waveHeight = buoyData.waveHeight;
        waveHeightCaption = `Buoy 44025 (offshore) · ${buoyAge}`;
      }

      // Water temperature: NWS surf-zone forecast, else buoy 44025 (offshore
      // fallback), else unavailable.
      let waterTemp = UNAVAILABLE;
      let waterTempCaption: string | undefined;
      if (z?.waterTemp) {
        waterTemp = z.waterTemp;
        waterTempCaption = `NWS surf zone · ${zoneAge}`;
      } else if (buoyData) {
        waterTemp = buoyData.waterTemp;
        waterTempCaption = `Buoy 44025 (offshore) · ${buoyAge}`;
      }

      // Wind: Open-Meteo model estimate at the beach coordinate only. Both
      // fields must be genuinely present — fetchAndCacheWeather only ever
      // sets them together from real finite numbers, never fabricated.
      let windSpeed = UNAVAILABLE;
      let windDirection = UNAVAILABLE;
      let windCaption: string | undefined;
      if (w?.windSpeed != null && w?.windDirection != null) {
        windSpeed = w.windSpeed;
        windDirection = w.windDirection;
        windCaption = `Open-Meteo model est. · ${windAge}`;
      }

      // Rip-current risk: NWS surf-zone forecast for this beach's mapped zone
      // only — never the offshore buoy, never invented.
      let ripCurrentRisk: SurfSpot['ripCurrentRisk'] = 'unavailable';
      let ripRiskCaption: string | undefined;
      if (z?.ripCurrentRisk) {
        ripCurrentRisk = z.ripCurrentRisk;
        ripRiskCaption = `NWS surf zone · ${zoneAge}`;
      }

      // Swell direction/period: buoy 44025 only, explicitly offshore.
      let swellDirection = UNAVAILABLE;
      let swellPeriod: string | undefined;
      let swellCaption: string | undefined;
      if (buoyData) {
        swellDirection = buoyData.swellDirection;
        swellPeriod = buoyData.period;
        swellCaption = `Buoy 44025 (offshore) · ${buoyAge}`;
      }

      // Tide: NWS surf-zone forecast only; direction only when the parser
      // could reliably compute it (see liveData.ts) — never guessed.
      let tide = UNAVAILABLE;
      let tideDirection: SurfSpot['tideDirection'] = 'unavailable';
      if (z?.tide) {
        tide = z.tide;
        tideDirection = z.tideDirection ?? 'unavailable';
      }

      // Headline freshness = the most recent of the sources actually consulted
      // for this spot this cycle (never the static seed's baked-in string).
      const rawTimestamps = [
        w?.fetchedAt ?? null,
        z ? surfZoneTs : null,
        buoyData ? buoyTs : null,
      ].filter((t): t is number => t != null);
      const latestTs = rawTimestamps.length > 0 ? Math.max(...rawTimestamps) : null;

      return {
        ...spot,
        waveHeight, waterTemp, windSpeed, windDirection, ripCurrentRisk,
        swellDirection, swellPeriod, tide, tideDirection,
        lastUpdated: latestTs ? formatElapsed(latestTs) : 'Unavailable',
        liveMeta: { waveHeightCaption, waterTempCaption, windCaption, ripRiskCaption, swellCaption },
      };
    });
  }, [spotWeather, buoyData, buoyTs, surfZoneData, surfZoneTs]);

  // Trails have exactly one live source (Open-Meteo). Condition is always a
  // weather-code-based estimate, labeled as such, never an observation — and
  // never the static seed's Dry/Muddy/Icy when there's no live basis for it.
  const liveHikeTrails: HikeTrail[] = useMemo(() => {
    return HIKE_TRAILS.map(trail => {
      const w = trailWeather[trail.id];
      // fetchAndCacheWeather only ever sets `temperature` from a genuine
      // finite reading — a missing field here means the API response was
      // incomplete, not that the temperature was legitimately "0-ish."
      if (!w || w.temperature == null) {
        return { ...trail, temperature: UNAVAILABLE, condition: 'Unavailable', lastUpdated: 'Unavailable', liveMeta: {} };
      }
      const ageLabel = w.fetchedAt ? formatElapsed(w.fetchedAt) : 'cached';
      const estimatedCondition = wmoToCondition(w.weatherCode, w.precipitation);
      return {
        ...trail,
        temperature: w.temperature,
        condition: estimatedCondition ?? 'Unavailable',
        lastUpdated: ageLabel,
        liveMeta: {
          temperatureCaption: `Open-Meteo · ${ageLabel}`,
          conditionCaption: estimatedCondition ? `Weather-based estimate · ${ageLabel}` : undefined,
        },
      };
    });
  }, [trailWeather]);

  // Demo/sample reports are dev-only scaffolding, never a production fallback.
  // A genuinely empty Supabase result renders as an empty list — the only case
  // where the demo array may appear is __DEV__ *and* the fetch actually
  // succeeded (reportsLoadFailed === false); a failed fetch keeps whatever was
  // already on screen (handled in loadReports) rather than swapping in fake data.
  function withDemoFallback(db: UserReport[], demo: UserReport[]): UserReport[] {
    if (db.length > 0) return db;
    if (!__DEV__ || reportsLoadFailed || demo.length === 0) return [];
    return demo.map(r => ({ ...r, label: `${r.label} (Demo)` }));
  }

  const activeSurfReports = useMemo(
    () => withDemoFallback(dbReports.filter(r => r.type === 'surf'), SURF_REPORTS),
    [dbReports, reportsLoadFailed],
  );

  const activeHikeReports = useMemo(
    () => withDemoFallback(dbReports.filter(r => r.type === 'hike'), HIKE_REPORTS),
    [dbReports, reportsLoadFailed],
  );

  const allActiveReports = useMemo(
    () => [...activeSurfReports, ...activeHikeReports],
    [activeSurfReports, activeHikeReports],
  );

  const bannerAlerts = useMemo(() => {
    if (liveAlerts.length === 0) return [];
    const relevant = activeTab === 'surf'
      ? liveAlerts.filter(a => a.category === 'surf' || a.category === 'weather')
      : liveAlerts.filter(a => a.category === 'hike' || a.category === 'weather');
    if (relevant.length === 0) return [];
    const top = [...relevant].sort((a, b) => {
      const rank: Record<LiveAlert['severity'], number> = { extreme: 3, severe: 2, moderate: 1, minor: 0 };
      return rank[b.severity] - rank[a.severity];
    })[0];
    return [{ id: 1, message: `${top.source}: ${top.title}`, type: severityToBannerType(top.severity) }];
  }, [liveAlerts, activeTab]);

  function openReport(spotId?: string) {
    setReportSpotId(spotId);
    setModalVisible(true);
  }

  const reportLabel = reportSpotId
    ? (SURF_SPOTS.find(s => s.id === reportSpotId)?.name ??
        HIKE_TRAILS.find(t => t.id === reportSpotId)?.name)
    : undefined;

  async function handleSubmitReport(data: DropReportData): Promise<{ success: boolean; error?: string }> {
    if (!reportSpotId) return { success: false };
    const surfSpot = SURF_SPOTS.find(s => s.id === reportSpotId);
    const hikeTrail = HIKE_TRAILS.find(t => t.id === reportSpotId);
    const spot = surfSpot ?? hikeTrail;
    const spotType = surfSpot ? 'surf' : 'hike';
    if (__DEV__) {
      console.log('[ExploreScreen] REPORT SUBMIT PAYLOAD', {
        spotId: reportSpotId, spotType, hazardKey: data.hazardKey,
      });
    }
    const result = await submitReport({
      spotId: reportSpotId,
      spotType,
      hazardKey: data.hazardKey,
      note: data.note,
      latitude: spot?.coordinate.latitude,
      longitude: spot?.coordinate.longitude,
      userId: user?.id ?? null,
      sessionId,
    });
    if (__DEV__) console.log('[ExploreScreen] REPORT SUBMIT RESULT', result.success);
    if (result.success) {
      // Trigger a safe refetch after 4 s — gives Supabase time to commit and works on
      // both iOS and Android (onDismiss is iOS-only and fires 5.8 s after submit).
      setTimeout(() => loadReports(), 4000);
    }
    return result;
  }

  async function handleConfirmReport(reportId: string) {
    if (!user) return;
    await confirmReport(reportId, user.id);
    setTimeout(() => { loadReports(); }, 3000);
  }

  function handleBestSurfTap(spotId: string) {
    setActiveTab('surf');
    setFocusSurfSpotId(spotId);
  }

  function handleBestHikeTap(trailId: string) {
    setActiveTab('hike');
    setFocusHikeTrailId(trailId);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />

      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Text style={styles.appName} numberOfLines={1}>GROUNDSWELL</Text>
          <Text style={styles.tagline}>Know Before You Go</Text>
        </View>
        <View style={styles.tabToggle}>
          <TouchableOpacity
            style={[styles.toggleBtn, activeTab === 'surf' && styles.toggleBtnActive]}
            onPress={() => setActiveTab('surf')}
            accessibilityRole="tab"
            accessibilityLabel="Beach"
            accessibilityState={{ selected: activeTab === 'surf' }}
          >
            <Text style={[styles.toggleText, activeTab === 'surf' && styles.toggleTextActive]}>
              🏖️ Beach
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, activeTab === 'hike' && styles.toggleBtnActive]}
            onPress={() => setActiveTab('hike')}
            accessibilityRole="tab"
            accessibilityLabel="Hike"
            accessibilityState={{ selected: activeTab === 'hike' }}
          >
            <Text style={[styles.toggleText, activeTab === 'hike' && styles.toggleTextActive]}>
              🥾 Hike
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <BestSpotCard
        surfSpots={liveSurfSpots}
        hikeTrails={liveHikeTrails}
        userReports={allActiveReports}
        onSurfPress={handleBestSurfTap}
        onHikePress={handleBestHikeTap}
      />

      {(alertsLoading || weatherLoading) && (
        <View style={styles.loadingBar}>
          <ActivityIndicator size="small" color={colors.accent} style={styles.loadingSpinner} />
          <Text style={styles.loadingText}>
            {alertsLoading ? 'Fetching NOAA alerts…' : 'Updating conditions…'}
          </Text>
        </View>
      )}

      {reportsLoadFailed && (
        <View style={styles.loadingBar}>
          <Text style={styles.reportsStatusText}>
            {dbReports.length > 0
              ? 'Unable to refresh community reports · showing last available reports'
              : 'Community reports unavailable'}
          </Text>
        </View>
      )}

      {bannerAlerts.map(a => (
        <AlertBanner key={a.id} message={a.message} type={a.type as any} />
      ))}

      <View style={styles.mapContainer}>
        {activeTab === 'surf' && (
          <SurfMapView
            spots={liveSurfSpots}
            userReports={activeSurfReports}
            onDropReport={openReport}
            onConfirmReport={handleConfirmReport}
            focusSpotId={focusSurfSpotId}
            onFocusHandled={() => setFocusSurfSpotId(null)}
            onRefresh={handleRefresh}
            refreshing={isRefreshing}
          />
        )}
        {activeTab === 'hike' && (
          <HikeMapView
            trails={liveHikeTrails}
            userReports={activeHikeReports}
            onDropReport={openReport}
            focusTrailId={focusHikeTrailId}
            onFocusHandled={() => setFocusHikeTrailId(null)}
            onRefresh={handleRefresh}
            refreshing={isRefreshing}
          />
        )}
      </View>

      <DropReportModal
        visible={modalVisible}
        spotName={reportLabel}
        onClose={() => setModalVisible(false)}
        onSubmit={handleSubmitReport}
        onDismiss={() => setTimeout(() => loadReports(), 3000)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 12,
  },
  topBarLeft: {
    flex: 1,
    flexShrink: 0,
  },
  appName: {
    color: colors.accentLight,
    fontSize: 11,
    fontFamily: 'Syne_800ExtraBold',
    letterSpacing: 1,
    lineHeight: 15,
    flexShrink: 0,
  },
  tagline: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    letterSpacing: 0.5,
    marginTop: 1,
  },
  tabToggle: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundCard,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 0,
  },
  toggleBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: colors.accent,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  toggleTextActive: {
    color: '#fff',
  },
  loadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 8,
  },
  loadingSpinner: {
    transform: [{ scale: 0.7 }],
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  reportsStatusText: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  mapContainer: {
    flex: 1,
  },
});
