import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { HikeDifficulty } from '../data/hikeTrails';
import { colors } from '../theme/colors';

interface DifficultyBadgeProps {
  difficulty: HikeDifficulty;
}

const DIFF_CONFIG: Record<HikeDifficulty, { color: string }> = {
  Easy: { color: colors.difficultyEasy },
  Moderate: { color: colors.difficultyModerate },
  Hard: { color: colors.difficultyHard },
};

export default function DifficultyBadge({ difficulty }: DifficultyBadgeProps) {
  const config = DIFF_CONFIG[difficulty];
  return (
    <View style={[styles.badge, { backgroundColor: config.color + '22', borderColor: config.color }]}>
      <Text style={[styles.label, { color: config.color }]}>{difficulty.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  label: {
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.8,
  },
});
