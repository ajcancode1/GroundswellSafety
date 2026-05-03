// Mapbox token: see src/lib/config.ts — MAPBOX_TOKEN / MAPBOX_DARK_STYLE
// Full Mapbox integration (mapbox://styles/mapbox/dark-v11) requires @rnmapbox/maps + native build.
// The dark trail style below approximates dark-v11 using react-native-maps custom styling.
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
import { HikeTrail, HikeDifficulty, TrailCondition, HIKE_HAZARD_META } from '../data/hikeTrails';
import { UserReport } from '../data/userReports';
import { getExpiryMs } from '../utils/reportExpiry';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { getHypeCount, addHype, deleteReport } from '../lib/supabaseService';

const SHEET_HEIGHT = 420;
const STRIP_HEIGHT = 72;
const COLLAPSED_OFFSET = SHEET_HEIGHT - STRIP_HEIGHT; // 348 — shows handle + trail name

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

export default function TrailMapScreen({ trail, userReports, onBack, onDropReport, externalHypeCount, onHype }: Props) {
  const { user, sessionId } = useAuth();
  const mapRef = useRef<MapView>(null);
  const sheetAnim = useRef(new Animated.Value(SHEET_HEIGHT + 60)).current;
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

  const pulseScale = useRef(new Animated.Value(0.4)).current;
  const pulseOpacity = useRef(new Animated.Value(0.7)).current;
  const hazardPulse = useRef(new Animated.Value(1)).current;

  const trailRegion = useMemo<MapRegion>(() => {
    if (trail.path.length < 2) {
      return { latitude: trail.coordinate.latitude, longitude: trail.coordinate.longitude, latitudeDelta: 0.05, longitudeDelta: 0.08 };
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
  const conditionColor = CONDITION_COLORS[trail.condition];

  const trailReports = useMemo(
    () => [...userReports.filter((r) => r.spotId === trail.id), ...localReports]
      .filter(r => !deletedIds.has(r.id)),
    [userReports, trail.id, localReports, deletedIds],
  );

  const offsetTrailReports = useMemo(() => {
    const groups = new Map<string, typeof trailReports>();
    for (const r of trailReports) {
      const key = `${r.coordinate.latitude.toFixed(4)},${r.coordinate.longitude.toFixed(4)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }
    return trailReports.map(r => {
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
  }, [sheetAnim]);

  const toggleSheet = useCallback(() => {
    if (sheetExpanded) collapseSheet(); else expandSheet();
  }, [sheetExpanded, collapseSheet, expandSheet]);

  // Open sheet in collapsed state on mount
  useEffect(() => {
    Animated.spring(sheetAnim, { toValue: COLLAPSED_OFFSET, useNativeDriver: true, tension: 65, friction: 11 }).start();
  }, []);

  // Hide/show sheet when entering/exiting nav mode
  useEffect(() => {
    if (navMode) {
      Animated.timing(sheetAnim, { toValue: SHEET_HEIGHT + 60, duration: 220, useNativeDriver: true }).start();
    } else {
      setSheetExpanded(false);
      Animated.spring(sheetAnim, { toValue: COLLAPSED_OFFSET, useNativeDriver: true, tension: 65, friction: 11 }).start();
    }
  }, [navMode]);

  // User dot pulse
  useEffect(() => {
    Animated.loop(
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
    ).start();
  }, []);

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

  // Location subscription
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let active = true;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!active || status !== 'granted') return;
      sub = await Location.watchPositionAsync(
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
    return () => { active = false; sub?.remove(); };
  }, [navMode]);

  // Track camera to user heading in nav mode
  useEffect(() => {
    if (!navMode || !userLocation) return;
    mapRef.current?.animateCamera(
      {
        center: { latitude: userLocation.latitude, longitude: userLocation.longitude },
        heading: userLocation.heading,
        zoom: 16,
        altitude: 800,
        pitch: 0,
      },
      { duration: 600 },
    );
    setNavDistanceMi(calcRemainingDistance(userLocation.latitude, userLocation.longitude, trail.path));
  }, [userLocation, navMode]);

  function startNav() {
    setNavDistanceMi(parseFloat(trail.distance) || 0);
    setNavMode(true);
  }

  function endNav() {
    setNavMode(false);
    mapRef.current?.animateToRegion(trailRegion, 600);
  }

  function handleMapPress(e: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) {
    const coord = e.nativeEvent.coordinate;
    if (placingMode === 'placing' && selectedHazard) {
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
    Alert.alert('Remove this report?', `${report.emoji} ${report.label}`, [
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
    <View style={styles.container}>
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
        onPress={handleMapPress}
      >
        {/* Trail polyline */}
        <Polyline
          coordinates={trail.path}
          strokeColor={conditionColor}
          strokeWidth={5}
          lineCap="round"
          lineJoin="round"
          lineDashPattern={[14, 6]}
        />

        {/* Direction arrows */}
        {arrows.map((arrow, idx) => (
          <Marker
            key={`arrow-${idx}`}
            coordinate={arrow.coordinate}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            rotation={arrow.rotation}
            flat
          >
            <View style={styles.arrowMarker}>
              <Text style={[styles.arrowText, { color: conditionColor }]}>▲</Text>
            </View>
          </Marker>
        ))}

        {/* Hazard markers */}
        {offsetTrailReports.map(({ report, coordinate }) => {
          const isNearby = nearbyHazardIds.has(report.id);
          return (
            <Marker
              key={report.id}
              coordinate={coordinate}
              tracksViewChanges={isNearby}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              {isNearby ? (
                <Animated.View style={[styles.hazardMarkerNearby, { transform: [{ scale: hazardPulse }] }]}>
                  <Text style={styles.hazardEmoji}>{report.emoji}</Text>
                </Animated.View>
              ) : (
                <View style={styles.hazardMarker}>
                  <Text style={styles.hazardEmoji}>{report.emoji}</Text>
                </View>
              )}
            </Marker>
          );
        })}

        {/* User location dot */}
        {userLocation && (
          <Marker
            coordinate={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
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
          <View style={styles.navBannerLeft}>
            <Text style={styles.navTrailName} numberOfLines={1}>{trail.name}</Text>
            <View style={styles.navStats}>
              <Text style={styles.navStatText}>📏 {navDistanceMi.toFixed(1)} mi</Text>
              <View style={styles.navStatDivider} />
              <Text style={styles.navStatText}>⏱ ~{formatETA(navDistanceMi)}</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.endNavBtn} onPress={endNav} activeOpacity={0.85}>
            <Text style={styles.endNavText}>End Nav</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Nav mode — bottom bar */}
      {navMode && (
        <View style={styles.navBottomBar}>
          <View style={styles.navBarItem}>
            <Text style={styles.navBarLabel}>CONDITION</Text>
            <Text style={[styles.navBarValue, { color: conditionColor }]}>🌿 {trail.condition}</Text>
          </View>
          <View style={styles.navBarDivider} />
          <View style={styles.navBarItem}>
            <Text style={styles.navBarLabel}>NEXT HAZARD</Text>
            <Text style={styles.navBarValue}>
              {nearestHazard ? `${nearestHazard.report.emoji} ${nearestHazard.report.label}` : '✅ Clear ahead'}
            </Text>
          </View>
          <View style={styles.navBarDivider} />
          <View style={styles.navBarItem}>
            <Text style={styles.navBarLabel}>ELEVATION</Text>
            <Text style={styles.navBarValue}>⛰️ {trail.elevation}</Text>
          </View>
        </View>
      )}

      {/* ── Collapsible bottom sheet ── */}
      <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetAnim }] }]}>

        {/* Tappable strip: drag handle + trail name (always visible when collapsed) */}
        <TouchableOpacity onPress={toggleSheet} activeOpacity={0.75} style={styles.sheetCollapseArea}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeaderRow}>
            <View style={styles.sheetHeaderLeft}>
              <Text style={styles.sheetName} numberOfLines={1}>{trail.name}</Text>
              <Text style={styles.sheetMeta}>{trail.location} · {trail.lastUpdated}</Text>
            </View>
            <View style={styles.sheetHeaderRight}>
              <View style={[styles.diffBadge, { backgroundColor: DIFFICULTY_COLORS[trail.difficulty] }]}>
                <Text style={styles.diffBadgeText}>{trail.difficulty.toUpperCase()}</Text>
              </View>
              <Text style={styles.expandChevron}>{sheetExpanded ? '▼' : '▲'}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Expandable content (hidden by translateY when collapsed) */}
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statIcon}>📏</Text>
            <Text style={styles.statValue}>{trail.distance}</Text>
            <Text style={styles.statLabel}>Distance</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statIcon}>⛰️</Text>
            <Text style={styles.statValue}>{trail.elevation}</Text>
            <Text style={styles.statLabel}>Gain</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statIcon}>⏱️</Text>
            <Text style={styles.statValue}>{trail.estimatedTime}</Text>
            <Text style={styles.statLabel}>Est. Time</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statIcon}>🌡️</Text>
            <Text style={styles.statValue}>{trail.temperature}</Text>
            <Text style={styles.statLabel}>Temp</Text>
          </View>
        </View>

        <View style={styles.badgeRowWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.badgeScroll}>
            <View style={[styles.badge, { borderColor: conditionColor }]}>
              <Text style={[styles.badgeText, { color: conditionColor }]}>🌿 {trail.condition}</Text>
            </View>
            {trail.hazards.map((h) => (
              <View key={h} style={styles.badge}>
                <Text style={styles.badgeText}>
                  {HIKE_HAZARD_META[h].emoji} {HIKE_HAZARD_META[h].label}
                </Text>
              </View>
            ))}
            {trailReports.map((r) => {
              const isOwn = r.sessionId === sessionId || (!!user?.id && r.userId === user.id);
              return (
                <View key={r.id} style={[styles.badge, styles.badgeReport]}>
                  <Text style={styles.badgeText}>{r.emoji} {r.label}</Text>
                  {isOwn && (
                    <TouchableOpacity
                      onPress={() => handleDeleteReport(r)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.badgeDeleteX}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            style={[styles.hypeBox, hyped && styles.hypeBoxActive]}
            onPress={handleHype}
            activeOpacity={0.75}
          >
            <Text style={styles.hypeEmoji}>🔥</Text>
            <Text style={[styles.hypeNum, hyped && styles.hypeNumActive]}>{hypeCount}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.navigateBtn} onPress={startNav} activeOpacity={0.85}>
          <Text style={styles.navigateBtnText}>🧭  Navigate</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.dropReportBtn} onPress={() => onDropReport(trail.id)}>
          <Text style={styles.dropReportBtnText}>Drop a Report</Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(7,19,32,0.96)',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 14,
  },
  navBannerLeft: { flex: 1 },
  navTrailName: {
    color: colors.text,
    fontSize: 16,
    fontFamily: 'Syne_700Bold',
    marginBottom: 4,
  },
  navStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  navStatText: {
    color: colors.accentLight,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  navStatDivider: {
    width: 1,
    height: 14,
    backgroundColor: colors.border,
  },
  endNavBtn: {
    backgroundColor: '#c0392b',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    marginLeft: 12,
  },
  endNavText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },

  navBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: 'rgba(7,19,32,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  navBarItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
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

  // ── Bottom sheet ──
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: SHEET_HEIGHT,
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: 30,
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
    marginBottom: 10,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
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
  expandChevron: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },

  statsRow: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 14,
    paddingVertical: 11,
    marginBottom: 11,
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

  badgeRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  badgeScroll: { flex: 1 },
  badge: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginRight: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badgeReport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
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
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.backgroundElevated,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.border,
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

  navigateBtn: {
    backgroundColor: '#1251a3',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 10,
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
