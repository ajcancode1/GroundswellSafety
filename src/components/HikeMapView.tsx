import React, { useRef, useState, useEffect } from 'react';
import { View, StyleSheet, Animated, useWindowDimensions } from 'react-native';
import { HikeTrail } from '../data/hikeTrails';
import { UserReport } from '../data/userReports';
import { isReportExpired } from '../utils/reportExpiry';
import { useAuth } from '../context/AuthContext';
import { getHypeCount, addHype } from '../lib/supabaseService';
import TrailListScreen from '../screens/TrailListScreen';
import TrailMapScreen from '../screens/TrailMapScreen';

interface Props {
  trails: HikeTrail[];
  userReports: UserReport[];
  onDropReport: (trailId: string) => void;
  focusTrailId?: string | null;
  onFocusHandled?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

const isValidCoord = (lat: any, lng: any): boolean => {
  return typeof lat === 'number' && typeof lng === 'number' &&
    !isNaN(lat) && !isNaN(lng) &&
    lat !== 0 && lng !== 0 &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
};

function HikeMapView({ trails, userReports, onDropReport, focusTrailId, onFocusHandled, onRefresh, refreshing }: Props) {
  const { user, sessionId } = useAuth();
  const { width } = useWindowDimensions();
  const [selectedTrail, setSelectedTrail] = useState<HikeTrail | null>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;

  const [hypeCounts, setHypeCounts] = useState<Record<string, number>>({});
  const [hypedTrails, setHypedTrails] = useState<Set<string>>(new Set());

  const abortController = useRef(new AbortController());
  const isMounted = useRef(true);
  useEffect(() => {
    return () => {
      isMounted.current = false;
      abortController.current.abort();
    };
  }, []);

  const activeReports = userReports.filter(r =>
    !isReportExpired(r) && isValidCoord(r.coordinate?.latitude, r.coordinate?.longitude)
  );

  useEffect(() => {
    const { signal } = abortController.current;
    async function loadCounts() {
      const results = await Promise.all(
        trails.map(t => getHypeCount(t.id, 'hike', true).then(count => ({ id: t.id, count }))),
      );
      if (signal.aborted || !isMounted.current) return;
      const map: Record<string, number> = {};
      results.forEach(r => { map[r.id] = r.count; });
      requestAnimationFrame(() => { if (isMounted.current) setHypeCounts(map); });
    }
    loadCounts();
  }, [trails]);

  async function handleHype(trailId: string) {
    if (hypedTrails.has(trailId)) return;
    if (isMounted.current) requestAnimationFrame(() => {
      if (!isMounted.current) return;
      setHypedTrails(prev => new Set(prev).add(trailId));
      setHypeCounts(prev => ({ ...prev, [trailId]: (prev[trailId] ?? 0) + 1 }));
    });
    const newCount = await addHype(trailId, 'hike', user?.id ?? null, sessionId);
    if (isMounted.current) requestAnimationFrame(() => {
      if (isMounted.current && newCount > 0) setHypeCounts(prev => ({ ...prev, [trailId]: newCount }));
    });
  }

  useEffect(() => {
    if (!focusTrailId) return;
    const trail = trails.find(t => t.id === focusTrailId);
    if (trail) pushTrail(trail);
    onFocusHandled?.();
  }, [focusTrailId]); // eslint-disable-line react-hooks/exhaustive-deps

  function pushTrail(trail: HikeTrail) {
    if (!isValidCoord(trail.coordinate?.latitude, trail.coordinate?.longitude)) return;
    setSelectedTrail(trail);
    slideAnim.setValue(width);
    Animated.spring(slideAnim, {
      toValue: 0,
      useNativeDriver: true,
      tension: 70,
      friction: 12,
    }).start();
  }

  function popTrail() {
    Animated.timing(slideAnim, {
      toValue: width,
      duration: 260,
      useNativeDriver: true,
    }).start(() => setSelectedTrail(null));
  }

  return (
    <View style={styles.container}>
      <TrailListScreen
        trails={trails}
        onSelectTrail={pushTrail}
        hypeCounts={hypeCounts}
        hypedTrails={hypedTrails}
        onHype={handleHype}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
      {selectedTrail && (
        <Animated.View
          style={[StyleSheet.absoluteFillObject, { transform: [{ translateX: slideAnim }] }]}
        >
          <TrailMapScreen
            trail={selectedTrail}
            userReports={activeReports}
            onBack={popTrail}
            onDropReport={onDropReport}
            externalHypeCount={hypeCounts[selectedTrail.id]}
            onHype={handleHype}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
});

export default React.memo(HikeMapView);
