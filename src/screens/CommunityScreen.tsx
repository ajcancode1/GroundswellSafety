import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getSafePublicName } from '../lib/publicIdentity';

interface Reporter {
  id: string;
  name: string;
  reports: number;
  avatar: string;
  badge: string;
}

const BADGE = ['🥇', '🥈', '🥉'];

export default function CommunityScreen() {
  const { blockedUserIds } = useAuth();
  const [reporters, setReporters] = useState<Reporter[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const { data: reportRows } = await supabase
        .from('user_reports')
        .select('user_id')
        .not('user_id', 'is', null);

      if (reportRows && reportRows.length > 0) {
        const countMap = new Map<string, number>();
        for (const r of reportRows as { user_id: string }[]) {
          if (blockedUserIds.has(r.user_id)) continue;
          countMap.set(r.user_id, (countMap.get(r.user_id) ?? 0) + 1);
        }
        const sorted = [...countMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
        const userIds = sorted.map(([id]) => id);

        // Only fetch the explicitly-selected username — never the email, which
        // isn't needed here and must not be used as a public display name.
        const { data: profileRows } = await supabase
          .from('profiles')
          .select('id, username')
          .in('id', userIds);

        const profileMap = new Map<string, { username?: string }>();
        for (const p of (profileRows as { id: string; username?: string }[] ?? [])) {
          profileMap.set(p.id, p);
        }

        const realReporters: Reporter[] = sorted.map(([uid, count], idx) => {
          const prof = profileMap.get(uid);
          const displayName = getSafePublicName(prof?.username);
          return {
            id: uid,
            name: displayName,
            reports: count,
            avatar: ['🏄', '🌊', '🥾'][idx] ?? '🏅',
            badge: BADGE[idx] ?? '🏅',
          };
        });

        setReporters(realReporters);
      } else {
        setReporters([]);
      }
    } catch {
      setReporters([]);
    }

    setLoading(false);
  }, [blockedUserIds]);

  useEffect(() => { loadData(); }, [loadData]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Community</Text>
        <Text style={styles.headerSub}>Long Island locals sharing conditions</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.sectionHeader}>
          {/* Lifetime report counts per user, not a weekly window. */}
          <Text style={styles.sectionTitle}>🏆 Top Reporters</Text>
          {loading && <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.8 }] }} />}
        </View>

        {!loading && reporters.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateEmoji}>📍</Text>
            <Text style={styles.emptyStateText}>Be the first to report!</Text>
            <Text style={styles.emptyStateSub}>Drop a hazard report to appear here</Text>
          </View>
        ) : (
          reporters.map((entry, idx) => (
            <View key={entry.id} style={styles.leaderRow}>
              <Text style={styles.leaderBadge}>{entry.badge}</Text>
              <Text style={styles.leaderAvatar}>{entry.avatar}</Text>
              <View style={styles.leaderInfo}>
                <Text style={styles.leaderName}>@{entry.name}</Text>
                <Text style={styles.leaderStats}>{entry.reports} reports</Text>
              </View>
              <Text style={styles.leaderRank}>#{idx + 1}</Text>
            </View>
          ))
        )}

        <View style={styles.divider} />

        <View style={styles.ctaCard}>
          <Text style={styles.ctaEmoji}>📍</Text>
          <Text style={styles.ctaTitle}>Drop Your First Report</Text>
          <Text style={styles.ctaBody}>
            Share current conditions at your local break or trail. Every report helps the community know before they go.
          </Text>
        </View>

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
  headerTitle: {
    color: colors.text,
    fontSize: 24,
    fontFamily: 'Syne_700Bold',
  },
  headerSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginTop: 2,
  },
  scroll: { flex: 1 },
  content: { padding: 16 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    marginTop: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontFamily: 'Syne_600SemiBold',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 4,
  },
  emptyStateEmoji: {
    fontSize: 32,
    marginBottom: 6,
  },
  emptyStateText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  emptyStateSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 20,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  leaderBadge: {
    fontSize: 18,
    marginRight: 8,
  },
  leaderAvatar: {
    fontSize: 22,
    marginRight: 10,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 20,
    width: 36,
    height: 36,
    textAlign: 'center',
    lineHeight: 36,
  },
  leaderInfo: {
    flex: 1,
  },
  leaderName: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 2,
  },
  leaderStats: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  leaderRank: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'Syne_600SemiBold',
  },
  ctaCard: {
    backgroundColor: colors.accentMuted,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  ctaEmoji: {
    fontSize: 36,
    marginBottom: 8,
  },
  ctaTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Syne_700Bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  ctaBody: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    lineHeight: 20,
  },
});
