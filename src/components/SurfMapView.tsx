// Mapbox token: see src/lib/config.ts — MAPBOX_TOKEN / MAPBOX_DARK_STYLE
// Full Mapbox integration (mapbox://styles/mapbox/dark-v11) requires @rnmapbox/maps + native build.
// The dark ocean style below approximates dark-v11 using react-native-maps custom styling.
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Alert,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import ReanimatedLib, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { SurfSpot, SurfRating, HAZARD_META } from '../data/surfSpots';
import { UserReport } from '../data/userReports';
import { isReportExpired } from '../utils/reportExpiry';
import { formatTimeUntilExpiry, getTimeUntilExpiry } from '../utils/reportExpiry';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { getHypeCount, addHype, deleteReport, normalizeReportForMap } from '../lib/supabaseService';
import BeachLocalChat from './BeachLocalChat';
import ReportBlockMenu from './ReportBlockMenu';
import TideScheduleCard from './TideScheduleCard';

const OCEAN_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0d1b2a' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7a94b0' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#091522' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#1e3050' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#9db4c8' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#112038' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#192e4a' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#3d5570' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#192e4a' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#6a8aaa' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d3870' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4a7ab0' }] },
  { featureType: 'water', elementType: 'labels.text.stroke', stylers: [{ color: '#0d3870' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#0f2030' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#0f1e35' }] },
];

// `rating` is static seed data (never live-enriched — see ExploreScreen's
// liveSurfSpots), so color-coding map pins by it read as a live quality/
// safety signal (green = pumping/good, red = poor/avoid) that isn't backed
// by any real current reading. All beach pins now share one neutral,
// informational color; tapping a pin still shows the beach's name and its
// real (live-or-unavailable) wave height, unchanged.
const RATING_COLORS: Record<SurfRating, string> = {
  PUMPING: '#4a9eff',
  FAIR: '#4a9eff',
  POOR: '#4a9eff',
  CLOSED: '#4a9eff',
};

const RIP_COLORS = { low: '#1a9e75', medium: '#e6a817', high: '#e03b2f' };

const INITIAL_REGION: Region = {
  latitude: 40.6200,
  longitude: -73.5500,
  latitudeDelta: 0.25,
  longitudeDelta: 0.50,
};

const CLUSTER_THRESHOLD = 0.3;

// Display-only latitude offset for surf report markers — separates them from the spot pin.
// Negative = south (toward the Atlantic for all Long Island south-shore beaches).
// ~89 m offshore. Never stored to Supabase; only used during map rendering.
const REPORT_DISPLAY_LAT_OFFSET = -0.0008;

const isValidCoord = (lat: any, lng: any): boolean => {
  return typeof lat === 'number' && typeof lng === 'number' &&
    !isNaN(lat) && !isNaN(lng) &&
    lat !== 0 && lng !== 0 &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
};

function normalizeSurfSpotForMap(spot: SurfSpot | null | undefined): SurfSpot | null {
  if (!spot) return null;
  const id = spot.id != null ? String(spot.id) : '';
  if (!id) {
    console.warn('[normalizeSurfSpotForMap] SKIP missing id', spot);
    return null;
  }
  if (!isValidCoord(spot.coordinate?.latitude, spot.coordinate?.longitude)) {
    console.warn('[normalizeSurfSpotForMap] SKIP invalid coordinates', id);
    return null;
  }
  const validRatings: SurfRating[] = ['PUMPING', 'FAIR', 'POOR', 'CLOSED'];
  // 'unavailable' must be a valid landing value here — without it, a spot
  // that legitimately has no live tide/rip-risk reading this cycle would get
  // silently coerced to 'low', fabricating a specific (and falsely reassuring)
  // reading out of an absence of data.
  const validTideDir = ['rising', 'falling', 'high', 'low', 'unavailable'] as const;
  const validCrowdLevel = ['light', 'moderate', 'packed'] as const;
  const validRipRisk = ['low', 'medium', 'high', 'unavailable'] as const;
  return {
    ...spot,
    id,
    name: spot.name != null ? String(spot.name) : 'Surf spot',
    location: spot.location != null ? String(spot.location) : '',
    waveHeight: spot.waveHeight != null ? String(spot.waveHeight) : '—',
    windSpeed: spot.windSpeed != null ? String(spot.windSpeed) : '—',
    windDirection: spot.windDirection != null ? String(spot.windDirection) : '—',
    waterTemp: spot.waterTemp != null ? String(spot.waterTemp) : '—',
    tide: spot.tide != null ? String(spot.tide) : '—',
    tideDirection: validTideDir.includes(spot.tideDirection as any) ? spot.tideDirection : 'unavailable',
    crowdLevel: validCrowdLevel.includes(spot.crowdLevel as any) ? spot.crowdLevel : 'light',
    ripCurrentRisk: validRipRisk.includes(spot.ripCurrentRisk as any) ? spot.ripCurrentRisk : 'unavailable',
    rating: validRatings.includes(spot.rating) ? spot.rating : 'POOR',
    lastUpdated: spot.lastUpdated != null ? String(spot.lastUpdated) : '',
    hypeCount: typeof spot.hypeCount === 'number' ? spot.hypeCount : 0,
    coordinate: {
      latitude: spot.coordinate.latitude,
      longitude: spot.coordinate.longitude,
    },
  };
}

// Display-only formatter for the beach-card wave-height readout — condenses verbose
// live values ("Around 1 foot") into compact form ("1 ft") without touching the
// underlying spot.waveHeight data. Never throws: any value it can't parse is
// returned unchanged so unknown/unavailable strings still render safely.
function formatWaveHeightDisplay(raw: string | null | undefined): string {
  if (raw == null) return '—';
  const value = String(raw).trim();
  if (!value) return '—';

  const rangeMatch = value.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    return `${rangeMatch[1]}–${rangeMatch[2]} ft`;
  }

  const singleMatch = value.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    return `${singleMatch[1]} ft`;
  }

  return value;
}

const SWELL_POSITIONS = [
  { latitude: 40.44, longitude: -73.65 },
  { latitude: 40.47, longitude: -72.82 },
  { latitude: 40.88, longitude: -71.92 },
];

const COMPASS_ARROW: Record<string, string> = {
  N: '↓', S: '↑', E: '←', W: '→',
  NE: '↙', NW: '↘', SE: '↖', SW: '↗',
  SSW: '↗', SSE: '↖', WSW: '↗', ESE: '↖', WNW: '↘', ENE: '↙',
};

// When true: report markers use custom emoji child views (stable, tracksViewChanges=false).
// When false: falls back to native default pin with title/description.
const USE_SAFE_SURF_REPORT_MARKERS = true;

// When false: surf report markers are not rendered on the map at all — reports still load
// and are shown in the selected beach's Community Reports section in the drawer instead.
// Set to true to restore the old behavior of plotting individual report pins on the map.
const SHOW_SURF_REPORT_MARKERS_ON_MAP = false;

// EMERGENCY FLAG (master) — when true, EVERY Marker in SurfMapView renders native-only (no custom children).
// Covers spot markers, report/hazard markers, swell arrows, and user location.
// Eliminates all RCTLegacyViewManagerInteropComponentView finalizeUpdates crashes.
// Set to false to restore custom marker rendering (use EMERGENCY_NATIVE_SURF_SPOT_MARKERS_ONLY for finer control).
const EMERGENCY_NATIVE_SURF_MAP_ONLY = true;

// Granular flag — when true (and EMERGENCY_NATIVE_SURF_MAP_ONLY is false), only surf spot markers
// use native-only pins. Other markers (reports, swell, user location) render normally.
const EMERGENCY_NATIVE_SURF_SPOT_MARKERS_ONLY = true;

const CARD_WIDTH = 158;
const CARD_GAP = 10;

// Draggable beach-hub sheet — two snap points, sized as a ratio of the measured
// container height so behavior stays consistent across iPhone screen sizes.
const SHEET_COLLAPSED_RATIO = 0.40; // matches the hub's original ~40% split with the map
const SHEET_EXPANDED_RATIO = 0.89; // opens tall enough for full content; small map/header peek stays visible
const SHEET_MIN_COLLAPSED_HEIGHT = 200;
const INITIAL_CONTAINER_HEIGHT_GUESS = Dimensions.get('window').height * 0.6;

function getOffsetCoordinate(
  base: { latitude: number; longitude: number },
  index: number,
  total: number,
): { latitude: number; longitude: number } {
  if (total <= 1) return base;
  const D = 0.002;
  let offsets: [number, number][];
  if (total === 2) {
    offsets = [[0, -D], [0, D]];
  } else if (total === 3) {
    offsets = [[0, -D], [0, D], [D, 0]];
  } else {
    offsets = [
      [D / 2, -D / 2], [D / 2, D / 2],
      [-D / 2, -D / 2], [-D / 2, D / 2],
    ];
  }
  const [latOff, lonOff] = offsets[index % offsets.length] ?? [0, 0];
  return { latitude: base.latitude + latOff, longitude: base.longitude + lonOff };
}

type DrawerTab = 'spots' | 'hazards' | 'swell';

const SOURCE_LABEL: Record<string, string> = {
  official: '🛡️ Official',
  community: '👤 Community',
  confirmed: '✓ Confirmed',
};

const SOURCE_COLOR: Record<string, string> = {
  official: '#4a9eff',
  community: colors.textMuted,
  confirmed: colors.accent,
};

interface Props {
  spots: SurfSpot[];
  userReports: UserReport[];
  onDropReport: (spotId: string) => void;
  onConfirmReport?: (reportId: string) => void;
  focusSpotId?: string | null;
  onFocusHandled?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

function SurfMapView({ spots, userReports, onDropReport, onConfirmReport, focusSpotId, onFocusHandled, onRefresh, refreshing }: Props) {
  const { user, sessionId, blockedUserIds } = useAuth();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const cardScrollRef = useRef<ScrollView>(null);

  const [selectedSpot, setSelectedSpot] = useState<SurfSpot | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('spots');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);

  // Hype counts loaded from DB
  const [hypeCounts, setHypeCounts] = useState<Record<string, number>>({});
  // Track which spots the user has hyped this session (optimistic)
  const [hypedSpots, setHypedSpots] = useState<Set<string>>(new Set());

  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());

  // Clustering state — start clustered since initial region is zoomed out
  const clusteredRef = useRef(INITIAL_REGION.latitudeDelta > CLUSTER_THRESHOLD);
  const [isClustered, setIsClustered] = useState(clusteredRef.current);

  const pulseScale = useRef(new Animated.Value(0.4)).current;
  const pulseOpacity = useRef(new Animated.Value(0.7)).current;
  const abortController = useRef(new AbortController());
  const isMounted = useRef(true);
  const [mapReady, setMapReady] = useState(false);

  // Draggable beach-hub sheet — collapsed/expanded snap points sized from the
  // measured container height (see onLayout on the root View below).
  const [containerHeight, setContainerHeight] = useState(INITIAL_CONTAINER_HEIGHT_GUESS);
  const collapsedHeight = Math.max(SHEET_MIN_COLLAPSED_HEIGHT, containerHeight * SHEET_COLLAPSED_RATIO);
  const expandedHeight = containerHeight * SHEET_EXPANDED_RATIO;
  const sheetTranslateY = useSharedValue(0);
  const sheetDragStartY = useSharedValue(0);
  const sheetMaxTranslateY = useSharedValue(0);
  const hasSetInitialSheetPosition = useRef(false);

  useEffect(() => {
    const nextMax = Math.max(0, expandedHeight - collapsedHeight);
    sheetMaxTranslateY.value = nextMax;
    if (!hasSetInitialSheetPosition.current) {
      sheetTranslateY.value = nextMax; // start collapsed, matching the hub's original height
      hasSetInitialSheetPosition.current = true;
    }
  }, [expandedHeight, collapsedHeight]); // eslint-disable-line react-hooks/exhaustive-deps

  const sheetPanGesture = Gesture.Pan()
    .onStart(() => {
      sheetDragStartY.value = sheetTranslateY.value;
    })
    .onUpdate((e) => {
      const next = sheetDragStartY.value + e.translationY;
      sheetTranslateY.value = Math.min(Math.max(next, 0), sheetMaxTranslateY.value);
    })
    .onEnd((e) => {
      const midpoint = sheetMaxTranslateY.value / 2;
      let target = sheetTranslateY.value < midpoint ? 0 : sheetMaxTranslateY.value;
      if (e.velocityY < -500) target = 0;
      else if (e.velocityY > 500) target = sheetMaxTranslateY.value;
      sheetTranslateY.value = withSpring(target, { damping: 22, stiffness: 210, mass: 0.9 });
    });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.value }],
  }));

  useEffect(() => {
    const t = setTimeout(() => {
      if (isMounted.current) setMapReady(true);
    }, 3000);
    return () => {
      clearTimeout(t);
      isMounted.current = false;
      abortController.current.abort();
    };
  }, []);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!abortController.current.signal.aborted && isMounted.current) {
          requestAnimationFrame(() => {
            if (isMounted.current) setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
          });
        }
      }
    })();
  }, []);

  useFocusEffect(
    useCallback(() => {
      pulseScale.setValue(0.4);
      pulseOpacity.setValue(0.7);
      const anim = Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(pulseScale, { toValue: 1, duration: 1400, useNativeDriver: true }),
            Animated.timing(pulseScale, { toValue: 0.4, duration: 0, useNativeDriver: true }),
          ]),
          Animated.sequence([
            Animated.timing(pulseOpacity, { toValue: 0, duration: 1400, useNativeDriver: true }),
            Animated.timing(pulseOpacity, { toValue: 0.7, duration: 0, useNativeDriver: true }),
          ]),
        ]),
      );
      anim.start();
      return () => {
        anim.stop();
        pulseScale.stopAnimation();
        pulseOpacity.stopAnimation();
      };
    }, [pulseScale, pulseOpacity]),
  );

  // Load real hype counts for all spots on mount
  useEffect(() => {
    const { signal } = abortController.current;
    async function loadHypeCounts() {
      const results = await Promise.all(
        spots.map(s => getHypeCount(s.id, 'surf').then(count => ({ id: s.id, count }))),
      );
      if (signal.aborted || !isMounted.current) return;
      const map: Record<string, number> = {};
      results.forEach(r => { map[r.id] = r.count; });
      requestAnimationFrame(() => { if (isMounted.current) setHypeCounts(map); });
    }
    loadHypeCounts();
  }, [spots]);

  async function handleHype(spotId: string) {
    if (hypedSpots.has(spotId)) return;
    if (isMounted.current) requestAnimationFrame(() => {
      if (!isMounted.current) return;
      setHypedSpots(prev => new Set(prev).add(spotId));
      setHypeCounts(prev => ({ ...prev, [spotId]: (prev[spotId] ?? 0) + 1 }));
    });
    const newCount = await addHype(spotId, 'surf', user?.id ?? null, sessionId);
    if (isMounted.current) requestAnimationFrame(() => {
      if (isMounted.current && newCount > 0) setHypeCounts(prev => ({ ...prev, [spotId]: newCount }));
    });
  }

  const activeReports = useMemo(
    () => userReports
      .map(r => normalizeReportForMap(r))
      .filter((r): r is UserReport => {
        if (r === null) return false;
        if (isReportExpired(r)) {
          console.warn("SURF REPORT HIDDEN", r.id, "expired");
          return false;
        }
        if (deletedIds.has(r.id)) {
          console.warn("SURF REPORT HIDDEN", r.id, "deleted by user this session");
          return false;
        }
        if (r.userId && blockedUserIds.has(r.userId)) {
          return false;
        }
        return true;
      }),
    [userReports, deletedIds, blockedUserIds],
  );

  function handleDeleteReport(report: (typeof activeReports)[0]) {
    Alert.alert('Remove this report?', `${report.emoji ?? '📍'} ${report.label}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const ok = await deleteReport(report.id, sessionId, user?.id ?? null);
          if (isMounted.current) requestAnimationFrame(() => {
            if (isMounted.current && ok) setDeletedIds(prev => new Set([...prev, report.id]));
          });
        },
      },
    ]);
  }

  const offsetReports = useMemo(() => {
    const validReports = activeReports.filter(r => {
      if (!isValidCoord(r.coordinate?.latitude, r.coordinate?.longitude)) {
        console.warn("SURF REPORT HIDDEN", r.id, "invalid coordinates after normalization");
        return false;
      }
      return true;
    });

    // Apply a small deterministic south offset (toward water) to every report's
    // display coordinate so the native red pin does not overlap the spot pin.
    // Display-only — Supabase data is unchanged.
    const shiftedItems = validReports.map(r => ({
      report: r,
      base: { latitude: r.coordinate.latitude + REPORT_DISPLAY_LAT_OFFSET, longitude: r.coordinate.longitude },
    }));

    const groups = new Map<string, typeof shiftedItems>();
    for (const item of shiftedItems) {
      const key = `${item.base.latitude.toFixed(4)},${item.base.longitude.toFixed(4)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }

    return shiftedItems.map(({ report, base }) => {
      const key = `${base.latitude.toFixed(4)},${base.longitude.toFixed(4)}`;
      const group = groups.get(key)!;
      const idx = group.findIndex(g => g.report.id === report.id);
      const displayCoord = getOffsetCoordinate(base, idx, group.length);
      if (__DEV__) console.log("SURF REPORT DISPLAY COORD", report.id, report.coordinate, displayCoord);
      return { report, coordinate: displayCoord };
    });
  }, [activeReports]);

  useEffect(() => {
    if (!focusSpotId) return;
    const idx = spots.findIndex(s => s.id === focusSpotId);
    if (idx < 0) return;
    const safeSpot = normalizeSurfSpotForMap(spots[idx]);
    if (!safeSpot) {
      console.warn('[SurfMapView] SKIP invalid focusSpotId', focusSpotId);
      onFocusHandled?.();
      return;
    }
    setDrawerTab('spots');
    mapRef.current?.animateToRegion(
      { latitude: safeSpot.coordinate.latitude, longitude: safeSpot.coordinate.longitude, latitudeDelta: 0.12, longitudeDelta: 0.28 },
      420,
    );
    cardScrollRef.current?.scrollTo({ x: Math.max(0, idx * (CARD_WIDTH + CARD_GAP)), animated: true });
    requestAnimationFrame(() => { if (isMounted.current) setSelectedSpot(safeSpot); });
    onFocusHandled?.();
  }, [focusSpotId]); // eslint-disable-line react-hooks/exhaustive-deps

  // selectedSpot is a snapshot taken at selection time — if a beach is opened
  // before that cycle's live data (weather/buoy/surf-zone) has finished
  // loading, it would otherwise keep showing whatever was available at the
  // moment of selection forever. Re-sync it from `spots` (the same prop
  // already re-rendering with live data as it arrives) whenever that data
  // updates, so the open hub catches up without a new request or re-tap.
  useEffect(() => {
    setSelectedSpot(prev => {
      if (!prev) return prev;
      const updated = spots.find(s => s.id === prev.id);
      if (!updated) return prev;
      return normalizeSurfSpotForMap(updated) ?? prev;
    });
  }, [spots]);

  const selectedSpotReports = useMemo(
    () => (selectedSpot ? activeReports.filter(r => r.spotId === selectedSpot.id) : []),
    [activeReports, selectedSpot],
  );

  const reportCountBySpot = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of activeReports) {
      if (r.spotId) counts[r.spotId] = (counts[r.spotId] ?? 0) + 1;
    }
    return counts;
  }, [activeReports]);

  function handleRegionChange(region: Region) {
    const nowClustered = region.latitudeDelta > CLUSTER_THRESHOLD;
    if (nowClustered !== clusteredRef.current) {
      clusteredRef.current = nowClustered;
      if (isMounted.current) requestAnimationFrame(() => {
        if (isMounted.current) setIsClustered(nowClustered);
      });
    }
  }

  function selectSpot(spot: SurfSpot, idx: number) {
    const safeSpot = normalizeSurfSpotForMap(spot);
    if (!safeSpot) {
      console.warn('[SurfMapView] SKIP invalid surf spot press', spot?.id);
      return;
    }
    setDrawerTab('spots');
    mapRef.current?.animateToRegion(
      {
        latitude: safeSpot.coordinate.latitude,
        longitude: safeSpot.coordinate.longitude,
        latitudeDelta: 0.12,
        longitudeDelta: 0.28,
      },
      420,
    );
    cardScrollRef.current?.scrollTo({
      x: Math.max(0, idx * (CARD_WIDTH + CARD_GAP)),
      animated: true,
    });
    requestAnimationFrame(() => { if (isMounted.current) setSelectedSpot(safeSpot); });
  }

  // Closes the selected-beach hub: clears the existing selection state (same setter
  // used everywhere else) and springs the sheet back to its collapsed position.
  function closeSelectedBeach() {
    setSelectedSpot(null);
    sheetTranslateY.value = withSpring(sheetMaxTranslateY.value, { damping: 22, stiffness: 210, mass: 0.9 });
  }

  async function handleLocateMe() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const coord = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
    setUserLocation(coord);
    mapRef.current?.animateToRegion({ ...coord, latitudeDelta: 0.15, longitudeDelta: 0.30 }, 600);
  }

  const dominantSwellDir =
    spots.find((s) => s.rating === 'PUMPING')?.swellDirection ?? spots[0]?.swellDirection ?? 'S';
  const arrowChar = COMPASS_ARROW[dominantSwellDir] ?? '↑';

  return (
    <View
      style={styles.container}
      onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
    >
      {/* ── MAP SECTION — fills the full container; size never changes during drag ── */}
      <View style={styles.mapSection}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFillObject}
          initialRegion={INITIAL_REGION}
          customMapStyle={OCEAN_MAP_STYLE}
          rotateEnabled={false}
          showsUserLocation={false}
          showsCompass={false}
          showsScale={false}
          showsPointsOfInterest={false}
          showsBuildings={false}
          removeClippedSubviews
          maxZoomLevel={18}
          onRegionChange={handleRegionChange}
          onMapReady={() => { if (isMounted.current) setMapReady(true); }}
        >
          {/* Swell direction arrow markers — disabled in EMERGENCY_NATIVE_SURF_MAP_ONLY mode
              (custom View/Text children). Preserved below for re-enabling. */}
          {mapReady && !EMERGENCY_NATIVE_SURF_MAP_ONLY && SWELL_POSITIONS.filter(c => isValidCoord(c.latitude, c.longitude)).map((coord, i) => (
            <Marker
              key={`swell-${i}`}
              coordinate={coord}
              title=""
              tracksViewChanges={false}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View style={styles.swellArrow}>
                <Text style={styles.swellArrowText}>{arrowChar}</Text>
              </View>
            </Marker>
          ))}

          {!EMERGENCY_NATIVE_SURF_MAP_ONLY && spots.filter(spot => isValidCoord(spot.coordinate?.latitude, spot.coordinate?.longitude)).map((spot) => {
            const ripColor = RIP_COLORS[spot.ripCurrentRisk as keyof typeof RIP_COLORS] ?? '#1a9e75';
            if (!RIP_COLORS[spot.ripCurrentRisk as keyof typeof RIP_COLORS]) {
              console.warn('SKIPPING INVALID MAP ITEM', 'rip-polyline', spot.id, spot.ripCurrentRisk);
            }
            const beachLat = spot.coordinate.latitude - 0.007;
            return (
              <Polyline
                key={`rip-${spot.id}`}
                coordinates={[
                  { latitude: beachLat, longitude: spot.coordinate.longitude - 0.020 },
                  { latitude: beachLat, longitude: spot.coordinate.longitude + 0.020 },
                ]}
                strokeColor={ripColor}
                strokeWidth={5}
              />
            );
          })}

          {mapReady && spots.filter(spot => isValidCoord(spot.coordinate?.latitude, spot.coordinate?.longitude)).map((spot) => {
            const originalIdx = spots.findIndex(s => s.id === spot.id);
            const safeSpot = normalizeSurfSpotForMap(spot);
            if (!safeSpot) {
              console.warn('[SurfMapView] SKIP spot with invalid data', spot?.id);
              return null;
            }

            if (EMERGENCY_NATIVE_SURF_MAP_ONLY || EMERGENCY_NATIVE_SURF_SPOT_MARKERS_ONLY) {
              // ── EMERGENCY MODE: native-only pin, zero custom children ──────────────
              // No View/Text children inside the Marker — eliminates all
              // RCTLegacyViewManagerInteropComponentView finalizeUpdates crashes.
              // Wave height still shows in the cards/panel below the map.
              const safePinColor = RATING_COLORS[safeSpot.rating as SurfRating] ?? '#5a6a7e';
              const safeTitle = safeSpot.name;
              const safeDesc = safeSpot.waveHeight || '';
              return (
                <Marker
                  key={`spot-${safeSpot.id}`}
                  coordinate={{
                    latitude: safeSpot.coordinate.latitude,
                    longitude: safeSpot.coordinate.longitude,
                  }}
                  title={safeTitle}
                  description={safeDesc}
                  pinColor={safePinColor}
                  tracksViewChanges={false}
                  onPress={() => selectSpot(spot, originalIdx)}
                />
              );
            }

            // ── ORIGINAL custom circular wave-height marker (re-enable by setting flag false) ──
            const isSelected = spot.id === selectedSpot?.id;
            const circleColor = RATING_COLORS[spot.rating as SurfRating] ?? '#5a6a7e';
            if (!RATING_COLORS[spot.rating as SurfRating]) {
              console.warn('SKIPPING INVALID MAP ITEM', 'spot-rating', spot.id, spot.rating);
            }
            const heightLabel = String(spot.waveHeight ?? '—').replace(' ft', '').replace('–', '-');
            const reportCount = reportCountBySpot[spot.id] ?? 0;
            return (
              <Marker
                key={`spot-${String(spot.id)}`}
                coordinate={spot.coordinate}
                title={String(spot.name ?? 'Groundswell')}
                onPress={() => selectSpot(spot, originalIdx)}
                tracksViewChanges={false}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View style={styles.spotMarkerWrap}>
                  <View
                    style={[
                      styles.spotCircle,
                      { backgroundColor: circleColor },
                      isSelected ? styles.spotCircleSelected : null,
                    ]}
                  >
                    <Text style={[styles.spotCircleText, isSelected ? styles.spotCircleTextLg : null]}>
                      {String(heightLabel ?? '—')}
                    </Text>
                    <Text style={styles.spotCircleUnit}>ft</Text>
                  </View>
                  <View style={[styles.clusterBadge, { opacity: (isClustered && reportCount > 0) ? 1 : 0 }]}>
                    <Text style={styles.clusterBadgeText}>{String(reportCount)}</Text>
                  </View>
                </View>
              </Marker>
            );
          })}

          {/* Individual hazard markers — only when zoomed in.
              Guarded behind SHOW_SURF_REPORT_MARKERS_ON_MAP (currently false): report markers
              cluttered the map and felt slow, so reports now surface in the selected beach's
              Community Reports section in the drawer instead. Code preserved to re-enable. */}
          {mapReady && !isClustered && SHOW_SURF_REPORT_MARKERS_ON_MAP && (() => {
            const rawCount = offsetReports.length;
            const validReports = offsetReports.filter(({ report, coordinate }) => {
              if (!report.id) { if (__DEV__) console.warn('SKIPPING INVALID SURF REPORT MARKER', report.id); return false; }
              if (!isValidCoord(coordinate?.latitude, coordinate?.longitude)) { if (__DEV__) console.warn('SKIPPING INVALID SURF REPORT MARKER', report.id); return false; }
              if (!report.emoji || typeof report.emoji !== 'string') { if (__DEV__) console.warn('SKIPPING INVALID SURF REPORT MARKER no emoji', report.id); return false; }
              return true;
            });
            if (__DEV__) console.log('SURF REPORTS RAW COUNT', rawCount, 'SURF REPORTS VALID COUNT', validReports.length);
            return validReports.map(({ report, coordinate }) => {
              const safeEmoji = typeof report.emoji === 'string' && report.emoji.trim().length > 0
                ? report.emoji
                : '📍';
              const safeLabel = String(report.label ?? report.hazardKey ?? 'Hazard report');

              if (EMERGENCY_NATIVE_SURF_MAP_ONLY) {
                // ── EMERGENCY MODE: native-only pin, zero custom children ──────────────
                return (
                  <Marker
                    key={`report-${String(report.id)}`}
                    coordinate={coordinate}
                    title={`${safeEmoji} ${safeLabel}`}
                    description=""
                    pinColor="#e03b2f"
                    tracksViewChanges={false}
                    zIndex={10}
                  />
                );
              }
              // ── Custom emoji bubble (preserved — re-enable via EMERGENCY_NATIVE_SURF_MAP_ONLY=false) ──
              if (USE_SAFE_SURF_REPORT_MARKERS) {
                return (
                  <Marker
                    key={`report-${String(report.id)}`}
                    identifier={`report-${String(report.id)}`}
                    coordinate={coordinate}
                    title=""
                    tracksViewChanges={false}
                    anchor={{ x: 0.5, y: 0.5 }}
                  >
                    <View style={styles.reportBubble}>
                      <Text style={styles.reportEmoji}>{safeEmoji}</Text>
                    </View>
                  </Marker>
                );
              }
              return (
                <Marker
                  key={`report-${String(report.id)}`}
                  coordinate={coordinate}
                  title={safeEmoji}
                  description={safeLabel}
                />
              );
            });
          })()}

          {/* User location — disabled in EMERGENCY_NATIVE_SURF_MAP_ONLY mode.
              tracksViewChanges=true + Animated.View children is a finalizeUpdates crash source on reopen.
              Preserved below for re-enabling when EMERGENCY_NATIVE_SURF_MAP_ONLY = false. */}
          {mapReady && !EMERGENCY_NATIVE_SURF_MAP_ONLY && userLocation && isValidCoord(userLocation.latitude, userLocation.longitude) && (
            <Marker
              coordinate={userLocation}
              title=""
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges
            >
              <View style={styles.userLocWrap}>
                <Animated.View
                  style={[
                    styles.userLocPulse,
                    { transform: [{ scale: pulseScale }], opacity: pulseOpacity },
                  ]}
                />
                <View style={styles.userLocDot} />
              </View>
            </Marker>
          )}
        </MapView>

        {/* Locate-me — anchored above the hub's collapsed height so it stays
            visible/tappable at rest; dragging the hub up covers it, same as most map apps.
            Search button removed: it had no onPress and did nothing (see release-hardening pass). */}
        <View style={[styles.floatingBtns, { bottom: collapsedHeight + 16 }]}>
          <TouchableOpacity
            style={styles.floatBtn}
            onPress={handleLocateMe}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Center map on my location"
          >
            <Text style={styles.floatBtnIcon}>📍</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── DRAGGABLE BEACH HUB — snaps between collapsed/expanded; drag is isolated to the
          handle strip below, so it never competes with the hub's own scrolling/taps. ── */}
      <ReanimatedLib.View style={[styles.sheet, { height: expandedHeight }, sheetAnimatedStyle]}>
        <View style={styles.sheetHeader}>
          <GestureDetector gesture={sheetPanGesture}>
            <View style={styles.sheetHandleZone} hitSlop={{ top: 10, bottom: 10, left: 24, right: 24 }}>
              <View style={styles.sheetHandleBar} />
            </View>
          </GestureDetector>

          {selectedSpot && (
            <TouchableOpacity
              style={styles.sheetCloseBtn}
              onPress={closeSelectedBeach}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.75}
              accessibilityLabel="Close selected beach"
            >
              <Text style={styles.sheetCloseBtnText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          style={styles.drawer}
          contentContainerStyle={[styles.drawerContent, { paddingBottom: insets.bottom + 32 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing ?? false}
              onRefresh={onRefresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
              accessibilityLabel="Refresh beach conditions"
            />
          }
          alwaysBounceVertical
          showsVerticalScrollIndicator={false}
          scrollEnabled={drawerTab === 'spots'}
        >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.pillRow}
          contentContainerStyle={styles.pillRowContent}
        >
          {(['spots', 'hazards', 'swell'] as DrawerTab[]).map((tab) => {
            const LABELS: Record<DrawerTab, string> = {
              spots: 'Beaches',
              hazards: 'Hazard Reports',
              swell: 'Wave Conditions',
            };
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.pill, drawerTab === tab && styles.pillActive]}
                onPress={() => setDrawerTab(tab)}
                activeOpacity={0.8}
              >
                <Text style={[styles.pillText, drawerTab === tab && styles.pillTextActive]}>
                  {LABELS[tab]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {drawerTab === 'spots' && (
          <>
          {selectedSpot && (
            <View style={styles.selectedBeachPanel}>
              <View style={styles.selectedBeachHeaderRow}>
                <Text style={styles.selectedBeachName} numberOfLines={1}>{selectedSpot.name}</Text>
                <Text style={styles.selectedBeachUpdated}>
                  {selectedSpot.lastUpdated === 'Unavailable' ? 'Live data unavailable' : `Updated ${selectedSpot.lastUpdated}`}
                </Text>
              </View>

              <View style={styles.selectedBeachStatsRow}>
                <View style={styles.selectedBeachStat}>
                  <Text style={styles.selectedBeachStatLabel}>Wave Height</Text>
                  <Text style={styles.selectedBeachStatValue}>{selectedSpot.waveHeight}</Text>
                  {!!selectedSpot.liveMeta?.waveHeightCaption && (
                    <Text style={styles.selectedBeachStatCaption} numberOfLines={1}>
                      {selectedSpot.liveMeta.waveHeightCaption}
                    </Text>
                  )}
                </View>
                <View style={styles.selectedBeachStat}>
                  <Text style={styles.selectedBeachStatLabel}>Wind</Text>
                  <Text style={styles.selectedBeachStatValue}>
                    {selectedSpot.windSpeed} {selectedSpot.windDirection}
                  </Text>
                  {!!selectedSpot.liveMeta?.windCaption && (
                    <Text style={styles.selectedBeachStatCaption} numberOfLines={1}>
                      {selectedSpot.liveMeta.windCaption}
                    </Text>
                  )}
                </View>
                <View style={styles.selectedBeachStat}>
                  <Text style={styles.selectedBeachStatLabel}>Water Temp</Text>
                  <Text style={styles.selectedBeachStatValue}>{selectedSpot.waterTemp}</Text>
                  {!!selectedSpot.liveMeta?.waterTempCaption && (
                    <Text style={styles.selectedBeachStatCaption} numberOfLines={1}>
                      {selectedSpot.liveMeta.waterTempCaption}
                    </Text>
                  )}
                </View>
                <View style={styles.selectedBeachStat}>
                  <Text style={styles.selectedBeachStatLabel}>Rip Risk</Text>
                  <Text
                    style={[
                      styles.selectedBeachStatValue,
                      { color: RIP_COLORS[selectedSpot.ripCurrentRisk as keyof typeof RIP_COLORS] ?? colors.text },
                    ]}
                  >
                    {selectedSpot.ripCurrentRisk.toUpperCase()}
                  </Text>
                  {!!selectedSpot.liveMeta?.ripRiskCaption && (
                    <Text style={styles.selectedBeachStatCaption} numberOfLines={1}>
                      {selectedSpot.liveMeta.ripRiskCaption}
                    </Text>
                  )}
                </View>
              </View>

              <TideScheduleCard spotId={selectedSpot.id} />

              <TouchableOpacity
                style={styles.selectedBeachReportBtn}
                onPress={() => onDropReport(selectedSpot.id)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Drop a report for ${selectedSpot.name}`}
              >
                <Text style={styles.selectedBeachReportBtnText}>Drop Report</Text>
              </TouchableOpacity>

              <View style={styles.communitySection}>
                <Text style={styles.communitySectionTitle}>Community Reports</Text>
                <Text style={styles.communitySectionHelper}>
                  User-submitted reports, not official alerts.
                </Text>
                {selectedSpotReports.length === 0 ? (
                  <Text style={styles.communityEmptyText}>No community reports for this beach yet.</Text>
                ) : (
                  selectedSpotReports.map((r) => {
                    const expiryText = formatTimeUntilExpiry(r);
                    const srcLabel = r.source ? SOURCE_LABEL[r.source] : null;
                    const srcColor = r.source ? SOURCE_COLOR[r.source] : colors.textMuted;
                    const isOwn = r.sessionId === sessionId || (!!user?.id && r.userId === user.id);
                    return (
                      <View key={r.id} style={styles.communityReportRow}>
                        <Text style={styles.communityReportEmoji}>{r.emoji}</Text>
                        <View style={styles.communityReportBody}>
                          <View style={styles.communityReportTitleRow}>
                            <Text style={styles.communityReportLabel}>{r.label}</Text>
                            <ReportBlockMenu
                              contentType="safety_report"
                              contentId={r.id}
                              authorUserId={r.userId ?? null}
                              isOwnContent={isOwn}
                            />
                          </View>
                          {r.note ? (
                            <Text style={styles.communityReportNote} numberOfLines={2}>{r.note}</Text>
                          ) : null}
                          <View style={styles.communityReportMetaRow}>
                            {srcLabel && (
                              <Text style={[styles.communityReportSource, { color: srcColor }]}>{srcLabel}</Text>
                            )}
                            {expiryText && (
                              <Text style={styles.communityReportExpiry}>{expiryText}</Text>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              <View style={styles.localChatSection}>
                <BeachLocalChat spotId={selectedSpot.id} spotName={selectedSpot.name} />
              </View>
            </View>
          )}

          <ScrollView
            ref={cardScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cardListContent}
            style={styles.cardListFixed}
          >
            {spots.map((spot, idx) => {
              const isSelected = spot.id === selectedSpot?.id;
              return (
                <TouchableOpacity
                  key={spot.id}
                  style={[styles.spotCard, isSelected && styles.spotCardSelected]}
                  onPress={() => selectSpot(spot, idx)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={spot.name}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={styles.cardName} numberOfLines={1}>{spot.name}</Text>
                  <View style={styles.waveHeightBlock}>
                    <Text style={styles.waveHeightLabel}>🌊 Wave Height</Text>
                    <Text style={styles.waveHeightValue} numberOfLines={1}>
                      {formatWaveHeightDisplay(spot.waveHeight)}
                    </Text>
                  </View>
                  <View style={styles.cardStatRow}>
                    <Text style={styles.cardStat} numberOfLines={1}>💨 {spot.windSpeed}</Text>
                    <Text style={styles.cardStat} numberOfLines={1}>🌡️ {spot.waterTemp}</Text>
                  </View>
                  <View style={styles.cardActionRow}>
                    <TouchableOpacity
                      style={styles.cardReportBtn}
                      onPress={() => onDropReport(spot.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Drop a report for ${spot.name}`}
                    >
                      <Text style={styles.cardReportBtnText}>Report</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          </>
        )}

        {drawerTab === 'hazards' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cardListContent}
            style={styles.cardList}
          >
            {activeReports.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyCardText}>No hazard reports yet.</Text>
                <Text style={styles.emptyCardSub}>Be the first to report conditions.</Text>
              </View>
            ) : (
              activeReports.map((r) => {
                const expiryText = formatTimeUntilExpiry(r);
                const expiringSoon = getTimeUntilExpiry(r).isExpiringSoon;
                const srcLabel = r.source ? SOURCE_LABEL[r.source] : null;
                const srcColor = r.source ? SOURCE_COLOR[r.source] : colors.textMuted;
                const isConfirmed = r.source === 'confirmed';
                const canConfirm = !isConfirmed && !!user && !!onConfirmReport;
                const canDelete = r.sessionId === sessionId || (!!user?.id && r.userId === user.id);
                return (
                  <View key={r.id} style={styles.hazardCard}>
                    <Text style={styles.hazardCardEmoji}>{r.emoji}</Text>
                    <Text style={styles.hazardCardLabel}>{r.label}</Text>
                    {srcLabel && (
                      <Text style={[styles.hazardCardSource, { color: srcColor }]}>{srcLabel}</Text>
                    )}
                    {expiryText && (
                      <Text style={[styles.hazardCardTime, expiringSoon && styles.hazardCardTimeAmber]}>
                        {expiryText}
                      </Text>
                    )}
                    {isConfirmed ? (
                      <View style={styles.confirmedBadge}>
                        <Text style={styles.confirmedBadgeText}>✓ Confirmed</Text>
                      </View>
                    ) : canConfirm ? (
                      <TouchableOpacity
                        style={styles.confirmBtn}
                        onPress={() => onConfirmReport(r.id)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Confirm report: ${r.label}`}
                      >
                        <Text style={styles.confirmBtnText}>Confirm</Text>
                      </TouchableOpacity>
                    ) : null}
                    {canDelete ? (
                      <TouchableOpacity
                        style={styles.hazardDeleteBtn}
                        onPress={() => handleDeleteReport(r)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove report: ${r.label}`}
                      >
                        <Text style={styles.hazardDeleteBtnText}>✕</Text>
                      </TouchableOpacity>
                    ) : (
                      <ReportBlockMenu
                        contentType="safety_report"
                        contentId={r.id}
                        authorUserId={r.userId ?? null}
                        isOwnContent={false}
                      />
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        )}

        {drawerTab === 'swell' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cardListContent}
            style={styles.cardList}
          >
            {spots.map((spot) => (
              <View key={spot.id} style={styles.swellCard}>
                <Text style={styles.swellCardName} numberOfLines={1}>{spot.name}</Text>
                <Text style={styles.swellCardArrow}>
                  {/* No default arrow when direction is unavailable — showing one
                      would imply a real reading (e.g. north-ish) that doesn't exist. */}
                  {COMPASS_ARROW[spot.swellDirection] ?? '—'}
                </Text>
                <Text style={styles.swellCardDir}>{spot.swellDirection}</Text>
                <Text style={styles.swellCardHeight}>{spot.waveHeight}</Text>
                <Text style={styles.swellCardWind}>
                  💨 {spot.windSpeed} {spot.windDirection}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
        </ScrollView>
      </ReanimatedLib.View>
    </View>
  );
}

export default React.memo(SurfMapView);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#071320',
    overflow: 'hidden',
  },

  // Map section — fills the full container; the beach hub floats on top of it as a
  // draggable sheet, so the map's own size never changes during a drag.
  mapSection: {
    flex: 1,
  },
  swellArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swellArrowText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 17,
    fontWeight: '700',
  },

  // Spot marker wrapper (larger than circle to allow badge overflow)
  spotMarkerWrap: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.28)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 5,
    elevation: 7,
  },
  spotCircleSelected: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: '#00c896',
    shadowColor: '#00c896',
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 12,
  },
  spotCircleText: {
    color: '#fff',
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
    lineHeight: 14,
  },
  spotCircleTextLg: {
    fontSize: 13,
  },
  spotCircleUnit: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 10,
  },

  // Cluster badge — positioned top-right of spotMarkerWrap
  clusterBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#e03b2f',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
    elevation: 6,
  },
  clusterBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
    lineHeight: 13,
  },

  // Hype count badge — bottom-right of spot marker, always visible
  hypeBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#1a9e75',
    borderRadius: 8,
    minWidth: 18,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  hypeBadgeText: {
    color: '#fff',
    fontSize: 8,
    fontFamily: 'DMSans_700Bold',
    lineHeight: 11,
  },

  reportBubble: {
    backgroundColor: 'rgba(13,27,42,0.88)',
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
  },
  reportEmoji: {
    fontSize: 20,
  },
  reportSourceLabel: {
    fontSize: 8,
    fontFamily: 'DMSans_500Medium',
    marginTop: 1,
  },
  userLocWrap: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userLocPulse: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(59,130,246,0.35)',
  },
  userLocDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#3b82f6',
    borderWidth: 2.5,
    borderColor: '#fff',
  },
  legend: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: 'rgba(9,21,34,0.90)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 9,
    fontFamily: 'DMSans_500Medium',
  },
  floatingBtns: {
    position: 'absolute',
    right: 12,
    bottom: 16,
    gap: 10,
  },
  floatBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(9,21,34,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 8,
  },
  floatBtnIcon: {
    fontSize: 18,
  },

  // Draggable beach hub sheet — absolutely positioned, fixed height, animated via
  // transform only (see sheetAnimatedStyle) so it never triggers a map/layout resize.
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.backgroundCard,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  // Fixed height so the absolutely-positioned close button is fully contained here —
  // the ScrollView below has an opaque background and starts right after this box,
  // so anything poking past its bottom edge gets painted over (was the clipping bug).
  sheetHeader: {
    height: 48,
    justifyContent: 'center',
  },
  sheetHandleZone: {
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHandleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  // Explicit close action for the selected-beach hub — sits top-right of the header,
  // clear of the centered drag handle, ~44x44 effective touch target via hitSlop.
  sheetCloseBtn: {
    position: 'absolute',
    top: 8,
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.backgroundElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCloseBtnText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  drawer: {
    flex: 1,
    backgroundColor: colors.backgroundCard,
  },
  drawerContent: {
    flexGrow: 1,
    paddingTop: 10,
  },
  pillRow: {
    flexGrow: 0,
    marginBottom: 10,
  },
  pillRowContent: {
    paddingHorizontal: 14,
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.backgroundElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
  },
  pillTextActive: {
    color: '#fff',
  },
  cardList: {
    flex: 1,
  },
  // Fixed (not flex:1) height for the spots-tab card carousel — it now sits above the
  // selected beach panel, and two flex:1 siblings inside a ScrollView won't share space.
  // Tightened to the compact card's actual content height, still with buffer so the
  // full card (through the Report button) clears the tab bar.
  cardListFixed: {
    height: 172,
  },
  cardListContent: {
    paddingHorizontal: 14,
    paddingBottom: 24,
    gap: CARD_GAP,
    alignItems: 'flex-start',
  },

  // Spot cards
  spotCard: {
    width: CARD_WIDTH,
    backgroundColor: '#0b1a2e',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  spotCardSelected: {
    borderColor: '#00c896',
    shadowColor: '#00c896',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 10,
    transform: [{ scale: 1.03 }],
  },
  cardName: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 4,
  },
  waveHeightBlock: {
    marginBottom: 4,
  },
  waveHeightLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 1,
  },
  waveHeightValue: {
    color: '#fff',
    fontSize: 21,
    fontFamily: 'Syne_700Bold',
    lineHeight: 25,
    width: '100%',
  },
  cardStatRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 5,
  },
  cardStat: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  cardActionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  hypeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hypeBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
  },
  hypeBtnEmoji: {
    fontSize: 12,
  },
  hypeBtnCount: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },
  hypeBtnCountActive: {
    color: colors.accentLight,
  },
  cardReportBtn: {
    flex: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingVertical: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardReportBtnText: {
    color: colors.accent,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },

  // Hazard cards
  hazardCard: {
    width: 130,
    backgroundColor: '#0b1a2e',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 5,
  },
  hazardCardEmoji: {
    fontSize: 30,
  },
  hazardCardLabel: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
    textAlign: 'center',
  },
  hazardCardSource: {
    fontSize: 9,
    fontFamily: 'DMSans_500Medium',
  },
  hazardCardTime: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },
  hazardCardTimeAmber: {
    color: '#e6a817',
  },
  confirmBtn: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.accent,
    marginTop: 2,
  },
  confirmBtnText: {
    color: colors.accent,
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  confirmedBadge: {
    backgroundColor: colors.accentMuted,
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.accent,
    marginTop: 2,
  },
  confirmedBadgeText: {
    color: colors.accentLight,
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  hazardDeleteBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#e03b2f',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hazardDeleteBtnText: {
    color: '#fff',
    fontSize: 9,
    fontFamily: 'DMSans_700Bold',
    lineHeight: 12,
  },

  // Empty state
  emptyCard: {
    width: 230,
    padding: 20,
    justifyContent: 'center',
  },
  emptyCardText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 4,
  },
  emptyCardSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },

  // Swell cards
  swellCard: {
    width: CARD_WIDTH,
    backgroundColor: '#0b1a2e',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 3,
  },
  swellCardName: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 4,
  },
  swellCardArrow: {
    color: '#fff',
    fontSize: 28,
    lineHeight: 34,
  },
  swellCardDir: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
    letterSpacing: 1,
  },
  swellCardHeight: {
    color: '#fff',
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginTop: 4,
  },
  swellCardWind: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    marginTop: 2,
  },

  // Selected beach panel — official/live data for the tapped beach pin
  selectedBeachPanel: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 14,
    backgroundColor: '#0b1a2e',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  selectedBeachHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  selectedBeachName: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  selectedBeachUpdated: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },
  selectedBeachStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  selectedBeachStat: {
    minWidth: '45%',
  },
  selectedBeachStatLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 2,
  },
  selectedBeachStatValue: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  // Compact per-metric source/freshness note — e.g. "NWS surf zone · 12m ago"
  // or "Buoy 44025 (offshore) · 40m ago". Absent (no extra line) when the
  // metric is unavailable this cycle.
  selectedBeachStatCaption: {
    color: colors.textMuted,
    fontSize: 8,
    fontFamily: 'DMSans_400Regular',
    marginTop: 1,
  },
  selectedBeachReportBtn: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  selectedBeachReportBtnText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },

  // Community Reports — visually distinct (dashed border, muted background) from the
  // official/live stats above so users don't mistake crowdsourced reports for alerts.
  communitySection: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    borderStyle: 'dashed',
    paddingTop: 12,
    marginBottom: 14,
  },
  communitySectionTitle: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 2,
  },
  communitySectionHelper: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
  },
  communityEmptyText: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  communityReportRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  communityReportEmoji: {
    fontSize: 20,
  },
  communityReportBody: {
    flex: 1,
  },
  communityReportTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  communityReportLabel: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
  },
  communityReportNote: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    marginTop: 2,
  },
  communityReportMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  communityReportSource: {
    fontSize: 10,
    fontFamily: 'DMSans_500Medium',
  },
  communityReportExpiry: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },

  // Local Chat — wrapper for BeachLocalChat, which owns its own internal styles.
  localChatSection: {
    paddingTop: 2,
  },
});
