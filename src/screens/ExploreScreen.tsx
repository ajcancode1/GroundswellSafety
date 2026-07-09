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

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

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

  const [spotWeather, setSpotWeather] = useState<Record<string, SpotWeather>>({});
  const [trailWeather, setTrailWeather] = useState<Record<string, SpotWeather>>({});
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherTs, setWeatherTs] = useState<number | null>(null);

  const [buoyData, setBuoyData] = useState<BuoyData | null>(null);
  const [buoyLoading, setBuoyLoading] = useState(true);

  const [surfZoneData, setSurfZoneData] = useState<Record<string, SurfZoneForecast>>({});
  const [surfZoneTs, setSurfZoneTs] = useState<number | null>(null);
  const [surfZoneLoading, setSurfZoneLoading] = useState(false);

  const [dbReports, setDbReports] = useState<UserReport[]>([]);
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
      const fresh = await fetchAndCacheAlerts(signal);
      if (fresh.length > 0 && !signal?.aborted) {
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

    // Serve cache immediately
    const cachedSpot: Record<string, SpotWeather> = {};
    const cachedTrail: Record<string, SpotWeather> = {};
    let latestTs: number | null = null;
    for (const s of spotsToLoad) {
      const { data, ts } = await getCachedWeather(s.id);
      if (data) { cachedSpot[s.id] = data; if (ts && (!latestTs || ts > latestTs)) latestTs = ts; }
    }
    for (const t of trailsToLoad) {
      const { data, ts } = await getCachedWeather(t.id);
      if (data) { cachedTrail[t.id] = data; if (ts && (!latestTs || ts > latestTs)) latestTs = ts; }
    }
    if (Object.keys(cachedSpot).length > 0) setSpotWeather(prev => ({ ...prev, ...cachedSpot }));
    if (Object.keys(cachedTrail).length > 0) setTrailWeather(prev => ({ ...prev, ...cachedTrail }));
    if (latestTs) setWeatherTs(latestTs);

    try {
      // Stagger live fetches — 200ms between each to avoid thundering-herd crashes
      for (const s of spotsToLoad) {
        if (signal?.aborted) return;
        const result = await fetchAndCacheWeather(s.id, s.coordinate.latitude, s.coordinate.longitude, false, signal);
        if (result && !signal?.aborted) setSpotWeather(prev => ({ ...prev, [s.id]: result }));
        if (!signal?.aborted) await delay(200);
      }
      for (const t of trailsToLoad) {
        if (signal?.aborted) return;
        const result = await fetchAndCacheWeather(t.id, t.coordinate.latitude, t.coordinate.longitude, true, signal);
        if (result && !signal?.aborted) setTrailWeather(prev => ({ ...prev, [t.id]: result }));
        if (!signal?.aborted) await delay(200);
      }
      if (!signal?.aborted) setWeatherTs(Date.now());
    } catch {
      // keep cached
    } finally {
      if (!signal?.aborted) setWeatherLoading(false);
    }
  }, []);

  const loadBuoyData = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setBuoyLoading(true);
    const { data: cached } = await getCachedBuoyData();
    if (cached && !signal?.aborted) {
      setBuoyData(cached);
      setBuoyLoading(false);
    }
    try {
      const fresh = await fetchAndCacheBuoyData(signal);
      if (fresh && !signal?.aborted) setBuoyData(fresh);
    } catch {
      // keep cached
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
    console.log("SURF REPORT REFRESH START");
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
            if (n === null) {
              console.warn("SURF REPORT FILTERED OUT", r, "failed normalization (bad id or invalid coordinates)");
            }
            return n;
          })
          .filter((r): r is UserReport => r !== null)
          .filter(r => {
            if (seen.has(r.id)) {
              console.warn("SURF REPORT FILTERED OUT", r, "duplicate id");
              return false;
            }
            seen.add(r.id);
            return true;
          });

      const freshSurf = normalizeBatch(surfResults.flat());
      const freshHike = normalizeBatch(hikeResults.flat());

      const surfBySpot: Record<string, number> = {};
      freshSurf.forEach(r => { surfBySpot[r.spotId] = (surfBySpot[r.spotId] ?? 0) + 1; });
      Object.entries(surfBySpot).forEach(([spotId, count]) => {
        console.log("SURF REPORTS FOR SPOT", spotId, count);
      });

      console.log("SURF REPORT REFRESH COMPLETE", freshSurf.length + freshHike.length);

      if (!signal?.aborted) {
        requestAnimationFrame(() => {
          if (signal?.aborted) return;
          setDbReports(prev => {
            const prevSurf = prev.filter(r => r.type === 'surf');
            // If the surf fetch returned empty but we have previous valid surf reports,
            // preserve them — the RPC may have had a transient failure while hike
            // results came back fine, which would otherwise wipe surf from state.
            if (freshSurf.length === 0 && prevSurf.length > 0) {
              console.warn("SURF REPORT FETCH EMPTY - preserving previous reports");
              const merged = [...prevSurf, ...freshHike];
              return merged.length > 0 ? merged : prev;
            }
            const merged = [...freshSurf, ...freshHike];
            return merged.length > 0 ? merged : prev;
          });
        });
      }
    } catch {
      // keep existing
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

  const liveSurfSpots: SurfSpot[] = useMemo(() => {
    const updatedLabel = weatherTs ? formatElapsed(weatherTs) : null;
    const buoyWaterTemp = buoyData ? buoyData.waterTemp : null;
    return SURF_SPOTS.map(spot => {
      const w = spotWeather[spot.id];
      const z = surfZoneData[spot.id];
      const fallbackWaveHeight = buoyLoading && !buoyData ? 'Fetching...' : buoyData ? buoyData.waveHeight : spot.waveHeight;
      return {
        ...spot,
        waveHeight: z?.waveHeight ?? fallbackWaveHeight,
        waterTemp: z?.waterTemp ?? buoyWaterTemp ?? spot.waterTemp,
        tide: z?.tide ?? spot.tide,
        tideDirection: z?.tideDirection ?? spot.tideDirection,
        ripCurrentRisk: z?.ripCurrentRisk ?? spot.ripCurrentRisk,
        swellDirection: buoyData ? buoyData.swellDirection : spot.swellDirection,
        swellPeriod: buoyData ? buoyData.period : undefined,
        windSpeed: w ? w.windSpeed : spot.windSpeed,
        windDirection: w ? w.windDirection : spot.windDirection,
        lastUpdated: updatedLabel ?? spot.lastUpdated,
      };
    });
  }, [spotWeather, weatherTs, buoyData, buoyLoading, surfZoneData]);

  const liveHikeTrails: HikeTrail[] = useMemo(() => {
    const updatedLabel = weatherTs ? formatElapsed(weatherTs) : null;
    return HIKE_TRAILS.map(trail => {
      const w = trailWeather[trail.id];
      if (!w) return trail;
      return {
        ...trail,
        temperature: w.temperature,
        condition: w.weatherCode != null ? wmoToCondition(w.weatherCode) : trail.condition,
        lastUpdated: updatedLabel ?? trail.lastUpdated,
      };
    });
  }, [trailWeather, weatherTs]);

  // Use DB reports when available, fall back to static demo data
  const activeSurfReports = useMemo(() => {
    const db = dbReports.filter(r => r.type === 'surf');
    const result = db.length > 0 ? db : SURF_REPORTS;
    console.log("SURF REPORT DISPLAY COUNT", result.length);
    return result;
  }, [dbReports]);

  const activeHikeReports = useMemo(() => {
    const db = dbReports.filter(r => r.type === 'hike');
    return db.length > 0 ? db : HIKE_REPORTS;
  }, [dbReports]);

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

  async function handleSubmitReport(data: DropReportData) {
    if (!reportSpotId) return;
    const surfSpot = SURF_SPOTS.find(s => s.id === reportSpotId);
    const hikeTrail = HIKE_TRAILS.find(t => t.id === reportSpotId);
    const spot = surfSpot ?? hikeTrail;
    console.log('[ExploreScreen] REPORT SUBMIT PAYLOAD', {
      spotId: reportSpotId,
      spotType: surfSpot ? 'surf' : 'hike',
      hazardKey: data.hazardKey,
      latitude: spot?.coordinate.latitude,
      longitude: spot?.coordinate.longitude,
    });
    const spotType = surfSpot ? 'surf' : 'hike';
    const success = await submitReport({
      spotId: reportSpotId,
      spotType,
      hazardKey: data.hazardKey,
      note: data.note,
      latitude: spot?.coordinate.latitude,
      longitude: spot?.coordinate.longitude,
      userId: user?.id ?? null,
      sessionId,
    });
    console.log('[ExploreScreen] REPORT SUBMIT RESULT', success);
    if (success) {
      console.log("SURF REPORT SUBMITTED", {
        spotId: reportSpotId,
        spotType,
        hazardKey: data.hazardKey,
        emoji: data.emoji,
        label: data.label,
        latitude: spot?.coordinate.latitude,
        longitude: spot?.coordinate.longitude,
      });
      // Trigger a safe refetch after 4 s — gives Supabase time to commit and works on
      // both iOS and Android (onDismiss is iOS-only and fires 5.8 s after submit).
      setTimeout(() => loadReports(), 4000);
    }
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
          >
            <Text style={[styles.toggleText, activeTab === 'surf' && styles.toggleTextActive]}>
              🏖️ Beach
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, activeTab === 'hike' && styles.toggleBtnActive]}
            onPress={() => setActiveTab('hike')}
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
        onSubmit={(data) => {
          handleSubmitReport(data);
        }}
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
  mapContainer: {
    flex: 1,
  },
});
