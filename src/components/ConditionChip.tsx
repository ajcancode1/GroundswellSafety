import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { TrailCondition } from '../data/hikeTrails';
import { colors } from '../theme/colors';

interface ConditionChipProps {
  condition: TrailCondition;
  compact?: boolean;
}

const CONDITION_CONFIG: Record<TrailCondition, { color: string; emoji: string }> = {
  Dry: { color: colors.accent, emoji: '☀️' },
  Muddy: { color: colors.ratingFair, emoji: '💧' },
  Icy: { color: '#5bb8e8', emoji: '🧊' },
  Unavailable: { color: colors.textMuted, emoji: '❔' },
};

export default function ConditionChip({ condition, compact }: ConditionChipProps) {
  const config = CONDITION_CONFIG[condition];
  return (
    <View style={[styles.chip, { borderColor: config.color }, compact && styles.chipCompact]}>
      <Text style={[styles.emoji, compact && styles.emojiCompact]}>{config.emoji}</Text>
      <Text style={[styles.label, { color: config.color }, compact && styles.labelCompact]}>{condition}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: colors.backgroundElevated,
  },
  chipCompact: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  emoji: {
    fontSize: 11,
    marginRight: 4,
  },
  emojiCompact: {
    fontSize: 9,
    marginRight: 3,
  },
  label: {
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
  },
  labelCompact: {
    fontSize: 9,
  },
});
