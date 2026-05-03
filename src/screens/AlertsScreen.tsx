import React, { useEffect, useState, useCallback } from 'react';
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

export default function AlertsScreen() {
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastFetchTs, setLastFetchTs] = useState<number | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    const { data: cached, ts } = await getCachedAlerts();
    if (cached.length > 0) {
      setAlerts(cached);
      setLastFetchTs(ts);
    }
    try {
      const fresh = await fetchAndCacheAlerts();
      setAlerts(fresh);
      setLastFetchTs(Date.now());
    } catch {
      // keep cached
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
    const timer = setInterval(loadAlerts, ALERT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadAlerts]);

  const updatedLabel = lastFetchTs ? `Updated ${formatElapsed(lastFetchTs)}` : 'Checking…';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>Active Alerts</Text>
          <TouchableOpacity onPress={loadAlerts} style={styles.refreshBtn} activeOpacity={0.7}>
            <Text style={styles.refreshIcon}>↻</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.headerSubRow}>
          <Text style={styles.headerSub}>Long Island, NY</Text>
          {loading
            ? <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.7 }] }} />
            : <Text style={styles.headerSub}>{updatedLabel}</Text>
          }
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {alerts.length === 0 && !loading && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>✅</Text>
            <Text style={styles.emptyTitle}>No Active Alerts</Text>
            <Text style={styles.emptySub}>
              No active NOAA alerts for Long Island right now. Conditions look clear.
            </Text>
          </View>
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
          </View>
        ))}

        <Text style={styles.footer}>
          Live data from NOAA National Weather Service · Refreshes every 30 min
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
