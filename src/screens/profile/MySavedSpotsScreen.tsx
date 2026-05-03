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
import { getSavedSpots, unsaveSpot, SavedSpot } from '../../lib/supabaseService';
import { SURF_SPOTS, SurfSpot } from '../../data/surfSpots';
import { HIKE_TRAILS, HikeTrail } from '../../data/hikeTrails';
import RatingPill from '../../components/RatingPill';
import ConditionChip from '../../components/ConditionChip';

interface Props {
  navigation: ProfileNavigation;
}

interface EnrichedSpot {
  saved: SavedSpot;
  name: string;
  location: string;
  surfSpot?: SurfSpot;
  hikeTrail?: HikeTrail;
}

function enrichSaved(saved: SavedSpot): EnrichedSpot | null {
  if (saved.spotType === 'surf') {
    const s = SURF_SPOTS.find(x => x.id === saved.spotId);
    if (!s) return null;
    return { saved, name: s.name, location: s.location, surfSpot: s };
  }
  const t = HIKE_TRAILS.find(x => x.id === saved.spotId);
  if (!t) return null;
  return { saved, name: t.name, location: t.location, hikeTrail: t };
}

export default function MySavedSpotsScreen({ navigation }: Props) {
  const { user } = useAuth();
  const [spots, setSpots] = useState<EnrichedSpot[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const raw = await getSavedSpots(user.id);
    const enriched = raw.map(enrichSaved).filter((x): x is EnrichedSpot => x !== null);
    setSpots(enriched);
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  async function handleUnsave(item: EnrichedSpot) {
    if (!user) return;
    setSpots(prev => prev.filter(x => x.saved.id !== item.saved.id));
    await unsaveSpot(user.id, item.saved.spotId, item.saved.spotType);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Saved Spots</Text>
        <View style={styles.headerSpacer} />
      </View>

      {!user ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🔒</Text>
          <Text style={styles.emptyTitle}>Sign In to Save Spots</Text>
          <Text style={styles.emptyMessage}>
            Create an account to bookmark your favourite surf spots and trails.
          </Text>
        </View>
      ) : loading ? (
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : spots.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🔖</Text>
          <Text style={styles.emptyTitle}>No Saved Spots Yet</Text>
          <Text style={styles.emptyMessage}>
            Tap the bookmark icon on any surf spot or trail card to save it here.
          </Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {spots.map(item => (
            <View key={item.saved.id} style={styles.row}>
              <Text style={styles.rowTypeEmoji}>
                {item.saved.spotType === 'surf' ? '🏄' : '🥾'}
              </Text>
              <View style={styles.rowInfo}>
                <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.rowLocation} numberOfLines={1}>{item.location}</Text>
              </View>
              <View style={styles.rowRight}>
                {item.surfSpot && <RatingPill rating={item.surfSpot.rating} />}
                {item.hikeTrail && <ConditionChip condition={item.hikeTrail.condition} />}
                <TouchableOpacity onPress={() => handleUnsave(item)} style={styles.unsaveBtn} hitSlop={{ top: 8, left: 8, bottom: 8, right: 8 }}>
                  <Text style={styles.unsaveBtnText}>🔖</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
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
  rowTypeEmoji: {
    fontSize: 22,
    marginRight: 12,
  },
  rowInfo: {
    flex: 1,
    marginRight: 10,
  },
  rowName: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 3,
  },
  rowLocation: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  unsaveBtn: {
    padding: 2,
  },
  unsaveBtnText: {
    fontSize: 16,
    opacity: 1,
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
