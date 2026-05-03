import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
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
  formatElapsed,
  wmoToCondition,
  LiveAlert,
  SpotWeather,
} from '../lib/liveData';
import {
  submitReport,
  getActiveReports,
  confirmReport,
} from '../lib/supabaseService';
import { useAuth } from '../context/AuthContext';
import { ALERT_REFRESH_MS, WEATHER_REFRESH_MS } from '../lib/config';

type Tab = 'surf' | 'hike';

const REPORT_REFRESH_MS = 5 * 60 * 1000;

function severityToBannerType(s: LiveAlert['severity']): 'danger' | 'warning' | 'info' {
  if (s === 'extreme' || s === 'severe') return 'danger';
  if (s === 'moderate') return 'warning';
  return 'info';
}

export default function ExploreScreen() {
  const { user, sessionId } = useAuth();

  const [activeTab, setActiveTab] = useState<Tab>('surf');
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

  const [dbReports, setDbReports] = useState<UserReport[]>([]);

  const alertTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const weatherTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reportTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    const { data: cached, ts } = await getCachedAlerts();
    if (cached.length > 0) {
      setLiveAlerts(cached);
      setAlertsTs(ts);
    }
    try {
      const fresh = await fetchAndCacheAlerts();
      if (fresh.length > 0) {
        setLiveAlerts(fresh);
        setAlertsTs(Date.now());
      }
    } catch {
      // keep cached
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);

    const cachedSpot: Record<string, SpotWeather> = {};
    const cachedTrail: Record<string, SpotWeather> = {};
    let latestTs: number | null = null;

    for (const s of SURF_SPOTS) {
      const { data, ts } = await getCachedWeather(s.id);
      if (data) {
        cachedSpot[s.id] = data;
        if (ts && (!latestTs || ts > latestTs)) latestTs = ts;
      }
    }
    for (const t of HIKE_TRAILS) {
      const { data, ts } = await getCachedWeather(t.id);
      if (data) {
        cachedTrail[t.id] = data;
        if (ts && (!latestTs || ts > latestTs)) latestTs = ts;
      }
    }
    if (Object.keys(cachedSpot).length > 0) setSpotWeather(cachedSpot);
    if (Object.keys(cachedTrail).length > 0) setTrailWeather(cachedTrail);
    if (latestTs) setWeatherTs(latestTs);

    try {
      const [freshSpotResults, freshTrailResults] = await Promise.all([
        Promise.all(SURF_SPOTS.map(s => fetchAndCacheWeather(s.id, s.coordinate.latitude, s.coordinate.longitude, false))),
        Promise.all(HIKE_TRAILS.map(t => fetchAndCacheWeather(t.id, t.coordinate.latitude, t.coordinate.longitude, true))),
      ]);

      const newSpot: Record<string, SpotWeather> = {};
      SURF_SPOTS.forEach((s, i) => { if (freshSpotResults[i]) newSpot[s.id] = freshSpotResults[i]!; });
      const newTrail: Record<string, SpotWeather> = {};
      HIKE_TRAILS.forEach((t, i) => { if (freshTrailResults[i]) newTrail[t.id] = freshTrailResults[i]!; });

      if (Object.keys(newSpot).length > 0) setSpotWeather(prev => ({ ...prev, ...newSpot }));
      if (Object.keys(newTrail).length > 0) setTrailWeather(prev => ({ ...prev, ...newTrail }));
      setWeatherTs(Date.now());
    } catch {
      // keep cached
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const loadReports = useCallback(async () => {
    try {
      const [surfResults, hikeResults] = await Promise.all([
        Promise.all(SURF_SPOTS.map(s => getActiveReports(s.id, 'surf'))),
        Promise.all(HIKE_TRAILS.map(t => getActiveReports(t.id, 'hike'))),
      ]);
      const all = [...surfResults.flat(), ...hikeResults.flat()];
      if (all.length > 0) setDbReports(all);
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    loadAlerts();
    loadWeather();
    loadReports();

    alertTimerRef.current = setInterval(loadAlerts, ALERT_REFRESH_MS);
    weatherTimerRef.current = setInterval(loadWeather, WEATHER_REFRESH_MS);
    reportTimerRef.current = setInterval(loadReports, REPORT_REFRESH_MS);

    return () => {
      if (alertTimerRef.current) clearInterval(alertTimerRef.current);
      if (weatherTimerRef.current) clearInterval(weatherTimerRef.current);
      if (reportTimerRef.current) clearInterval(reportTimerRef.current);
    };
  }, [loadAlerts, loadWeather, loadReports]);

  const liveSurfSpots: SurfSpot[] = useMemo(() => {
    const updatedLabel = weatherTs ? formatElapsed(weatherTs) : null;
    return SURF_SPOTS.map(spot => {
      const w = spotWeather[spot.id];
      if (!w) return spot;
      return {
        ...spot,
        windSpeed: w.windSpeed,
        windDirection: w.windDirection,
        waterTemp: w.temperature,
        lastUpdated: updatedLabel ?? spot.lastUpdated,
      };
    });
  }, [spotWeather, weatherTs]);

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
    return db.length > 0 ? db : SURF_REPORTS;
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
    await submitReport({
      spotId: reportSpotId,
      spotType: surfSpot ? 'surf' : 'hike',
      hazardKey: data.hazardKey,
      note: data.note,
      latitude: spot?.coordinate.latitude,
      longitude: spot?.coordinate.longitude,
      userId: user?.id ?? null,
      sessionId,
    });
    loadReports();
  }

  async function handleConfirmReport(reportId: string) {
    if (!user) return;
    await confirmReport(reportId, user.id);
    loadReports();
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
              🏄 Surf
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
        {activeTab === 'surf' ? (
          <SurfMapView
            spots={liveSurfSpots}
            userReports={activeSurfReports}
            onDropReport={openReport}
            onConfirmReport={handleConfirmReport}
            focusSpotId={focusSurfSpotId}
            onFocusHandled={() => setFocusSurfSpotId(null)}
          />
        ) : (
          <HikeMapView
            trails={liveHikeTrails}
            userReports={activeHikeReports}
            onDropReport={openReport}
            focusTrailId={focusHikeTrailId}
            onFocusHandled={() => setFocusHikeTrailId(null)}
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
