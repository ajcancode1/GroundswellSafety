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
  Alert,
} from 'react-native';
import { colors } from '../../theme/colors';
import { ProfileNavigation } from '../../types/navigation';
import { useAuth } from '../../context/AuthContext';
import { getBlockedUsers, unblockUser, BlockedUser } from '../../lib/moderation';

interface Props {
  navigation: ProfileNavigation;
}

type LoadStatus = 'loading' | 'ready' | 'error';

export default function BlockedUsersScreen({ navigation }: Props) {
  const { user, refreshBlockedUsers } = useAuth();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setStatus('loading');
    try {
      const rows = await getBlockedUsers(user.id);
      setBlocked(rows);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  function confirmUnblock(item: BlockedUser) {
    Alert.alert(
      'Unblock this user?',
      `You'll see ${item.displayName}'s chat messages, posts, and reports again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unblock', onPress: () => handleUnblock(item) },
      ],
    );
  }

  async function handleUnblock(item: BlockedUser) {
    if (!user) return;
    setUnblockingId(item.id);
    const result = await unblockUser(user.id, item.blockedUserId);
    setUnblockingId(null);
    if (result.success) {
      setBlocked((prev) => prev.filter((b) => b.id !== item.id));
      await refreshBlockedUsers();
    } else {
      Alert.alert('Could Not Unblock User', result.error ?? 'Please try again.');
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Blocked Users</Text>
        <View style={styles.headerSpacer} />
      </View>

      {!user ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🔒</Text>
          <Text style={styles.emptyTitle}>Sign In Required</Text>
          <Text style={styles.emptyMessage}>
            Sign in to view and manage the users you've blocked.
          </Text>
        </View>
      ) : status === 'loading' ? (
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : status === 'error' ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>⚠️</Text>
          <Text style={styles.emptyTitle}>Couldn't Load Blocked Users</Text>
          <Text style={styles.emptyMessage}>Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={load} activeOpacity={0.8}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : blocked.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🚫</Text>
          <Text style={styles.emptyTitle}>No Blocked Users</Text>
          <Text style={styles.emptyMessage}>
            Users you block from chat, community content, or reports will show up here.
          </Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {blocked.map((item) => (
            <View key={item.id} style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowName} numberOfLines={1}>{item.displayName}</Text>
              </View>
              <TouchableOpacity
                onPress={() => confirmUnblock(item)}
                style={styles.unblockBtn}
                disabled={unblockingId === item.id}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${item.displayName}`}
              >
                {unblockingId === item.id ? (
                  <ActivityIndicator size="small" color={colors.accentLight} />
                ) : (
                  <Text style={styles.unblockBtnText}>Unblock</Text>
                )}
              </TouchableOpacity>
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
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowInfo: {
    flex: 1,
    marginRight: 10,
  },
  rowName: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  unblockBtn: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 76,
    alignItems: 'center',
  },
  unblockBtnText: {
    color: colors.accentLight,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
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
  retryBtn: {
    marginTop: 18,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryBtnText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
});
