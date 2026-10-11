import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { updateUsername } from '../lib/supabaseService';
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, validateUsername } from '../lib/publicIdentity';

type Status = 'idle' | 'submitting' | 'success' | 'failure';

// Per-user (not per-device) dismissal flag — keyed by auth user id, so one
// account choosing "Not Now" can never suppress the prompt for a different
// account signed in on the same device.
const dismissKeyFor = (userId: string) => `gs_username_prompt_dismissed_${userId}`;

// Prompts a signed-in user with no valid public username to choose one.
// Shown automatically only when the profile has genuinely, successfully
// loaded with no username — never while loading, never on a failed fetch
// (both look like "no username" if not distinguished, which would otherwise
// nag users who already have one). Always skippable ("Not Now"), which is
// remembered per-account in AsyncStorage so it doesn't reappear every launch;
// the user can still choose a username later from Edit Profile. Safety
// features (chat, reports, blocking) never depend on having a username;
// public content just shows "Anonymous Local" until they choose one.
export default function ChooseUsernameModal() {
  const { user, profile, profileLoading, profileLoadFailed, refreshProfile } = useAuth();

  const [visible, setVisible] = useState(false);
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  // Guards against re-checking/re-showing more than once per signed-in user
  // while this component stays mounted (e.g. profile object identity changing
  // on an unrelated refresh). Reset whenever the signed-in user changes.
  const checkedUserIdRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      checkedUserIdRef.current = null;
      return;
    }
    // Never prompt while the profile request is in flight, or when it failed —
    // a failed fetch must never be mistaken for "successfully loaded, no
    // username", or a network hiccup on launch would wrongly re-prompt someone
    // who already has a username.
    if (profileLoading || profileLoadFailed) return;
    if (!profile) return;
    if (profile.username && profile.username.trim().length > 0) {
      // Already has a valid username — never show the modal.
      checkedUserIdRef.current = user.id;
      return;
    }
    if (checkedUserIdRef.current === user.id) return;
    checkedUserIdRef.current = user.id;

    let cancelled = false;
    AsyncStorage.getItem(dismissKeyFor(user.id))
      .then((dismissed) => {
        if (cancelled || !isMountedRef.current) return;
        if (dismissed === '1') return; // this account already said "Not Now" — don't nag every launch
        setVisible(true);
      })
      .catch(() => {
        // Storage read failed — fail toward showing the prompt once rather than
        // silently never offering it; worst case is one extra "Not Now" tap.
        if (!cancelled && isMountedRef.current) setVisible(true);
      });
    return () => { cancelled = true; };
  }, [user, profile, profileLoading, profileLoadFailed]);

  function dismiss() {
    setVisible(false);
    setUsername('');
    setStatus('idle');
    setErrorMsg('');
  }

  function handleSkip() {
    if (user) {
      AsyncStorage.setItem(dismissKeyFor(user.id), '1').catch(() => {});
    }
    dismiss();
  }

  async function handleSave() {
    if (!user || status === 'submitting') return;
    const validation = validateUsername(username);
    if (!validation.valid) {
      setErrorMsg(validation.error ?? 'Invalid username.');
      setStatus('failure');
      return;
    }

    setStatus('submitting');
    setErrorMsg('');
    const result = await updateUsername(user.id, username);
    if (!isMountedRef.current) return;
    if (result.success) {
      setStatus('success');
      // Permanently dismissed now that a real username is saved — belt-and-
      // suspenders alongside the profile.username check above, which already
      // prevents the modal from reopening once refreshProfile() resolves.
      AsyncStorage.setItem(dismissKeyFor(user.id), '1').catch(() => {});
      await refreshProfile();
      successTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) dismiss();
      }, 1400);
    } else {
      setErrorMsg(result.error ?? "Couldn't save your username. Please try again.");
      setStatus('failure');
    }
  }

  const isSubmitting = status === 'submitting';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={dismiss}>
      <Pressable style={styles.overlay} onPress={status === 'idle' || status === 'failure' ? dismiss : undefined}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheet}>
          <Pressable onPress={() => {}}>
            <View style={styles.handle} />

            {status === 'success' ? (
              <View style={styles.centerBlock}>
                <Text style={styles.emoji}>✅</Text>
                <Text style={styles.title}>Username Saved</Text>
              </View>
            ) : (
              <>
                <Text style={styles.title}>Choose a Public Username</Text>
                <Text style={styles.body}>
                  This is how other locals will see you in Community, Local Chat, and reports.
                  You can skip this for now and set it later from Edit Profile.
                </Text>

                <View style={[styles.inputRow, status === 'failure' && styles.inputRowError]}>
                  <Text style={styles.at}>@</Text>
                  <TextInput
                    style={styles.input}
                    value={username}
                    onChangeText={(t) => { setUsername(t); if (status === 'failure') setStatus('idle'); }}
                    placeholder="yourname"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={USERNAME_MAX_LENGTH}
                    editable={!isSubmitting}
                    accessibilityLabel="Username"
                  />
                </View>
                <Text style={styles.helper}>{USERNAME_MIN_LENGTH}-{USERNAME_MAX_LENGTH} letters, numbers, or underscores.</Text>

                {status === 'failure' && errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={styles.skipBtn}
                    onPress={handleSkip}
                    disabled={isSubmitting}
                    accessibilityRole="button"
                    accessibilityLabel="Not now"
                  >
                    <Text style={styles.skipText}>Not Now</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.saveBtn, (isSubmitting || !username.trim()) && styles.saveBtnDisabled]}
                    onPress={handleSave}
                    disabled={isSubmitting || !username.trim()}
                    accessibilityRole="button"
                    accessibilityLabel="Save username"
                    accessibilityState={{ disabled: isSubmitting || !username.trim(), busy: isSubmitting }}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.saveText}>Save</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: '90%',
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 19,
    marginBottom: 18,
    textAlign: 'center',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  inputRowError: {
    borderColor: '#e03b2f',
  },
  at: {
    color: colors.textMuted,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    marginRight: 2,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
    paddingVertical: 12,
  },
  helper: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    marginTop: 6,
  },
  errorText: {
    color: '#e03b2f',
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginTop: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  skipBtn: {
    flex: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  skipText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
  },
  saveBtn: {
    flex: 2,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.4,
  },
  saveText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
  },
  centerBlock: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  emoji: {
    fontSize: 44,
  },
});
