// Mapbox token: see src/lib/config.ts — MAPBOX_TOKEN / MAPBOX_DARK_STYLE
// Full Mapbox integration (mapbox://styles/mapbox/dark-v11) requires @rnmapbox/maps + native build.
// The dark trail style below approximates dark-v11 using react-native-maps custom styling.

// EMERGENCY FLAG — when true, all Markers use native-only rendering (no custom View/Animated.View children).
// Prevents RCTLegacyViewManagerInteropComponentView finalizeUpdates crash under New Architecture.
// Disable after confirming newArchEnabled:false build is stable.
const EMERGENCY_NATIVE_TRAIL_MAP_ONLY = true;
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
  Modal,
  Pressable,
  Alert,
} from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import type { Region as MapRegion } from 'react-native-maps';
import * as Location from 'expo-location';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HikeTrail, HikeDifficulty, TrailCondition, HIKE_HAZARD_META } from '../data/hikeTrails';
import { UserReport } from '../data/userReports';
import { getExpiryMs, formatTimeUntilExpiry } from '../utils/reportExpiry';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { getHypeCount, addHype, deleteReport, normalizeReportForMap } from '../lib/supabaseService';
import ReportBlockMenu from '../components/ReportBlockMenu';
import BeachLocalChat from '../components/BeachLocalChat';

// Tall enough to contain the full collapsed header — handle, the explicit
// back/collapse controls row, and the name/meta row — with nothing clipped.
const STRIP_HEIGHT = 112;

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

const CONDITION_EMOJI: Record<TrailCondition, string> = {
  Dry: '🌿',
  Muddy: '💧',
  Icy: '🧊',
  Unavailable: '❔',
};

const TRAIL_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0d1b2a' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7a94b0' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#091522' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#1e3050' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#9db4c8' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#0c2218' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#2a6040' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#112038' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#192e4a' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#3d5570' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#192e4a' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#6a8aaa' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a2040' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#2a5080' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#0f2015' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#0f1e35' }] },
];

const CONDITION_COLORS: Record<TrailCondition, string> = {
  Dry: '#1a9e75',
  Muddy: '#e6a817',
  Icy: '#e03b2f',
  Unavailable: colors.textMuted,
};

const DIFFICULTY_COLORS: Record<HikeDifficulty, string> = {
  Easy: '#1a9e75',
  Moderate: '#e6a817',
  Hard: '#d64d3a',
};

const HAZARD_OPTIONS = [
  { emoji: '🦌', label: 'Tick Zone',  hazardKey: 'deer_ticks' },
  { emoji: '🐍', label: 'Snake',      hazardKey: 'snake' },
  { emoji: '🧊', label: 'Ice',        hazardKey: 'icy_path' },
  { emoji: '🌧️', label: 'Mud',       hazardKey: 'wet_trail' },
  { emoji: '⚡', label: 'Lightning',  hazardKey: 'lightning' },
  { emoji: '🔥', label: 'Fire Risk',  hazardKey: 'fire_risk' },
  { emoji: '🌬️', label: 'High Wind', hazardKey: 'high_wind' },
  { emoji: '⚠️', label: 'Hazard',    hazardKey: 'general' },
];

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcRemainingDistance(
  userLat: number,
  userLon: number,
  path: { latitude: number; longitude: number }[],
): number {
  if (path.length < 2) return 0;
  let nearestIdx = 0;
  let nearestDist = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = haversine(userLat, userLon, path[i].latitude, path[i].longitude);
    if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
  }
  let remaining = 0;
  for (let i = nearestIdx; i < path.length - 1; i++) {
    remaining += haversine(
      path[i].latitude, path[i].longitude,
      path[i + 1].latitude, path[i + 1].longitude,
    );
  }
  return remaining;
}

function formatETA(miles: number): string {
  const totalMin = Math.round((miles / 2) * 60);
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

const isValidCoord = (lat: any, lng: any): boolean => {
  return typeof lat === 'number' && typeof lng === 'number' &&
    !isNaN(lat) && !isNaN(lng) &&
    lat !== 0 && lng !== 0 &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
};

function getBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function getArrowsAlongPath(
  path: { latitude: number; longitude: number }[],
  intervalMiles = 0.4,
): { coordinate: { latitude: number; longitude: number }; rotation: number }[] {
  const arrows: { coordinate: { latitude: number; longitude: number }; rotation: number }[] = [];
  if (path.length < 2) return arrows;
  let accumulated = 0;
  let nextAt = intervalMiles;
  for (let i = 0; i < path.length - 1; i++) {
    const segDist = haversine(
      path[i].latitude, path[i].longitude,
      path[i + 1].latitude, path[i + 1].longitude,
    );
    const bearing = getBearing(
      path[i].latitude, path[i].longitude,
      path[i + 1].latitude, path[i + 1].longitude,
    );
    while (accumulated + segDist >= nextAt) {
      const t = (nextAt - accumulated) / segDist;
      arrows.push({
        coordinate: {
          latitude: path[i].latitude + t * (path[i + 1].latitude - path[i].latitude),
          longitude: path[i].longitude + t * (path[i + 1].longitude - path[i].longitude),
        },
        rotation: bearing,
      });
      nextAt += intervalMiles;
    }
    accumulated += segDist;
  }
  return arrows;
}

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

type PlacingMode = 'idle' | 'picking' | 'placing';

interface UserLoc {
  latitude: number;
  longitude: number;
  heading: number;
}

interface Props {
  trail: HikeTrail;
  userReports: UserReport[];
  onBack: () => void;
  onDropReport: (trailId: string) => void;
  externalHypeCount?: number;
  onHype?: (trailId: string) => void;
}

function TrailMapScreen({ trail, userReports, onBack, onDropReport, externalHypeCount, onHype }: Props) {
  const { user, sessionId } = useAuth();
  const insets = useSafeAreaInsets();
  // Measured from this screen's own rendered container via onLayout below — NOT the
  // device window. TrailMapScreen renders inside ExploreScreen's mapContainer, which is
  // already smaller than the full window (top bar, best-spot card, alert banner, and the
  // bottom tab bar outside this screen all take space that never belongs to this view).
  // Sizing off window height let the expanded hub overflow its real parent and get
  // clipped behind the header/tab bar, with a ScrollView whose bounding box was wrong.
  const [containerHeight, setContainerHeight] = useState(0);
  const hasPositionedSheetRef = useRef(false);
  const SHEET_HEIGHT = containerHeight > 0 ? Math.round(containerHeight * 0.8) : 0;
  const COLLAPSED_OFFSET = Math.max(0, SHEET_HEIGHT - STRIP_HEIGHT);
  const mapRef = useRef<MapView>(null);
  const sheetAnim = useRef(new Animated.Value(60)).current;
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const [placingMode, setPlacingMode] = useState<PlacingMode>('idle');
  const [selectedHazard, setSelectedHazard] = useState<{ emoji: string; label: string; hazardKey: string } | null>(null);
  const [localReports, setLocalReports] = useState<UserReport[]>([]);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());

  const [localHypeCount, setLocalHypeCount] = useState(trail.hypeCount);
  const [hyped, setHyped] = useState(false);
  const hypeCount = externalHypeCount ?? localHypeCount;

  const [userLocation, setUserLocation] = useState<UserLoc | null>(null);
  const [navMode, setNavMode] = useState(false);
  const [navDistanceMi, setNavDistanceMi] = useState(0);
  const navInitialZoomDone = useRef(false);

  const pulseScale = useRef(new Animated.Value(0.4)).current;
  const pulseOpacity = useRef(new Animated.Value(0.7)).current;
  const hazardPulse = useRef(new Animated.Value(1)).current;
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const [screenFocused, setScreenFocused] = useState(true);

  const trailRegion = useMemo<MapRegion>(() => {
    const fallbackLat = isValidCoord(trail.coordinate?.latitude, trail.coordinate?.longitude) ? trail.coordinate.latitude : 40.73;
    const fallbackLon = isValidCoord(trail.coordinate?.latitude, trail.coordinate?.longitude) ? trail.coordinate.longitude : -73.05;
    if (trail.path.length < 2) {
      return { latitude: fallbackLat, longitude: fallbackLon, latitudeDelta: 0.05, longitudeDelta: 0.08 };
    }
    const lats = trail.path.map(p => p.latitude);
    const lons = trail.path.map(p => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const latSpan = maxLat - minLat;
    const lonSpan = maxLon - minLon;
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max(latSpan * 1.4, 0.005),
      longitudeDelta: Math.max(lonSpan * 1.4, 0.005),
    };
  }, [trail.id]);

  const arrows = useMemo(() => getArrowsAlongPath(trail.path, 0.4), [trail.id]);
  const validPath = useMemo(
    () => trail.path.filter(p => isValidCoord(p.latitude, p.longitude)),
    [trail.path],
  );
  const conditionColor = CONDITION_COLORS[trail.condition as TrailCondition] ?? '#1a9e75';
  if (!CONDITION_COLORS[trail.condition as TrailCondition]) {
    console.warn('SKIPPING INVALID MAP ITEM', 'trail-condition', trail.id, trail.condition);
  }

  const trailReports = useMemo(
    () => [...userReports.filter((r) => r.spotId === trail.id), ...localReports]
      .filter(r => !deletedIds.has(r.id))
      .map(r => normalizeReportForMap(r))
      .filter((r): r is UserReport => r !== null),
    [userReports, trail.id, localReports, deletedIds],
  );

  const offsetTrailReports = useMemo(() => {
    const validReports = trailReports.filter(r =>
      isValidCoord(r.coordinate?.latitude, r.coordinate?.longitude)
    );
    const groups = new Map<string, typeof trailReports>();
    for (const r of validReports) {
      const key = `${r.coordinate.latitude.toFixed(4)},${r.coordinate.longitude.toFixed(4)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }
    return validReports.map(r => {
      const key = `${r.coordinate.latitude.toFixed(4)},${r.coordinate.longitude.toFixed(4)}`;
      const group = groups.get(key)!;
      return { report: r, coordinate: getOffsetCoordinate(r.coordinate, group.indexOf(r), group.length) };
    });
  }, [trailReports]);

  const nearbyHazardIds = useMemo(() => {
    if (!navMode || !userLocation) return new Set<string>();
    return new Set(
      trailReports
        .filter((r) =>
          haversine(userLocation.latitude, userLocation.longitude, r.coordinate.latitude, r.coordinate.longitude) <= 0.3,
        )
        .map((r) => r.id),
    );
  }, [navMode, userLocation, trailReports]);

  const nearestHazard = useMemo(() => {
    if (!userLocation || trailReports.length === 0) return null;
    let best: UserReport | null = null;
    let bestDist = Infinity;
    for (const r of trailReports) {
      const d = haversine(userLocation.latitude, userLocation.longitude, r.coordinate.latitude, r.coordinate.longitude);
      if (d < bestDist) { bestDist = d; best = r; }
    }
    return best && bestDist < 2 ? { report: best, miles: bestDist } : null;
  }, [userLocation, trailReports]);

  const totalDistMi = useMemo(() => Math.max(parseFloat(trail.distance) || 1, 0.01), [trail.distance]);

  const navProgressPct = useMemo(() => {
    if (!navMode || totalDistMi <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((1 - navDistanceMi / totalDistMi) * 100)));
  }, [navMode, navDistanceMi, totalDistMi]);

  const isOnTrail = useMemo(() => {
    if (!navMode || !userLocation) return true;
    const FIFTY_M_MILES = 0.03107;
    return trail.path.some(
      pt => haversine(userLocation.latitude, userLocation.longitude, pt.latitude, pt.longitude) <= FIFTY_M_MILES,
    );
  }, [navMode, userLocation, trail.path]);

  const elevNumFt = useMemo(() => parseInt(trail.elevation) || 0, [trail.elevation]);
  const elevRemainingFt = useMemo(() => {
    if (!navMode) return elevNumFt;
    return Math.round(elevNumFt * Math.max(0, navDistanceMi / totalDistMi));
  }, [navMode, navDistanceMi, totalDistMi, elevNumFt]);

  useEffect(() => {
    if (externalHypeCount == null) {
      getHypeCount(trail.id, 'hike').then(count => {
        if (count > 0) setLocalHypeCount(count);
      });
    }
  }, [trail.id, externalHypeCount]);

  async function handleHype() {
    if (hyped) return;
    setHyped(true);
    if (onHype) {
      onHype(trail.id);
    } else {
      setLocalHypeCount(prev => prev + 1);
      const newCount = await addHype(trail.id, 'hike', user?.id ?? null, sessionId);
      if (newCount > 0) setLocalHypeCount(newCount);
    }
  }

  // Sheet animation helpers
  const expandSheet = useCallback(() => {
    setSheetExpanded(true);
    Animated.spring(sheetAnim, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }).start();
  }, [sheetAnim]);

  const collapseSheet = useCallback(() => {
    setSheetExpanded(false);
    Animated.spring(sheetAnim, { toValue: COLLAPSED_OFFSET, useNativeDriver: true, tension: 65, friction: 11 }).start();
  }, [sheetAnim, COLLAPSED_OFFSET]);

  const toggleSheet = useCallback(() => {
    if (sheetExpanded) collapseSheet(); else expandSheet();
  }, [sheetExpanded, collapseSheet, expandSheet]);

  // Position the sheet once its real container height is known (see containerHeight/
  // onLayout above). Snaps instantly on the first measurement — no spring animation —
  // so there's no visible jump from the 0-height guess before layout runs. If the
  // container is measured again later with a different height (e.g. rotation), re-snap
  // with a spring while preserving whichever expand/collapse state is currently active.
  useEffect(() => {
    if (containerHeight <= 0 || navMode) return;
    if (!hasPositionedSheetRef.current) {
      hasPositionedSheetRef.current = true;
      sheetAnim.setValue(COLLAPSED_OFFSET);
      return;
    }
    Animated.spring(sheetAnim, {
      toValue: sheetExpanded ? 0 : COLLAPSED_OFFSET,
      useNativeDriver: true,
      tension: 65,
      friction: 11,
    }).start();
  }, [containerHeight]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hide/show sheet when entering/exiting nav mode
  useEffect(() => {
    if (navMode) {
      Animated.timing(sheetAnim, { toValue: SHEET_HEIGHT + 60, duration: 220, useNativeDriver: true }).start();
    } else {
      setSheetExpanded(false);
      Animated.spring(sheetAnim, { toValue: COLLAPSED_OFFSET, useNativeDriver: true, tension: 65, friction: 11 }).start();
    }
  }, [navMode]);

  // User dot pulse — stop when screen loses focus
  useEffect(() => {
    if (!screenFocused) {
      pulseScale.stopAnimation();
      pulseOpacity.stopAnimation();
      return;
    }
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
    return () => { anim.stop(); };
  }, [screenFocused, pulseScale, pulseOpacity]);

  // Hazard pulse in nav mode
  useEffect(() => {
    if (navMode) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(hazardPulse, { toValue: 1.35, duration: 500, useNativeDriver: true }),
          Animated.timing(hazardPulse, { toValue: 1, duration: 500, useNativeDriver: true }),
        ]),
      ).start();
    } else {
      hazardPulse.stopAnimation();
      hazardPulse.setValue(1);
    }
  }, [navMode]);

  // Screen focus tracking — pause location when not focused
  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      return () => {
        setScreenFocused(false);
        if (locationSubscription.current) {
          locationSubscription.current.remove();
          locationSubscription.current = null;
        }
      };
    }, []),
  );

  // Location subscription — respects focus state and nav mode
  useEffect(() => {
    if (!screenFocused) return;
    let active = true;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!active || status !== 'granted') return;
      if (locationSubscription.current) {
        locationSubscription.current.remove();
        locationSubscription.current = null;
      }
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: navMode ? Location.Accuracy.BestForNavigation : Location.Accuracy.Balanced,
          timeInterval: navMode ? 1000 : 3000,
          distanceInterval: navMode ? 3 : 10,
        },
        (loc) => {
          if (!active) return;
          setUserLocation({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            heading: loc.coords.heading ?? 0,
          });
        },
      );
    })();
    return () => {
      active = false;
      if (locationSubscription.current) {
        locationSubscription.current.remove();
        locationSubscription.current = null;
      }
    };
  }, [navMode, screenFocused]);

  // Track camera to user heading in nav mode; do overview zoom on first location update
  useEffect(() => {
    if (!navMode || !userLocation) return;
    setNavDistanceMi(calcRemainingDistance(userLocation.latitude, userLocation.longitude, trail.path));

    if (!navInitialZoomDone.current) {
      navInitialZoomDone.current = true;
      // Zoom to show user + next 0.5 miles of trail ahead
      const AHEAD_MILES = 0.5;
      let nearestIdx = 0;
      let nearestDist = Infinity;
      for (let i = 0; i < trail.path.length; i++) {
        const d = haversine(userLocation.latitude, userLocation.longitude, trail.path[i].latitude, trail.path[i].longitude);
        if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
      }
      const pts: { latitude: number; longitude: number }[] = [{ latitude: userLocation.latitude, longitude: userLocation.longitude }];
      let acc = 0;
      for (let i = nearestIdx; i < trail.path.length - 1; i++) {
        pts.push(trail.path[i]);
        const seg = haversine(trail.path[i].latitude, trail.path[i].longitude, trail.path[i + 1].latitude, trail.path[i + 1].longitude);
        acc += seg;
        if (acc >= AHEAD_MILES) { pts.push(trail.path[i + 1]); break; }
      }
      if (pts.length < 3) pts.push(...trail.path.slice(nearestIdx, Math.min(nearestIdx + 8, trail.path.length)));
      const lats = pts.map(p => p.latitude);
      const lons = pts.map(p => p.longitude);
      const minLat = Math.min(...lats); const maxLat = Math.max(...lats);
      const minLon = Math.min(...lons); const maxLon = Math.max(...lons);
      mapRef.current?.animateToRegion({
        latitude: (minLat + maxLat) / 2,
        longitude: (minLon + maxLon) / 2,
        latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.004),
        longitudeDelta: Math.max((maxLon - minLon) * 1.5, 0.004),
      }, 900);
    } else {
      mapRef.current?.animateCamera(
        { center: { latitude: userLocation.latitude, longitude: userLocation.longitude }, heading: userLocation.heading, zoom: 16, altitude: 800, pitch: 0 },
        { duration: 600 },
      );
    }
  }, [userLocation, navMode]);

  function startNav() {
    setNavDistanceMi(parseFloat(trail.distance) || 0);
    navInitialZoomDone.current = false;
    setNavMode(true);
  }

  function endNav() {
    setNavMode(false);
    mapRef.current?.animateToRegion(trailRegion, 600);
  }

  function handleMapPress(e: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) {
    const coord = e.nativeEvent.coordinate;
    if (placingMode === 'placing' && selectedHazard && isValidCoord(coord?.latitude, coord?.longitude)) {
      const now = Date.now();
      setLocalReports((prev) => [
        ...prev,
        {
          id: `local-${now}`,
          spotId: trail.id,
          type: 'hike' as const,
          emoji: selectedHazard.emoji,
          label: selectedHazard.label,
          hazardKey: selectedHazard.hazardKey,
          coordinate: coord,
          timestamp: 'just now',
          createdAt: now,
          expiresAt: now + getExpiryMs(selectedHazard.hazardKey),
          source: 'community' as const,
        },
      ]);
      setPlacingMode('idle');
      setSelectedHazard(null);
    }
  }

  function pickHazard(option: { emoji: string; label: string; hazardKey: string }) {
    setSelectedHazard(option);
    setPlacingMode('placing');
  }

  function cancelPlacing() {
    setPlacingMode('idle');
    setSelectedHazard(null);
  }

  function handleDeleteReport(report: UserReport) {
    Alert.alert('Remove this report?', `${report.emoji ?? '📍'} ${report.label}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          if (report.id.startsWith('local-')) {
            setLocalReports(prev => prev.filter(r => r.id !== report.id));
          } else {
            const ok = await deleteReport(report.id, sessionId, user?.id ?? null);
            if (ok) setDeletedIds(prev => new Set([...prev, report.id]));
          }
        },
      },
    ]);
  }

  return (
    <View
      style={styles.container}
      onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
    >
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFillObject}
        initialRegion={trailRegion}
        customMapStyle={TRAIL_MAP_STYLE}
        rotateEnabled={navMode}
        showsUserLocation={false}
        showsCompass={navMode}
        showsScale={false}
        showsPointsOfInterest={false}
        showsBuildings={false}
        removeClippedSubviews
        maxZoomLevel={18}
        onPress={handleMapPress}
      >
        {/* Trail polyline */}
        {validPath.length >= 2 && (
          <Polyline
            coordinates={validPath}
            strokeColor={conditionColor}
            strokeWidth={5}
            lineCap="round"
            lineJoin="round"
            lineDashPattern={[14, 6]}
          />
        )}

        {/* Direction arrows */}
        {!EMERGENCY_NATIVE_TRAIL_MAP_ONLY && arrows
          .filter(a => isValidCoord(a.coordinate.latitude, a.coordinate.longitude) && isFinite(a.rotation))
          .map((arrow, idx) => (
          <Marker
            key={`arrow-${idx}`}
            coordinate={arrow.coordinate}
            title=""
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            rotation={isFinite(arrow.rotation) ? arrow.rotation : 0}
            flat
          >
            <View style={styles.arrowMarker}>
              <Text style={[styles.arrowText, { color: conditionColor }]}>▲</Text>
            </View>
          </Marker>
        ))}

        {/* Hazard markers */}
        {offsetTrailReports
          .filter(({ report, coordinate }) => {
            if (!report.id) { console.warn('SKIPPING INVALID REPORT MARKER', report); return false; }
            if (!isValidCoord(coordinate?.latitude, coordinate?.longitude)) { console.warn('SKIPPING INVALID REPORT MARKER', report); return false; }
            return true;
          })
          .map(({ report, coordinate }) => {
            const isNearby = nearbyHazardIds.has(report.id);
            const safeEmoji = String(report.emoji ?? '📍');
            if (EMERGENCY_NATIVE_TRAIL_MAP_ONLY) {
              return (
                <Marker
                  key={`hazard-${String(report.id)}`}
                  coordinate={coordinate}
                  title={safeEmoji}
                  description=""
                  pinColor="#e03b2f"
                  tracksViewChanges={false}
                />
              );
            }
            return (
              <Marker
                key={`hazard-${String(report.id)}`}
                coordinate={coordinate}
                title=""
                tracksViewChanges={isNearby}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                {isNearby ? (
                  <Animated.View style={[styles.hazardMarkerNearby, { transform: [{ scale: hazardPulse }] }]}>
                    <Text style={styles.hazardEmoji}>{safeEmoji}</Text>
                  </Animated.View>
                ) : (
                  <View style={styles.hazardMarker}>
                    <Text style={styles.hazardEmoji}>{safeEmoji}</Text>
                  </View>
                )}
              </Marker>
            );
          })
        }

        {/* User location dot */}
        {!EMERGENCY_NATIVE_TRAIL_MAP_ONLY && userLocation && isValidCoord(userLocation.latitude, userLocation.longitude) && (
          <Marker
            coordinate={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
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
              <View style={styles.userLocInner} />
            </View>
          </Marker>
        )}
      </MapView>

      {/* Back arrow */}
      {!navMode && (
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.85}>
          <Text style={styles.backBtnText}>‹</Text>
        </TouchableOpacity>
      )}

      {/* Placing mode banner */}
      {placingMode === 'placing' && selectedHazard && (
        <View style={styles.placingBanner}>
          <Text style={styles.placingBannerText}>
            {selectedHazard.emoji}  Tap map to drop hazard
          </Text>
          <TouchableOpacity onPress={cancelPlacing} style={styles.placingCancelBtn}>
            <Text style={styles.placingCancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Nav mode — top banner */}
      {navMode && (
        <View style={styles.navBanner}>
          <View style={styles.navBannerRow}>
            <View style={styles.navBannerLeft}>
              <Text style={styles.navTrailName} numberOfLines={1}>{trail.name}</Text>
              <Text style={styles.navDistanceText}>{navDistanceMi.toFixed(1)} mi remaining</Text>
              <Text style={styles.navEtaText}>~{formatETA(navDistanceMi)}</Text>
            </View>
            <View style={[styles.trailStatusBadge, { backgroundColor: isOnTrail ? '#1a9e75' : '#e03b2f' }]}>
              <Text style={styles.trailStatusText}>{isOnTrail ? 'ON TRAIL' : 'OFF TRAIL'}</Text>
            </View>
          </View>
          <View style={styles.progressBarTrack}>
            <View style={[styles.progressBarFill, { width: `${navProgressPct}%` as any }]} />
          </View>
        </View>
      )}

      {/* Nav mode — bottom container (info bar + end button) */}
      {navMode && (
        <View style={styles.navBottomContainer}>
          <View style={styles.navBottomBar}>
            <View style={styles.navBarItem}>
              <Text style={styles.navBarLabel}>CONDITION</Text>
              <Text style={[styles.navBarValue, { color: conditionColor }]}>
                {trail.condition === 'Dry' ? '🌿' : trail.condition === 'Muddy' ? '💧' : '🧊'} {trail.condition}
              </Text>
            </View>
            <View style={styles.navBarDivider} />
            <View style={styles.navBarItem}>
              <Text style={styles.navBarLabel}>NEXT HAZARD</Text>
              <Text style={styles.navBarValue} numberOfLines={1}>
                {nearestHazard ? `${String(nearestHazard.report.emoji ?? '📍')} ${String(nearestHazard.report.label ?? '')}` : 'Clear ahead ✓'}
              </Text>
            </View>
            <View style={styles.navBarDivider} />
            <View style={styles.navBarItem}>
              <Text style={styles.navBarLabel}>ELEV. GAIN</Text>
              <Text style={styles.navBarValue}>⛰ {elevRemainingFt} ft left</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.endNavBtn} onPress={endNav} activeOpacity={0.85}>
            <Text style={styles.endNavText}>■  End Navigation</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── Collapsible bottom sheet — the trail hub ── */}
      <Animated.View style={[styles.sheet, { height: SHEET_HEIGHT, transform: [{ translateY: sheetAnim }] }]}>

        {/* Header strip: drag handle + explicit controls (always visible when collapsed) */}
        <View style={styles.sheetCollapseArea}>
          <View style={styles.sheetHandle} />

          {/* Obvious, explicit controls — not just a tap-anywhere strip: a clearly
              labeled back button (returns to the trail list) and a clearly labeled
              collapse/expand button, each an independent tap target. */}
          <View style={styles.hubControlsRow}>
            <TouchableOpacity
              onPress={onBack}
              style={styles.hubBackBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Back to trail list"
            >
              <Text style={styles.hubBackBtnText}>‹ Trails</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleSheet}
              style={styles.hubToggleBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={sheetExpanded ? 'Collapse trail hub' : 'Expand trail hub'}
            >
              <Text style={styles.hubToggleBtnText}>
                {sheetExpanded ? '▾ Collapse' : '▴ Expand'}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={toggleSheet} activeOpacity={0.75} style={styles.sheetHeaderRow}>
            <View style={styles.sheetHeaderLeft}>
              <Text style={styles.sheetName} numberOfLines={1}>{trail.name}</Text>
              <Text style={styles.sheetMeta} numberOfLines={1}>
                {trail.location} · {CONDITION_EMOJI[trail.condition as TrailCondition] ?? '❔'} {trail.condition}
              </Text>
            </View>
            <View style={styles.sheetHeaderRight}>
              <View style={[styles.diffBadge, { backgroundColor: DIFFICULTY_COLORS[trail.difficulty as HikeDifficulty] ?? '#5a6a7e' }]}>
                <Text style={styles.diffBadgeText}>{trail.difficulty.toUpperCase()}</Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* Expandable, scrollable hub content (hidden by translateY when collapsed) */}
        <ScrollView
          style={styles.hubScroll}
          contentContainerStyle={[styles.hubScrollContent, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Trail Overview — static trail facts */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Trail Overview</Text>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>📏</Text>
                <Text style={styles.statValue}>{trail.distance}</Text>
                <Text style={styles.statLabel}>Distance</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>🥾</Text>
                <Text style={[styles.statValue, { color: DIFFICULTY_COLORS[trail.difficulty as HikeDifficulty] ?? colors.text }]}>
                  {trail.difficulty}
                </Text>
                <Text style={styles.statLabel}>Difficulty</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>⛰️</Text>
                <Text style={styles.statValue}>{trail.elevation}</Text>
                <Text style={styles.statLabel}>Elev. Gain</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>⏱️</Text>
                <Text style={styles.statValue}>{trail.estimatedTime}</Text>
                <Text style={styles.statLabel}>Est. Time</Text>
              </View>
            </View>
          </View>

          {/* Current Weather — Open-Meteo temperature with real freshness; condition
              is always a weather-code-based estimate, never an observed reading */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Current Weather</Text>
              <Text style={styles.sectionFreshness}>
                {trail.lastUpdated === 'Unavailable' ? 'Weather unavailable' : `Updated ${trail.lastUpdated}`}
              </Text>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>🌡️</Text>
                <Text style={styles.statValue}>{trail.temperature}</Text>
                <Text style={styles.statLabel}>Temperature</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statIcon}>{CONDITION_EMOJI[trail.condition as TrailCondition] ?? '❔'}</Text>
                <Text style={[styles.statValue, { color: conditionColor }]}>{trail.condition}</Text>
                <Text style={styles.statLabel}>
                  {trail.liveMeta?.conditionCaption ? 'Weather Est.' : 'Condition'}
                </Text>
              </View>
            </View>
          </View>

          {/* Safety Conditions — hazards are this trail's static profile info;
              condition is a weather-based estimate; neither is a live alert feed */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Safety Conditions</Text>
            <Text style={styles.sectionSubtitle}>
              Hazards are from this trail's profile; condition is a weather-based estimate. Not a live alert feed.
            </Text>
            <View style={styles.safetyBadgeRow}>
              <View style={[styles.safetyBadge, { borderColor: conditionColor }]}>
                <Text style={[styles.badgeText, { color: conditionColor }]}>
                  {CONDITION_EMOJI[trail.condition as TrailCondition] ?? '❔'}{' '}
                  {trail.condition === 'Unavailable' ? 'Condition unavailable' : `${trail.condition} (estimate)`}
                </Text>
              </View>
              {trail.hazards.map((h) => (
                <View key={h} style={styles.safetyBadge}>
                  <Text style={styles.badgeText}>
                    {HIKE_HAZARD_META[h].emoji} {HIKE_HAZARD_META[h].label}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <TouchableOpacity style={styles.dropReportBtn} onPress={() => onDropReport(trail.id)} activeOpacity={0.85}>
            <Text style={styles.dropReportBtnText}>Drop a Report</Text>
          </TouchableOpacity>

          {/* Community Reports — live, trail-scoped only */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Community Reports</Text>
            <Text style={styles.sectionSubtitle}>User-submitted reports, not official alerts.</Text>
            {trailReports.length === 0 ? (
              <Text style={styles.communityEmptyText}>No community reports for this trail yet.</Text>
            ) : (
              trailReports.map((r) => {
                const isOwn = r.sessionId === sessionId || (!!user?.id && r.userId === user.id);
                const expiryText = formatTimeUntilExpiry(r);
                const srcLabel = r.source ? SOURCE_LABEL[r.source] : null;
                const srcColor = r.source ? SOURCE_COLOR[r.source] : colors.textMuted;
                return (
                  <View key={r.id} style={styles.communityReportRow}>
                    <Text style={styles.communityReportEmoji}>{r.emoji}</Text>
                    <View style={styles.communityReportBody}>
                      <View style={styles.communityReportTitleRow}>
                        <Text style={styles.communityReportLabel}>{r.label}</Text>
                        {isOwn ? (
                          <TouchableOpacity
                            onPress={() => handleDeleteReport(r)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Text style={styles.badgeDeleteX}>✕ Remove</Text>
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

          {/* Trail Local Chat — same Local Chat implementation/storage as the beach hub.
              Namespaced as `trail:<trailId>` (not the raw trail id) so trail messages
              can never collide with a beach's raw spot_id, even if IDs were ever reused. */}
          <View style={styles.sectionCard}>
            <BeachLocalChat
              spotId={`trail:${trail.id}`}
              spotName={trail.name}
              title="Trail Local Chat"
              helperText="Share trail updates. Always follow posted signage and trail rules."
            />
          </View>
        </ScrollView>

        {/* View Featured Route — pinned outside the scroll area so it's always reachable */}
        <Text style={styles.routeDisclaimerText}>
          Featured route only. This area may contain additional trails. Follow posted maps and signs.
        </Text>
        <TouchableOpacity
          style={[styles.navigateBtn, { marginBottom: Math.max(10, insets.bottom) }]}
          onPress={startNav}
          activeOpacity={0.85}
        >
          <Text style={styles.navigateBtnText}>🧭  View Featured Route</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Hazard picker modal */}
      <Modal
        visible={placingMode === 'picking'}
        transparent
        animationType="slide"
        onRequestClose={cancelPlacing}
      >
        <Pressable style={styles.pickerOverlay} onPress={cancelPlacing}>
          <Pressable style={styles.pickerSheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>Report a Hazard</Text>
            <Text style={styles.pickerSubtitle}>Pick a type, then tap the map to place it</Text>
            <View style={styles.pickerGrid}>
              {HAZARD_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.emoji}
                  style={styles.pickerOption}
                  onPress={() => pickHazard(opt)}
                >
                  <Text style={styles.pickerOptionEmoji}>{opt.emoji}</Text>
                  <Text style={styles.pickerOptionLabel}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.pickerCancelBtn} onPress={cancelPlacing}>
              <Text style={styles.pickerCancelText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#071320',
  },

  arrowMarker: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
  },

  hazardMarker: {
    backgroundColor: 'rgba(9,21,34,0.88)',
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  hazardMarkerNearby: {
    backgroundColor: 'rgba(224,59,47,0.20)',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 2,
    borderColor: '#e03b2f',
  },
  hazardEmoji: { fontSize: 20 },

  userLocWrap: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userLocPulse: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(59,130,246,0.28)',
  },
  userLocDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#3b82f6',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 8,
  },
  userLocInner: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
  },

  backBtn: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(9,21,34,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 8,
  },
  backBtnText: {
    color: '#fff',
    fontSize: 26,
    lineHeight: 30,
    marginTop: -2,
  },

  placingBanner: {
    position: 'absolute',
    top: 70,
    left: 16,
    right: 16,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.accent,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 10,
  },
  placingBannerText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
    flex: 1,
  },
  placingCancelBtn: { paddingLeft: 12 },
  placingCancelText: {
    color: colors.accent,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },

  navBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#0a1628',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 16,
  },
  navBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
  },
  navBannerLeft: { flex: 1 },
  navTrailName: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 2,
    letterSpacing: 0.3,
  },
  navDistanceText: {
    color: '#22c896',
    fontSize: 26,
    fontFamily: 'Syne_700Bold',
    lineHeight: 30,
    marginBottom: 2,
  },
  navEtaText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
  },
  trailStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 12,
  },
  trailStatusText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.6,
  },
  progressBarTrack: {
    height: 4,
    backgroundColor: colors.border,
  },
  progressBarFill: {
    height: 4,
    backgroundColor: '#1a9e75',
    borderRadius: 2,
  },

  navBottomContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#0a1628',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navBottomBar: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 6,
  },
  navBarItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  navBarLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.8,
  },
  navBarValue: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
    textAlign: 'center',
  },
  navBarDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  endNavBtn: {
    backgroundColor: '#c0392b',
    marginHorizontal: 16,
    marginBottom: 28,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e74c3c',
    shadowColor: '#c0392b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 8,
  },
  endNavText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.5,
  },

  // ── Bottom sheet ──
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 22,
  },
  sheetCollapseArea: {
    paddingTop: 8,
    paddingBottom: 4,
    marginBottom: 6,
  },
  hubScroll: {
    flex: 1,
  },
  hubScrollContent: {
    paddingTop: 4,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  hubControlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  hubBackBtn: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hubBackBtnText: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  hubToggleBtn: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hubToggleBtnText: {
    color: colors.accentLight,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  sheetHeaderLeft: { flex: 1 },
  sheetHeaderRight: {
    alignItems: 'flex-end',
    gap: 6,
    marginLeft: 10,
  },
  sheetName: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Syne_700Bold',
    marginBottom: 3,
  },
  sheetMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  diffBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  diffBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.5,
  },
  headerHypeText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },

  // ── Trail hub sections ──
  sectionCard: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 2,
  },
  sectionSubtitle: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
  },
  sectionFreshness: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },
  safetyBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  safetyBadge: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: colors.border,
  },

  statsRow: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  statIcon: { fontSize: 16, marginBottom: 1 },
  statValue: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
  },
  statDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginVertical: 6,
  },

  badgeText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
  },
  badgeDeleteX: {
    color: '#e03b2f',
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  hypeBox: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.backgroundElevated,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
  },
  hypeBoxActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
  },
  hypeEmoji: { fontSize: 14 },
  hypeNum: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  hypeNumActive: {
    color: colors.accentLight,
  },

  // Community Reports — visually distinct (dashed border) from the trail-profile
  // stats above so users don't mistake crowdsourced reports for official alerts.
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

  routeDisclaimerText: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 12,
  },
  navigateBtn: {
    backgroundColor: '#1251a3',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2a7adb',
    shadowColor: '#1251a3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
  },
  navigateBtnText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.3,
  },

  dropReportBtn: {
    backgroundColor: colors.accent,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 14,
  },
  dropReportBtnText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
  },

  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  pickerTitle: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginBottom: 4,
  },
  pickerSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 20,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  pickerOption: {
    width: '22%',
    aspectRatio: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  pickerOptionEmoji: { fontSize: 26 },
  pickerOptionLabel: {
    color: colors.textSecondary,
    fontSize: 9,
    fontFamily: 'DMSans_500Medium',
    textAlign: 'center',
  },
  pickerCancelBtn: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pickerCancelText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
  },
});

export default React.memo(TrailMapScreen);
