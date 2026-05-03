import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../../theme/colors';
import { ProfileNavigation } from '../../types/navigation';
import { useAuth } from '../../context/AuthContext';
import { getMyReports, MyReport } from '../../lib/supabaseService';
import { formatElapsed } from '../../lib/liveData';
import { SURF_SPOTS } from '../../data/surfSpots';
import { HIKE_TRAILS } from '../../data/hikeTrails';

interface Props {
  navigation: ProfileNavigation;
}

function spotName(spotId: string, spotType: 'surf' | 'hike'): string {
  if (spotType === 'surf') return SURF_SPOTS.find(s => s.id === spotId)?.name ?? spotId;
  return HIKE_TRAILS.find(t => t.id === spotId)?.name ?? spotId;
}

function expiryLabel(report: MyReport): { text: string; color: string } {
  const now = Date.now();
  if (now > report.expiresAt) return { text: 'Expired', color: colors.ratingPoor };
  const mins = Math.round((report.expiresAt - now) / 60000);
  if (mins < 60) return { text: `Expires in ${mins}m`, color: colors.ratingFair };
  const hrs = Math.round(mins / 60);
  return { text: `Expires in ${hrs}h`, color: colors.accentLight };
}

export default function MyReportsScreen({ navigation }: Props) {
  const { user } = useAuth();
  const [reports, setReports] = useState<MyReport[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const data = await getMyReports(user.id);
    setReports(data);
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Reports</Text>
        <View style={styles.headerSpacer} />
      </View>

      {!user ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🔒</Text>
          <Text style={styles.emptyTitle}>Sign In to Track Reports</Text>
          <Text style={styles.emptyMessage}>
            Create an account to see all the hazard reports you've submitted.
          </Text>
        </View>
      ) : loading ? (
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : reports.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>📍</Text>
          <Text style={styles.emptyTitle}>No Reports Yet</Text>
          <Text style={styles.emptyMessage}>
            Drop hazard reports from the Explore tab — they'll appear here.
          </Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {reports.map(report => {
            const expiry = expiryLabel(report);
            return (
              <View key={report.id} style={styles.row}>
                <Text style={styles.rowEmoji}>{report.emoji}</Text>
                <View style={styles.rowInfo}>
                  <Text style={styles.rowLabel}>{report.label}</Text>
                  <Text style={styles.rowSpot} numberOfLines={1}>
                    {report.spotType === 'surf' ? '🏄' : '🥾'} {spotName(report.spotId, report.spotType)}
                  </Text>
                  <Text style={styles.rowTime}>{formatElapsed(report.createdAt)}</Text>
                </View>
                <Text style={[styles.expiryBadge, { color: expiry.color }]}>{expiry.text}</Text>
              </View>
            );
          })}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { minWidth: 60 },
  backText: {
    color: colors.accentLight,
    fontSize: 16,
    fontFamily: 'DMSans_500Medium',
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 17,
    fontFamily: 'Syne_700Bold',
    textAlign: 'center',
  },
  headerSpacer: { minWidth: 60 },
  scroll: { flex: 1 },
  content: { padding: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowEmoji: {
    fontSize: 24,
    marginRight: 12,
  },
  rowInfo: {
    flex: 1,
    marginRight: 8,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 3,
  },
  rowSpot: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 2,
  },
  rowTime: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  expiryBadge: {
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    textAlign: 'right',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    paddingBottom: 60,
  },
  emptyEmoji: { fontSize: 56, marginBottom: 20 },
  emptyTitle: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginBottom: 10,
    textAlign: 'center',
  },
  emptyMessage: {
    color: colors.textSecondary,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    lineHeight: 22,
  },
});
