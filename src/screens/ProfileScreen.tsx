import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  TouchableOpacity,
} from 'react-native';
import { colors } from '../theme/colors';
import { ProfileNavigation, ProfileRoute } from '../types/navigation';
import { useAuth } from '../context/AuthContext';

interface Props {
  navigation: ProfileNavigation;
}

interface MenuItem {
  icon: string;
  label: string;
  route: ProfileRoute | null;
}

const ACCOUNT_ITEMS: MenuItem[] = [
  { icon: '👤', label: 'Edit Profile', route: 'EditProfile' },
  { icon: '🔔', label: 'Notification Settings', route: 'NotificationSettings' },
  { icon: '📍', label: 'My Saved Spots', route: 'MySavedSpots' },
  { icon: '📋', label: 'My Reports', route: 'MyReports' },
];

const ABOUT_ITEMS: MenuItem[] = [
  { icon: 'ℹ️', label: 'About Groundswell', route: 'About' },
  { icon: '📜', label: 'Terms of Service', route: 'TermsOfService' },
  { icon: '🔒', label: 'Privacy Policy', route: 'PrivacyPolicy' },
  { icon: '🐛', label: 'Report a Bug', route: null },
];

export default function ProfileScreen({ navigation }: Props) {
  const { user, signOut } = useAuth();

  const displayName = user
    ? (user.email?.split('@')[0] ?? '@you')
    : '@guest';

  function renderMenuRow(item: MenuItem) {
    return (
      <TouchableOpacity
        key={item.label}
        style={styles.menuRow}
        activeOpacity={0.7}
        onPress={() => item.route && navigation.navigate(item.route)}
      >
        <Text style={styles.menuIcon}>{item.icon}</Text>
        <Text style={styles.menuLabel}>{item.label}</Text>
        <Text style={styles.menuChevron}>›</Text>
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.avatarSection}>
          <View style={styles.avatar}>
            <Text style={styles.avatarEmoji}>🏄</Text>
          </View>
          <Text style={styles.username}>{displayName}</Text>
          {user ? (
            <View style={styles.emailRow}>
              <Text style={styles.email}>{user.email}</Text>
              {user.email_confirmed_at ? (
                <View style={styles.verifiedBadge}>
                  <Text style={styles.verifiedText}>✓ Verified</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Text style={styles.location}>Long Island, NY</Text>
          )}

          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statNum}>0</Text>
              <Text style={styles.statLabel}>Reports</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statNum}>0</Text>
              <Text style={styles.statLabel}>Hypes Given</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statNum}>0</Text>
              <Text style={styles.statLabel}>Hypes Received</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          {ACCOUNT_ITEMS.map(renderMenuRow)}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          {ABOUT_ITEMS.map(renderMenuRow)}
        </View>

        {user ? (
          <TouchableOpacity style={styles.signOutBtn} onPress={signOut} activeOpacity={0.8}>
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.signInBtn}
            onPress={() => navigation.navigate('Auth')}
            activeOpacity={0.8}
          >
            <Text style={styles.signInText}>Sign In / Create Account</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.version}>Groundswell v1.0.0 · Long Island, NY</Text>
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: { flex: 1 },
  content: { padding: 20 },
  avatarSection: {
    alignItems: 'center',
    paddingVertical: 24,
    backgroundColor: colors.backgroundCard,
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.backgroundElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.accent,
    marginBottom: 12,
  },
  avatarEmoji: {
    fontSize: 36,
  },
  username: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginBottom: 4,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  email: {
    color: colors.accent,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
  },
  verifiedBadge: {
    backgroundColor: 'rgba(26,158,117,0.18)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#1a9e75',
  },
  verifiedText: {
    color: '#5de3b8',
    fontSize: 10,
    fontFamily: 'DMSans_700Bold',
  },
  location: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 20,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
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
  statNum: {
    color: colors.accentLight,
    fontSize: 22,
    fontFamily: 'Syne_700Bold',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    marginTop: 2,
    textAlign: 'center',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1.2,
    marginBottom: 8,
    textTransform: 'uppercase',
    paddingLeft: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 10,
    padding: 14,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  menuIcon: {
    fontSize: 18,
    marginRight: 12,
  },
  menuLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
  },
  menuChevron: {
    color: colors.textMuted,
    fontSize: 20,
  },
  signInBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 20,
  },
  signInText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  signOutBtn: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#c0392b',
  },
  signOutText: {
    color: '#e03b2f',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  version: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
});
