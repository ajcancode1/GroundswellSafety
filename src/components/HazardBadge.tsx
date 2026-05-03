import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import type { ReportSource } from '../data/userReports';
import { formatTimeUntilExpiry, getTimeUntilExpiry } from '../utils/reportExpiry';

interface HazardBadgeProps {
  emoji: string;
  label: string;
  source?: ReportSource;
  expiresAt?: number;
}

const SOURCE_CONFIG: Record<ReportSource, { icon: string; text: string; color: string }> = {
  official: { icon: '🛡️', text: 'Official', color: '#4a9eff' },
  community: { icon: '👤', text: 'Community', color: colors.textMuted },
  confirmed: { icon: '✓', text: 'Confirmed', color: '#1a9e75' },
};

export default function HazardBadge({ emoji, label, source, expiresAt }: HazardBadgeProps) {
  const expiryText = expiresAt != null ? formatTimeUntilExpiry({ expiresAt }) : null;
  const expiringSoon = expiresAt != null ? getTimeUntilExpiry({ expiresAt }).isExpiringSoon : false;
  const srcCfg = source ? SOURCE_CONFIG[source] : null;

  return (
    <View style={styles.badge}>
      <View style={styles.topRow}>
        <Text style={styles.emoji}>{emoji}</Text>
        <Text style={styles.label}>{label}</Text>
      </View>
      {(srcCfg || expiryText) && (
        <View style={styles.metaRow}>
          {srcCfg && (
            <Text style={[styles.sourceBadge, { color: srcCfg.color }]}>
              {srcCfg.icon} {srcCfg.text}
            </Text>
          )}
          {expiryText && (
            <Text style={[styles.expiryText, expiringSoon && styles.expiryTextAmber]}>
              {expiryText}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginRight: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emoji: {
    fontSize: 11,
    marginRight: 4,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  sourceBadge: {
    fontSize: 9,
    fontFamily: 'DMSans_500Medium',
  },
  expiryText: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
  },
  expiryTextAmber: {
    color: '#e6a817',
  },
});
