// Compact, reusable Tide Schedule section for a beach's detail panel — Phase 2
// UI on top of the isolated src/lib/tideService.ts foundation (Phase 1).
// Same component/instance shape is used for all seven current beaches; the
// station lookup and every safety rule (never show stale data as current,
// never fabricate a reading) live in tideService.ts, not here.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { getTideStatus, getCachedTideSchedule, TideStatus, TIDE_LOADING_STATUS } from '../lib/tideService';
import { formatElapsed } from '../lib/liveData';

interface TideScheduleCardProps {
  spotId: string;
}

const DIRECTION_LABEL: Record<'rising' | 'falling' | 'unavailable', string> = {
  rising: '↑ Rising',
  falling: '↓ Falling',
  unavailable: '—',
};

const DIRECTION_COLOR: Record<'rising' | 'falling' | 'unavailable', string> = {
  rising: colors.accentLight,
  falling: colors.textSecondary,
  unavailable: colors.textMuted,
};

export default function TideScheduleCard({ spotId }: TideScheduleCardProps) {
  const [status, setStatus] = useState<TideStatus>(TIDE_LOADING_STATUS);
  const [expanded, setExpanded] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const loadSeqRef = useRef(0);

  const load = useCallback((id: string, signal: AbortSignal, seq: number, showCachedFirst: boolean) => {
    return (async () => {
      if (showCachedFirst) {
        const cached = await getCachedTideSchedule(id);
        if (loadSeqRef.current !== seq || signal.aborted) return;
        if (cached.data) {
          setStatus({ kind: 'ready', stale: cached.stale, data: cached.data });
        }
      }
      const fresh = await getTideStatus(id, signal);
      if (loadSeqRef.current !== seq || signal.aborted) return;
      setStatus(fresh);
    })();
  }, []);

  useEffect(() => {
    setExpanded(false);
    setStatus(TIDE_LOADING_STATUS);
    const controller = new AbortController();
    const seq = ++loadSeqRef.current;
    load(spotId, controller.signal, seq, true);
    return () => controller.abort();
  }, [spotId, load]);

  const handleManualRefresh = useCallback(() => {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    const controller = new AbortController();
    const seq = ++loadSeqRef.current;
    load(spotId, controller.signal, seq, false).finally(() => {
      if (loadSeqRef.current === seq) setManualRefreshing(false);
    });
  }, [spotId, load, manualRefreshing]);

  const data = status.kind === 'ready' ? status.data : null;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>🌊 Tide Schedule</Text>
        <TouchableOpacity
          onPress={handleManualRefresh}
          disabled={manualRefreshing || status.kind === 'loading'}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Refresh tide schedule"
        >
          {manualRefreshing ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : (
            <Text style={styles.refreshIcon}>↻</Text>
          )}
        </TouchableOpacity>
      </View>

      {status.kind === 'loading' && (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      )}

      {(status.kind === 'unavailable' || status.kind === 'error') && (
        <Text style={styles.unavailableText}>Tide data unavailable</Text>
      )}

      {data && (
        <>
          <View style={styles.metaRow}>
            <Text style={styles.stationText} numberOfLines={1}>{data.stationName}</Text>
            <Text style={[styles.updatedText, status.kind === 'ready' && status.stale && styles.staleText]} numberOfLines={1}>
              {status.kind === 'ready' && status.stale ? 'Stale · ' : ''}
              {`Updated ${formatElapsed(data.lastUpdatedMs)}`}
            </Text>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Next High</Text>
              <Text style={styles.statValue} numberOfLines={1}>{data.nextHigh?.timeLabel ?? '—'}</Text>
              {!!data.nextHigh && (
                <Text style={styles.statSub} numberOfLines={1}>{data.nextHigh.heightFt.toFixed(1)} ft</Text>
              )}
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Next Low</Text>
              <Text style={styles.statValue} numberOfLines={1}>{data.nextLow?.timeLabel ?? '—'}</Text>
              {!!data.nextLow && (
                <Text style={styles.statSub} numberOfLines={1}>{data.nextLow.heightFt.toFixed(1)} ft</Text>
              )}
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Now</Text>
              <Text style={[styles.statValue, { color: DIRECTION_COLOR[data.direction] }]} numberOfLines={1}>
                {DIRECTION_LABEL[data.direction]}
              </Text>
            </View>
          </View>

          {data.next24h.length > 0 && (
            <>
              <TouchableOpacity
                style={styles.expandBtn}
                onPress={() => setExpanded(e => !e)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={expanded ? 'Hide 24-hour tide schedule' : 'Show 24-hour tide schedule'}
              >
                <Text style={styles.expandBtnText}>
                  {expanded ? '24-Hour Schedule ▲' : '24-Hour Schedule ▼'}
                </Text>
              </TouchableOpacity>

              {expanded && (
                <View style={styles.scheduleList}>
                  {data.next24h.map((e, i) => (
                    <View key={`${e.atMs}-${i}`} style={styles.scheduleRow}>
                      <Text style={styles.scheduleTime}>{e.timeLabel}</Text>
                      <Text style={[styles.scheduleType, { color: e.type === 'high' ? colors.accentLight : colors.textSecondary }]}>
                        {e.type === 'high' ? 'High' : 'Low'}
                      </Text>
                      <Text style={styles.scheduleHeight}>{e.heightFt.toFixed(1)} ft</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  headerTitle: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  refreshIcon: {
    color: colors.textSecondary,
    fontSize: 15,
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  unavailableText: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  stationText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
  },
  updatedText: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
  },
  staleText: {
    color: colors.ratingFair,
    fontFamily: 'DMSans_500Medium',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 4,
  },
  stat: {
    minWidth: '28%',
    flexGrow: 1,
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 2,
  },
  statValue: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  statSub: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    marginTop: 1,
  },
  expandBtn: {
    marginTop: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    alignItems: 'center',
  },
  expandBtnText: {
    color: colors.accentLight,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },
  scheduleList: {
    marginTop: 6,
    gap: 6,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scheduleTime: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    flex: 1,
  },
  scheduleType: {
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    flex: 1,
    textAlign: 'center',
  },
  scheduleHeight: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    flex: 1,
    textAlign: 'right',
  },
});
