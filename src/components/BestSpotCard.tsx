import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../theme/colors';
import { SurfSpot } from '../data/surfSpots';
import { HikeTrail } from '../data/hikeTrails';
import { UserReport } from '../data/userReports';
import ConditionChip from './ConditionChip';

interface Props {
  surfSpots: SurfSpot[];
  hikeTrails: HikeTrail[];
  userReports: UserReport[];
  onSurfPress: (spotId: string) => void;
  onHikePress: (trailId: string) => void;
}

// Deterministic day-of-year rotation — NOT a quality/safety ranking. Picks
// the same list index for everyone on the same calendar day, purely from
// array position and date; never from rating, crowd level, hazards,
// condition, or difficulty. This card is "here's a spot to check out," not
// "we evaluated conditions and this is currently best."
function pickFeaturedIndex(length: number): number {
  if (length === 0) return -1;
  const dayIndex = Math.floor(Date.now() / 86400000);
  return dayIndex % length;
}

export default function BestSpotCard({ surfSpots, hikeTrails, onSurfPress, onHikePress }: Props) {
  const { featuredSurf, featuredHike } = useMemo(() => {
    const surfIdx = pickFeaturedIndex(surfSpots.length);
    const hikeIdx = pickFeaturedIndex(hikeTrails.length);
    return {
      featuredSurf: surfIdx >= 0 ? surfSpots[surfIdx] : undefined,
      featuredHike: hikeIdx >= 0 ? hikeTrails[hikeIdx] : undefined,
    };
  }, [surfSpots, hikeTrails]);

  if (!featuredSurf || !featuredHike) return null;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>📍 Featured Spots</Text>
      </View>

      <View style={styles.contentRow}>
        <TouchableOpacity style={styles.side} onPress={() => onSurfPress(featuredSurf.id)} activeOpacity={0.75}>
          <Text style={styles.sideIcon}>🏄</Text>
          <Text style={styles.sideName} numberOfLines={1}>{featuredSurf.name}</Text>
          <Text style={styles.sideDetail}>{featuredSurf.waveHeight}</Text>
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity style={styles.side} onPress={() => onHikePress(featuredHike.id)} activeOpacity={0.75}>
          <Text style={styles.sideIcon}>🥾</Text>
          <Text style={styles.sideName} numberOfLines={1}>{featuredHike.name}</Text>
          <Text style={styles.sideDetail}>{featuredHike.distance}</Text>
          <ConditionChip condition={featuredHike.condition} compact />
        </TouchableOpacity>
      </View>

      <Text style={styles.subtitle}>Quick access to beaches and trails</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 12,
    marginBottom: 8,
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    padding: 12,
  },
  headerRow: {
    marginBottom: 10,
  },
  title: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'Syne_700Bold',
    letterSpacing: 0.3,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: 8,
  },
  side: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 3,
  },
  sideIcon: {
    fontSize: 16,
    marginBottom: 2,
  },
  sideName: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
    flexShrink: 1,
  },
  sideDetail: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  divider: {
    width: 1,
    backgroundColor: colors.border,
    marginHorizontal: 12,
    alignSelf: 'stretch',
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
    marginTop: 2,
  },
});
