import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  TouchableOpacity,
  Linking,
  Alert,
} from 'react-native';
import { colors } from '../theme/colors';
import { ProfileNavigation, ProfileRoute } from '../types/navigation';
import { useAuth } from '../context/AuthContext';
import DeleteAccountModal from '../components/DeleteAccountModal';

interface Props {
  navigation: ProfileNavigation;
}

interface MenuItem {
  icon: string;
  label: string;
  route: ProfileRoute | null;
  // Non-navigation action (e.g. opening a mail composer). Takes priority over route.
  action?: () => void;
  // Set when the feature behind this row isn't implemented yet — the row
  // renders visibly non-interactive instead of navigating anywhere.
  disabledNote?: string;
}

const ACCOUNT_ITEMS: MenuItem[] = [
  { icon: '👤', label: 'Edit Profile', route: 'EditProfile' },
  { icon: '📋', label: 'My Reports', route: 'MyReports' },
  { icon: '🚫', label: 'Blocked Users', route: 'BlockedUsers' },
];

const SUPPORT_EMAIL = 'groundswellapp@gmail.com';

export default function ProfileScreen({ navigation }: Props) {
  const { user, profile, signOut, deleteAccount } = useAuth();
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  // This is the user's own private profile card — showing their own email
  // (or an email-derived fallback name) here is fine; it's never shown to
  // anyone else. Once they've chosen a public username it takes over here.
  const displayName = user
    ? (profile?.username ? `@${profile.username}` : (user.email?.split('@')[0] ?? '@you'))
    : '@guest';

  async function handleReportBug() {
    const subject = encodeURIComponent('Groundswell Bug Report');
    const body = encodeURIComponent(
      'What happened?\n\n\n' +
      'What did you expect to happen?\n\n\n' +
      'Which beach or trail was this at (if any)?\n\n\n' +
      'Were you online or offline?\n\n',
    );
    const url = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        return;
      }
    } catch (e) {
      if (__DEV__) console.warn('[ProfileScreen] Failed to open mail composer', e);
    }
    // No mail app available (or Linking failed) — fall back to a native alert
    // showing the address as plain text. RN doesn't guarantee Alert message
    // text is selectable/copyable (that's OS- and version-dependent, not
    // something RN controls), so this is just a readable fallback, not a
    // promised copy affordance.
    Alert.alert('Contact Support', `Email us at ${SUPPORT_EMAIL}`, [{ text: 'OK' }]);
  }

  const aboutItems: MenuItem[] = [
    { icon: 'ℹ️', label: 'About Groundswell', route: 'About' },
    { icon: '🛡️', label: 'Community Guidelines', route: 'CommunityGuidelines' },
    { icon: '📜', label: 'Terms of Service', route: 'TermsOfService' },
    { icon: '🔒', label: 'Privacy Policy', route: 'PrivacyPolicy' },
    { icon: '🐛', label: 'Report a Bug', route: null, action: handleReportBug },
  ];

  function renderMenuRow(item: MenuItem) {
    const disabled = !item.route && !item.action;
    return (
      <TouchableOpacity
        key={item.label}
        style={[styles.menuRow, disabled && styles.menuRowDisabled]}
        activeOpacity={disabled ? 1 : 0.7}
        onPress={() => {
          if (item.action) item.action();
          else if (item.route) navigation.navigate(item.route);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={item.disabledNote ? `${item.label}, ${item.disabledNote}` : item.label}
        accessibilityState={{ disabled }}
      >
        <Text style={styles.menuIcon}>{item.icon}</Text>
        <Text style={[styles.menuLabel, disabled && styles.menuLabelDisabled]}>{item.label}</Text>
        {item.disabledNote ? (
          <Text style={styles.menuDisabledNote}>{item.disabledNote}</Text>
        ) : (
          <Text style={styles.menuChevron}>›</Text>
        )}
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
            <Text style={styles.avatarEmoji}>🧭</Text>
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
          {/* Activity stats (Reports / Hypes Given / Hypes Received) are not
              wired to a real query yet — removed rather than showing fake 0s.
              See "My Reports" for the one real, per-user data view available today. */}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          {ACCOUNT_ITEMS.map(renderMenuRow)}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          {aboutItems.map(renderMenuRow)}
        </View>

        {user ? (
          <>
            <TouchableOpacity style={styles.signOutBtn} onPress={signOut} activeOpacity={0.8}>
              <Text style={styles.signOutText}>Sign Out</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteAccountBtn}
              onPress={() => setDeleteModalVisible(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              accessibilityHint="Opens a confirmation screen to permanently delete your account"
            >
              <Text style={styles.deleteAccountText}>Delete Account</Text>
            </TouchableOpacity>
          </>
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

      <DeleteAccountModal
        visible={deleteModalVisible}
        onClose={() => setDeleteModalVisible(false)}
        onConfirmDelete={deleteAccount}
        onDeleted={() => setDeleteModalVisible(false)}
      />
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
  menuRowDisabled: {
    opacity: 0.55,
  },
  menuLabelDisabled: {
    color: colors.textMuted,
  },
  menuDisabledNote: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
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
  deleteAccountBtn: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#c0392b',
  },
  deleteAccountText: {
    color: '#e03b2f',
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
  },
  version: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
});
