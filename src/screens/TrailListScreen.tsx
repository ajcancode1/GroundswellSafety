import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { HikeTrail, HikeDifficulty, TrailCondition } from '../data/hikeTrails';
import { colors } from '../theme/colors';

interface Props {
  trails: HikeTrail[];
  onSelectTrail: (trail: HikeTrail) => void;
  hypeCounts?: Record<string, number>;
  hypedTrails?: Set<string>;
  onHype?: (trailId: string) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

const DIFFICULTY_COLORS: Record<HikeDifficulty, string> = {
  Easy: '#1a9e75',
  Moderate: '#e6a817',
  Hard: '#d64d3a',
};

const CONDITION_COLORS: Record<TrailCondition, string> = {
  Dry: '#1a9e75',
  Muddy: '#e6a817',
  Icy: '#e03b2f',
  Unavailable: colors.textMuted,
};

type DiffFilter = 'All' | HikeDifficulty;
type CondFilter = 'All' | TrailCondition;

const DIFF_FILTERS: DiffFilter[] = ['All', 'Easy', 'Moderate', 'Hard'];
const COND_FILTERS: CondFilter[] = ['All', 'Dry', 'Muddy', 'Icy'];

export default function TrailListScreen({ trails, onSelectTrail, hypeCounts, hypedTrails, onHype, onRefresh, refreshing }: Props) {
  const [search, setSearch] = useState('');
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('All');
  const [condFilter, setCondFilter] = useState<CondFilter>('All');

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return trails.filter((t) => {
      if (q && !t.name.toLowerCase().includes(q) && !t.location.toLowerCase().includes(q)) return false;
      if (diffFilter !== 'All' && t.difficulty !== diffFilter) return false;
      if (condFilter !== 'All' && t.condition !== condFilter) return false;
      return true;
    });
  }, [trails, search, diffFilter, condFilter]);

  function renderRow({ item: t }: { item: HikeTrail }) {
    const diffColor = DIFFICULTY_COLORS[t.difficulty];
    const condColor = CONDITION_COLORS[t.condition];
    const hazardCount = t.hazards.length;
    const displayHype = hypeCounts?.[t.id] ?? t.hypeCount;
    const isHyped = hypedTrails?.has(t.id) ?? false;

    return (
      <TouchableOpacity style={styles.row} onPress={() => onSelectTrail(t)} activeOpacity={0.75}>
        <View style={[styles.diffBar, { backgroundColor: diffColor }]} />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={styles.trailName} numberOfLines={1}>{t.name}</Text>
            <View style={[styles.diffBadge, { backgroundColor: diffColor + '26', borderColor: diffColor }]}>
              <Text style={[styles.diffBadgeText, { color: diffColor }]}>{t.difficulty.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.location}>{t.location}</Text>
          <View style={styles.statsRow}>
            <Text style={styles.stat}>📏 {t.distance}</Text>
            <Text style={styles.statDot}>·</Text>
            <Text style={styles.stat}>⏱ {t.estimatedTime}</Text>
            <Text style={styles.statDot}>·</Text>
            <Text style={styles.stat}>🌡️ {t.temperature}</Text>
          </View>
          <View style={styles.badgeRow}>
            <View style={[styles.condBadge, { borderColor: condColor }]}>
              <Text style={[styles.condBadgeText, { color: condColor }]}>{t.condition}</Text>
            </View>
            {hazardCount > 0 && (
              <View style={styles.hazardCountBadge}>
                <Text style={styles.hazardCountText}>
                  ⚠️ {hazardCount} hazard{hazardCount > 1 ? 's' : ''}
                </Text>
              </View>
            )}
            {onHype && (
              <TouchableOpacity
                style={[styles.hypeBtn, isHyped && styles.hypeBtnActive]}
                onPress={(e) => { e.stopPropagation(); onHype(t.id); }}
                activeOpacity={0.75}
              >
                <Text style={styles.hypeBtnEmoji}>🤙</Text>
                <Text style={[styles.hypeBtnCount, isHyped && styles.hypeBtnCountActive]}>
                  {displayHype}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.searchWrap}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search trails…"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearch('')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.clearBtn}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterContent}
      >
        {DIFF_FILTERS.map((f) => (
          <TouchableOpacity
            key={`diff-${f}`}
            style={[styles.pill, diffFilter === f && styles.pillActive]}
            onPress={() => setDiffFilter(f)}
            activeOpacity={0.75}
          >
            <Text style={[styles.pillText, diffFilter === f && styles.pillTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
        <View style={styles.pillDivider} />
        {COND_FILTERS.map((f) => (
          <TouchableOpacity
            key={`cond-${f}`}
            style={[styles.pill, condFilter === f && styles.pillActive]}
            onPress={() => setCondFilter(f)}
            activeOpacity={0.75}
          >
            <Text style={[styles.pillText, condFilter === f && styles.pillTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <Text style={styles.countLabel}>
        {filtered.length} trail{filtered.length !== 1 ? 's' : ''}
      </Text>

      <FlatList
        data={filtered}
        keyExtractor={(t) => t.id}
        renderItem={renderRow}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing ?? false}
              onRefresh={onRefresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No trails match your filters.</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchIcon: { fontSize: 15, marginRight: 8 },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    padding: 0,
  },
  clearBtn: {
    color: colors.textMuted,
    fontSize: 13,
    paddingLeft: 8,
  },
  filterScroll: { flexGrow: 0, height: 60 },
  filterContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 7,
    alignItems: 'center',
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.backgroundElevated,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 0,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  pillTextActive: { color: '#fff' },
  pillDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  countLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
    paddingHorizontal: 16,
    paddingBottom: 6,
    letterSpacing: 0.4,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingBottom: 16,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  diffBar: {
    width: 4,
    alignSelf: 'stretch',
  },
  rowBody: {
    flex: 1,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 4,
    gap: 5,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  trailName: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Syne_700Bold',
    flex: 1,
  },
  diffBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  diffBadgeText: {
    fontSize: 9,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.5,
  },
  location: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stat: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
  },
  statDot: {
    color: colors.textMuted,
    fontSize: 11,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  condBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  condBadgeText: {
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  hazardCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(224,59,47,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(224,59,47,0.4)',
  },
  hazardCountText: {
    color: '#e03b2f',
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  hypeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hypeBtnActive: {
    borderColor: '#1a9e75',
    backgroundColor: 'rgba(26,158,117,0.12)',
  },
  hypeBtnEmoji: {
    fontSize: 11,
  },
  hypeBtnCount: {
    color: colors.textSecondary,
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  hypeBtnCountActive: {
    color: '#5de3b8',
  },
  chevron: {
    color: colors.textMuted,
    fontSize: 22,
    paddingRight: 14,
    marginTop: -1,
  },
  empty: {
    paddingTop: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
  },
});
