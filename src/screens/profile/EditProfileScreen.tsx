import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../../theme/colors';
import { ProfileNavigation } from '../../types/navigation';
import { useAuth } from '../../context/AuthContext';
import { updateUsername } from '../../lib/supabaseService';
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, validateUsername } from '../../lib/publicIdentity';

interface Props {
  navigation: ProfileNavigation;
}

type UsernameStatus = 'idle' | 'submitting' | 'success' | 'failure';

export default function EditProfileScreen({ navigation }: Props) {
  const { user, profile, profileLoading, refreshProfile } = useAuth();

  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  const [usernameError, setUsernameError] = useState('');
  const hasHydratedUsername = useRef(false);

  // Prefill from the loaded profile exactly once — must not clobber
  // whatever the user is actively typing on a later re-render (e.g. after
  // refreshProfile() following a save).
  useEffect(() => {
    if (hasHydratedUsername.current) return;
    if (!user || profileLoading) return;
    setUsername(profile?.username ?? '');
    hasHydratedUsername.current = true;
  }, [user, profile, profileLoading]);

  function handleUsernameChange(text: string) {
    setUsername(text);
    if (usernameStatus === 'success' || usernameStatus === 'failure') {
      setUsernameStatus('idle');
      setUsernameError('');
    }
  }

  async function handleSaveUsername() {
    if (!user || usernameStatus === 'submitting') return;

    const validation = validateUsername(username);
    if (!validation.valid) {
      setUsernameError(validation.error ?? 'Invalid username.');
      setUsernameStatus('failure');
      return;
    }

    setUsernameStatus('submitting');
    setUsernameError('');

    const result = await updateUsername(user.id, username);
    if (result.success) {
      setUsername(result.username ?? username);
      setUsernameStatus('success');
      await refreshProfile();
    } else {
      // Username stays exactly as typed so the user can correct and retry.
      setUsernameError(result.error ?? "Couldn't save your username. Please try again.");
      setUsernameStatus('failure');
    }
  }

  const usernameBusy = usernameStatus === 'submitting';
  const canSaveUsername = !!user && !usernameBusy && !profileLoading && username.trim().length > 0;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Profile</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarEmoji}>🧭</Text>
          </View>
        </View>

        <Text style={styles.sectionLabel}>Username</Text>
        <Text style={styles.usernameHelper}>
          Shown publicly on Community, Local Chat, and reports — {USERNAME_MIN_LENGTH}-{USERNAME_MAX_LENGTH} letters, numbers, or underscores.
        </Text>

        {!user ? (
          <Text style={styles.signInNote}>Sign in to choose a public username.</Text>
        ) : profileLoading ? (
          <View style={styles.usernameLoadingRow}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : (
          <>
            <View style={[styles.usernameInputRow, usernameStatus === 'failure' && styles.inputError]}>
              <Text style={styles.usernameAt}>@</Text>
              <TextInput
                style={styles.usernameInput}
                value={username}
                onChangeText={handleUsernameChange}
                placeholder="yourname"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={USERNAME_MAX_LENGTH}
                editable={!usernameBusy}
                returnKeyType="done"
                onSubmitEditing={handleSaveUsername}
                accessibilityLabel="Username"
              />
            </View>

            {usernameStatus === 'failure' && usernameError ? (
              <Text style={styles.fieldError}>{usernameError}</Text>
            ) : null}
            {usernameStatus === 'success' ? (
              <Text style={styles.successText}>Username saved.</Text>
            ) : null}

            <TouchableOpacity
              style={[styles.usernameSaveBtn, !canSaveUsername && styles.saveBtnDisabled]}
              onPress={handleSaveUsername}
              disabled={!canSaveUsername}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Save username"
              accessibilityState={{ disabled: !canSaveUsername, busy: usernameBusy }}
            >
              {usernameBusy ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>Save Username</Text>
              )}
            </TouchableOpacity>
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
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
  content: { padding: 20 },
  avatarRow: {
    alignItems: 'center',
    marginBottom: 24,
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
  },
  avatarEmoji: { fontSize: 36 },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 4,
  },
  usernameHelper: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
    lineHeight: 17,
  },
  signInNote: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 16,
  },
  usernameLoadingRow: {
    paddingVertical: 12,
    marginBottom: 16,
  },
  usernameInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  inputError: {
    borderColor: '#e03b2f',
  },
  usernameAt: {
    color: colors.textMuted,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    marginRight: 2,
  },
  usernameInput: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
    paddingVertical: 12,
  },
  fieldError: {
    color: '#e03b2f',
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginTop: 6,
  },
  successText: {
    color: colors.accentLight,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    marginTop: 6,
  },
  usernameSaveBtn: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  saveBtnText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
});
