import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { HikeTrail, HIKE_HAZARD_META } from '../data/hikeTrails';
import { colors } from '../theme/colors';
import DifficultyBadge from './DifficultyBadge';
import ConditionChip from './ConditionChip';
import HazardBadge from './HazardBadge';
import { getHypeCount, addHype, saveSpot, unsaveSpot, isSpotSaved } from '../lib/supabaseService';
import { useAuth } from '../context/AuthContext';

interface HikeCardProps {
  trail: HikeTrail;
  onDropReport: (trailId: string) => void;
  isSelected?: boolean;
}

export default function HikeCard({ trail, onDropReport, isSelected }: HikeCardProps) {
  const { user, sessionId } = useAuth();
  const [hype, setHype] = useState(trail.hypeCount);
  const [hyped, setHyped] = useState(false);
  const [hypeLoading, setHypeLoading] = useState(false);
  const [countLoading, setCountLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCountLoading(true);
    getHypeCount(trail.id, 'hike').then(count => {
      if (!cancelled && count > 0) setHype(count);
      if (!cancelled) setCountLoading(false);
    });
    return () => { cancelled = true; };
  }, [trail.id]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    isSpotSaved(user.id, trail.id, 'hike').then(s => {
      if (!cancelled) setSaved(s);
    });
    return () => { cancelled = true; };
  }, [user, trail.id]);

  async function handleHype() {
    if (hyped || hypeLoading) return;
    setHyped(true);
    setHype(n => n + 1);
    setHypeLoading(true);
    try {
      const newCount = await addHype(trail.id, 'hike', user?.id ?? null, sessionId);
      if (newCount > 0) setHype(newCount);
    } finally {
      setHypeLoading(false);
    }
  }

  async function handleBookmark() {
    if (saveLoading) return;
    if (!user) {
      Alert.alert('Sign In Required', 'Sign in to save spots to your profile.');
      return;
    }
    setSaveLoading(true);
    const newSaved = !saved;
    setSaved(newSaved);
    const ok = newSaved
      ? await saveSpot(user.id, trail.id, 'hike')
      : await unsaveSpot(user.id, trail.id, 'hike');
    if (!ok) setSaved(!newSaved);
    setSaveLoading(false);
  }

  return (
    <View style={[styles.card, isSelected && styles.cardSelected]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.trailName}>{trail.name}</Text>
          <Text style={styles.location}>📍 {trail.location}</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={handleBookmark} style={styles.bookmarkBtn} hitSlop={{ top: 8, left: 8, bottom: 8, right: 8 }} disabled={saveLoading}>
            <Text style={[styles.bookmarkIcon, saved && styles.bookmarkIconSaved]}>🔖</Text>
          </TouchableOpacity>
          <DifficultyBadge difficulty={trail.difficulty} />
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statEmoji}>📏</Text>
          <Text style={styles.statValue}>{trail.distance}</Text>
          <Text style={styles.statLabel}>Distance</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statEmoji}>⛰️</Text>
          <Text style={styles.statValue}>{trail.elevation}</Text>
          <Text style={styles.statLabel}>Elevation</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statEmoji}>⏱️</Text>
          <Text style={styles.statValue}>{trail.estimatedTime}</Text>
          <Text style={styles.statLabel}>Est. Time</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statEmoji}>🌡️</Text>
          <Text style={styles.statValue}>{trail.temperature}</Text>
          <Text style={styles.statLabel}>Temp</Text>
        </View>
      </View>

      <View style={styles.conditionRow}>
        <ConditionChip condition={trail.condition} />
        <Text style={styles.updatedText}>Updated {trail.lastUpdated}</Text>
      </View>

      {trail.hazards.length > 0 && (
        <View style={styles.hazardsRow}>
          {trail.hazards.map((h) => (
            <HazardBadge
              key={h}
              emoji={HIKE_HAZARD_META[h].emoji}
              label={HIKE_HAZARD_META[h].label}
              source={HIKE_HAZARD_META[h].source}
            />
          ))}
        </View>
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.reportBtn}
          onPress={() => onDropReport(trail.id)}
          activeOpacity={0.7}
        >
          <Text style={styles.reportBtnText}>📍 Drop a Report</Text>
        </TouchableOpacity>

        <Pressable
          style={[styles.hypeBtn, hyped && styles.hypeBtnActive]}
          onPress={handleHype}
          disabled={hypeLoading}
        >
          <Text style={styles.hypeEmoji}>🥾</Text>
          {countLoading || hypeLoading
            ? <ActivityIndicator size="small" color={colors.accent} style={styles.hypeSpinner} />
            : <Text style={[styles.hypeCount, hyped && styles.hypeCountActive]}>{hype}</Text>
          }
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 16,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardSelected: {
    borderColor: colors.accentLight,
    borderWidth: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  headerLeft: {
    flex: 1,
    marginRight: 10,
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  bookmarkBtn: {
    padding: 2,
  },
  bookmarkIcon: {
    fontSize: 18,
    opacity: 0.28,
  },
  bookmarkIconSaved: {
    opacity: 1,
  },
  trailName: {
    color: colors.text,
    fontSize: 16,
    fontFamily: 'Syne_700Bold',
    marginBottom: 3,
  },
  location: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    paddingVertical: 12,
    marginBottom: 12,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  statEmoji: {
    fontSize: 14,
    marginBottom: 3,
  },
  statValue: {
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 1,
    textAlign: 'center',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },
  conditionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  updatedText: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  hazardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  reportBtn: {
    backgroundColor: colors.accentMuted,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  reportBtnText: {
    color: colors.accentLight,
    fontSize: 13,
    fontFamily: 'DMSans_500Medium',
  },
  hypeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 68,
    justifyContent: 'center',
    gap: 6,
  },
  hypeBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
  },
  hypeEmoji: {
    fontSize: 14,
  },
  hypeCount: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  hypeCountActive: {
    color: colors.accentLight,
  },
  hypeSpinner: {
    transform: [{ scale: 0.75 }],
  },
});
