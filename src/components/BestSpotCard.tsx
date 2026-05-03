import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../theme/colors';
import { SurfSpot } from '../data/surfSpots';
import { HikeTrail } from '../data/hikeTrails';
import { UserReport } from '../data/userReports';
import { isReportExpired } from '../utils/reportExpiry';
import RatingPill from './RatingPill';
import ConditionChip from './ConditionChip';

interface Props {
  surfSpots: SurfSpot[];
  hikeTrails: HikeTrail[];
  userReports: UserReport[];
  onSurfPress: (spotId: string) => void;
  onHikePress: (trailId: string) => void;
}

function scoreSurf(spot: SurfSpot): number {
  let score = 100;
  if (spot.rating === 'PUMPING') score += 30;
  else if (spot.rating === 'FAIR') score += 20;
  else if (spot.rating === 'CLOSED') score -= 50;
  score -= spot.hazards.length * 15;
  if (spot.crowdLevel === 'packed') score -= 10;
  return score;
}

function scoreHike(trail: HikeTrail, activeReportCount: number): number {
  let score = 100;
  if (trail.condition === 'Dry') score += 20;
  else if (trail.condition === 'Muddy') score -= 10;
  else if (trail.condition === 'Icy') score -= 30;
  score -= activeReportCount * 15;
  if (trail.difficulty === 'Easy') score += 10;
  else if (trail.difficulty === 'Hard') score -= 5;
  return score;
}

const RATING_COLORS: Record<string, string> = {
  PUMPING: '#00c896',
  FAIR: '#f0a500',
  POOR: '#e03b2f',
  CLOSED: '#5a6a7e',
};

export default function BestSpotCard({ surfSpots, hikeTrails, userReports, onSurfPress, onHikePress }: Props) {
  const { bestSurf, bestHike } = useMemo(() => {
    const activeReports = userReports.filter(r => !isReportExpired(r));

    const hikeReportCounts: Record<string, number> = {};
    for (const r of activeReports) {
      if (r.type === 'hike') {
        hikeReportCounts[r.spotId] = (hikeReportCounts[r.spotId] ?? 0) + 1;
      }
    }

    const rankedSurf = [...surfSpots].sort((a, b) => scoreSurf(b) - scoreSurf(a));
    const rankedHike = [...hikeTrails].sort(
      (a, b) => scoreHike(b, hikeReportCounts[b.id] ?? 0) - scoreHike(a, hikeReportCounts[a.id] ?? 0),
    );

    return { bestSurf: rankedSurf[0], bestHike: rankedHike[0] };
  }, [surfSpots, hikeTrails, userReports]);

  if (!bestSurf || !bestHike) return null;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>🏆 Best Today</Text>
      </View>

      <View style={styles.contentRow}>
        <TouchableOpacity style={styles.side} onPress={() => onSurfPress(bestSurf.id)} activeOpacity={0.75}>
          <Text style={styles.sideIcon}>🏄</Text>
          <Text style={styles.sideName} numberOfLines={1}>{bestSurf.name}</Text>
          <Text style={styles.sideDetail}>{bestSurf.waveHeight}</Text>
          <View style={[styles.ratingPill, { backgroundColor: RATING_COLORS[bestSurf.rating] + '22', borderColor: RATING_COLORS[bestSurf.rating] + '55' }]}>
            <Text style={[styles.ratingText, { color: RATING_COLORS[bestSurf.rating] }]}>{bestSurf.rating}</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity style={styles.side} onPress={() => onHikePress(bestHike.id)} activeOpacity={0.75}>
          <Text style={styles.sideIcon}>🥾</Text>
          <Text style={styles.sideName} numberOfLines={1}>{bestHike.name}</Text>
          <Text style={styles.sideDetail}>{bestHike.distance}</Text>
          <ConditionChip condition={bestHike.condition} compact />
        </TouchableOpacity>
      </View>

      <Text style={styles.subtitle}>Updated based on current conditions and hazard reports</Text>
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
  ratingPill: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    marginTop: 2,
  },
  ratingText: {
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.4,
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
