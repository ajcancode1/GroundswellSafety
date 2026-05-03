import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SurfRating } from '../data/surfSpots';
import { colors } from '../theme/colors';

interface RatingPillProps {
  rating: SurfRating;
}

const RATING_CONFIG: Record<SurfRating, { color: string; label: string }> = {
  PUMPING: { color: colors.ratingPumping, label: '🤙 PUMPING' },
  FAIR: { color: colors.ratingFair, label: '👌 FAIR' },
  POOR: { color: colors.ratingPoor, label: '👎 POOR' },
  CLOSED: { color: colors.ratingClosed, label: '🚫 CLOSED' },
};

export default function RatingPill({ rating }: RatingPillProps) {
  const config = RATING_CONFIG[rating];
  return (
    <View style={[styles.pill, { backgroundColor: config.color + '22', borderColor: config.color }]}>
      <Text style={[styles.label, { color: config.color }]}>{config.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  label: {
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.8,
  },
});
