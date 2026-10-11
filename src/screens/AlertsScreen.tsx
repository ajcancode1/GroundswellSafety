import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../theme/colors';
import {
  fetchAndCacheAlerts,
  getCachedAlerts,
  formatElapsed,
  LiveAlert,
} from '../lib/liveData';
import { ALERT_REFRESH_MS } from '../lib/config';

const SEVERITY_COLOR: Record<LiveAlert['severity'], string> = {
  extreme: '#e03b2f',
  severe:  '#e07832',
  moderate: '#e6a817',
  minor:   '#1a9e75',
};

const SEVERITY_BG: Record<LiveAlert['severity'], string> = {
  extreme: '#5c1a0d',
  severe:  '#5c3a0d',
  moderate: '#5c3d00',
  minor:   '#0d3d2e',
};

const CATEGORY_EMOJI: Record<LiveAlert['category'], string> = {
  surf: '🏄',
  hike: '🥾',
  weather: '🌤️',
  safety: '🚨',
};

const TICK_ADVISORY: LiveAlert = {
  id: 'tick-seasonal',
  title: 'Tick Advisory — Peak Season Active',
  body: 'Deer tick activity is at elevated levels across all Long Island parks and trails through October. Wear long sleeves, use insect repellent, and check for ticks after every hike.',
  category: 'safety',
  severity: 'moderate',
  time: 'Seasonal',
  source: 'Suffolk County DOH',
  note: 'Seasonal advisory — active May through October',
};

function isTickSeason(): boolean {
  const month = new Date().getMonth(); // 0=Jan … 11=Dec
  return month >= 4 && month <= 9;     // May(4) through October(9)
}

// 'live'/'live-empty' mean a request completed successfully this session — only
// 'live-empty' may say "Conditions look clear," since it's the one state that
// reflects a confirmed, just-fetched zero-alert result rather than a guess.
type AlertStatus = 'checking' | 'live' | 'live-empty' | 'cached' | 'unavailable';

export default function AlertsScreen() {
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [status, setStatus] = useState<AlertStatus>('checking');
  const [loading, setLoading] = useState(true);
  const [lastFetchTs, setLastFetchTs] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortController = useRef(new AbortController());

  useEffect(() => {
    return () => { abortController.current.abort(); };
  }, []);

  const loadAlerts = useCallback(async () => {
    const { signal } = abortController.current;
    setLoading(true);
    const { data: cached, ts } = await getCachedAlerts();
    let haveCache = false;
    if (cached.length > 0 && !signal.aborted) {
      haveCache = true;
      setAlerts(cached);
      setLastFetchTs(ts);
      setStatus('cached');
      if (__DEV__) console.log("ALERTS CACHE USED", cached.length);
    }
    try {
      const fresh = await fetchAndCacheAlerts(signal);
      if (!signal.aborted) {
        setAlerts(fresh);
        setLastFetchTs(Date.now());
        setStatus(fresh.length > 0 ? 'live' : 'live-empty');
        if (__DEV__) console.log("ALERTS LAST SUCCESSFUL LIVE FETCH", new Date().toISOString());
      }
    } catch (err) {
      if (!signal.aborted) {
        if (__DEV__) console.warn("ALERTS LIVE FETCH FAILED - KEEPING CACHE", err);
        setStatus(haveCache ? 'cached' : 'unavailable');
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAlerts();
      intervalRef.current = setInterval(loadAlerts, ALERT_REFRESH_MS);
      return () => {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    }, [loadAlerts]),
  );

  const showTickAdvisory = useMemo(isTickSeason, []);

  const updatedLabel =
    status === 'checking' ? 'Checking…' :
    status === 'cached' ? `Cached · ${lastFetchTs ? formatElapsed(lastFetchTs) : 'unknown age'}` :
    status === 'unavailable' ? 'Unable to verify' :
    lastFetchTs ? `Updated ${formatElapsed(lastFetchTs)}` : 'Checking…';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>Active Alerts</Text>
          <TouchableOpacity
            onPress={loadAlerts}
            style={styles.refreshBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Refresh alerts"
            accessibilityState={{ busy: loading }}
          >
            {loading
              ? <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.8 }] }} />
              : <Text style={styles.refreshIcon}>↻</Text>
            }
          </TouchableOpacity>
        </View>
        <View style={styles.headerSubRow}>
          <Text style={styles.headerSub}>Long Island, NY</Text>
          <Text style={styles.headerSub}>{updatedLabel}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {showTickAdvisory && (
          <View style={styles.seasonalSection}>
            <Text style={styles.seasonalSectionLabel}>Seasonal Advisory (not a live NOAA alert)</Text>
            <View
              style={[
                styles.alertCard,
                {
                  borderLeftColor: SEVERITY_COLOR[TICK_ADVISORY.severity],
                  backgroundColor: SEVERITY_BG[TICK_ADVISORY.severity] + '44',
                },
              ]}
            >
              <View style={styles.alertHeader}>
                <Text style={styles.alertEmoji}>🦌</Text>
                <View style={styles.alertTitleBlock}>
                  <Text style={styles.alertTitle}>{TICK_ADVISORY.title}</Text>
                  <Text style={styles.alertMeta}>{TICK_ADVISORY.source} · {TICK_ADVISORY.time}</Text>
                </View>
              </View>
              <Text style={styles.alertBody} numberOfLines={4}>{TICK_ADVISORY.body}</Text>
              {!!TICK_ADVISORY.note && <Text style={styles.alertNote}>{TICK_ADVISORY.note}</Text>}
            </View>
          </View>
        )}

        <Text style={styles.seasonalSectionLabel}>Live NOAA Alerts</Text>

        {status === 'checking' && alerts.length === 0 && (
          <View style={styles.emptyState}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={styles.emptyTitle}>Checking for alerts…</Text>
          </View>
        )}

        {status === 'live-empty' && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>✅</Text>
            <Text style={styles.emptyTitle}>No Active Alerts</Text>
            <Text style={styles.emptySub}>Conditions look clear — confirmed by NOAA just now.</Text>
          </View>
        )}

        {status === 'unavailable' && alerts.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>⚠️</Text>
            <Text style={styles.emptyTitle}>Unable to Verify Alerts</Text>
            <Text style={styles.emptySub}>Couldn't reach NOAA and no cached data is available. Check your connection and try again.</Text>
          </View>
        )}

        {status === 'cached' && alerts.length > 0 && (
          <Text style={styles.cachedBanner}>
            Showing cached alerts from {lastFetchTs ? formatElapsed(lastFetchTs) : 'an earlier check'} — live check failed
          </Text>
        )}

        {alerts.map((alert) => (
          <View
            key={alert.id}
            style={[
              styles.alertCard,
              {
                borderLeftColor: SEVERITY_COLOR[alert.severity],
                backgroundColor: SEVERITY_BG[alert.severity] + '44',
              },
            ]}
          >
            <View style={styles.alertHeader}>
              <Text style={styles.alertEmoji}>{CATEGORY_EMOJI[alert.category]}</Text>
              <View style={styles.alertTitleBlock}>
                <View style={styles.alertTitleRow}>
                  <Text style={styles.alertTitle}>{alert.title}</Text>
                  <View style={[styles.sourceBadge, { borderColor: SEVERITY_COLOR[alert.severity] + '55' }]}>
                    <Text style={[styles.sourceBadgeText, { color: SEVERITY_COLOR[alert.severity] }]}>
                      🛡️ {alert.source}
                    </Text>
                  </View>
                </View>
                <Text style={styles.alertMeta}>{alert.source} · {alert.time}</Text>
              </View>
              <View style={[styles.severityDot, { backgroundColor: SEVERITY_COLOR[alert.severity] }]} />
            </View>
            {!!alert.body && (
              <Text style={styles.alertBody} numberOfLines={4}>{alert.body}</Text>
            )}
            {!!alert.note && (
              <Text style={styles.alertNote}>{alert.note}</Text>
            )}
          </View>
        ))}

        <Text style={styles.footer}>
          Latest available data from NOAA National Weather Service · Refreshes every 30 min
        </Text>
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: colors.text,
    fontSize: 24,
    fontFamily: 'Syne_700Bold',
  },
  refreshBtn: {
    padding: 6,
  },
  refreshIcon: {
    color: colors.accent,
    fontSize: 20,
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  headerSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
  },
  seasonalSection: {
    marginBottom: 6,
  },
  seasonalSectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  cachedBanner: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontStyle: 'italic',
    marginBottom: 10,
  },
  alertCard: {
    borderRadius: 12,
    borderLeftWidth: 3,
    padding: 14,
    marginBottom: 12,
    backgroundColor: colors.backgroundCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  alertEmoji: {
    fontSize: 20,
    marginRight: 10,
    marginTop: 1,
  },
  alertTitleBlock: {
    flex: 1,
  },
  alertTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  alertTitle: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Syne_600SemiBold',
    flexShrink: 1,
  },
  sourceBadge: {
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  sourceBadgeText: {
    fontSize: 9,
    fontFamily: 'DMSans_500Medium',
  },
  alertMeta: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  severityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  alertBody: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 20,
  },
  alertNote: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontStyle: 'italic',
    marginTop: 8,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 60,
    gap: 10,
  },
  emptyEmoji: {
    fontSize: 48,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Syne_700Bold',
  },
  emptySub: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    paddingHorizontal: 24,
    lineHeight: 20,
  },
  footer: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    marginTop: 8,
  },
});
