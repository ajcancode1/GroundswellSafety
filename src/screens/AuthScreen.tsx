import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { ProfileNavigation } from '../types/navigation';

interface Props {
  navigation: ProfileNavigation;
  onSignInSuccess?: () => void;
}

type Mode = 'signin' | 'signup';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthScreen({ navigation, onSignInSuccess }: Props) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setEmailError(null);
    setPasswordError(null);
    setSuccess(false);
  }

  function validate(): boolean {
    let valid = true;
    setEmailError(null);
    setPasswordError(null);

    if (!email.trim()) {
      setEmailError('Email is required.');
      valid = false;
    } else if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      valid = false;
    }

    if (!password) {
      setPasswordError('Password is required.');
      valid = false;
    } else if (mode === 'signup' && password.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      valid = false;
    }

    return valid;
  }

  async function handleSubmit() {
    if (!validate()) return;
    setLoading(true);
    setError(null);

    if (mode === 'signin') {
      const err = await signIn(email.trim(), password);
      setLoading(false);

      if (err) {
        setError(err);
        return;
      }

      navigation.goBack();
      onSignInSuccess?.();
      return;
    }

    const result = await signUp(email.trim(), password);
    setLoading(false);

    if (!result.ok) {
      setError(result.message);
      return;
    }

    if (result.needsEmailConfirmation) {
      setSuccess(true);
      return;
    }

    navigation.navigate('AuthSuccess');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>

        <View style={styles.header}>
          <Text style={styles.logo}>🌊</Text>
          <Text style={styles.title}>GROUNDSWELL</Text>
          <Text style={styles.subtitle}>Know Before You Go</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.toggle}>
            <TouchableOpacity
              style={[styles.toggleBtn, mode === 'signin' && styles.toggleBtnActive]}
              onPress={() => switchMode('signin')}
            >
              <Text style={[styles.toggleText, mode === 'signin' && styles.toggleTextActive]}>
                Sign In
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, mode === 'signup' && styles.toggleBtnActive]}
              onPress={() => switchMode('signup')}
            >
              <Text style={[styles.toggleText, mode === 'signup' && styles.toggleTextActive]}>
                Sign Up
              </Text>
            </TouchableOpacity>
          </View>

          {success ? (
            <View style={styles.successBox}>
              <Text style={styles.successEmoji}>📬</Text>
              <Text style={styles.successTitle}>Check your email!</Text>
              <Text style={styles.successSub}>
                Click the confirmation link sent to {email} to activate your account.
              </Text>
            </View>
          ) : (
            <>
              <TextInput
                style={[styles.input, emailError ? styles.inputError : null]}
                placeholder="Email"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                returnKeyType="next"
                value={email}
                onChangeText={(v) => { setEmail(v); setEmailError(null); }}
              />
              {emailError ? <Text style={styles.fieldError}>{emailError}</Text> : null}

              <TextInput
                style={[styles.input, passwordError ? styles.inputError : null]}
                placeholder={mode === 'signup' ? 'Password (min 8 characters)' : 'Password'}
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                value={password}
                onChangeText={(v) => { setPassword(v); setPasswordError(null); }}
              />
              {passwordError ? <Text style={styles.fieldError}>{passwordError}</Text> : null}

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <TouchableOpacity
                style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
                onPress={handleSubmit}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.submitText}>
                    {mode === 'signin' ? 'Sign In' : 'Create Account'}
                  </Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>

        <TouchableOpacity style={styles.guestBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Text style={styles.guestText}>Continue as Guest</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  kav: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  backBtn: {
    position: 'absolute',
    top: 16,
    left: 0,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  backBtnText: {
    color: colors.textSecondary,
    fontSize: 16,
    fontFamily: 'DMSans_500Medium',
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logo: {
    fontSize: 52,
    marginBottom: 10,
  },
  title: {
    color: colors.accentLight,
    fontSize: 26,
    fontFamily: 'Syne_800ExtraBold',
    letterSpacing: 2,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  toggle: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    padding: 3,
    marginBottom: 20,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  toggleBtnActive: {
    backgroundColor: colors.accent,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
  },
  toggleTextActive: {
    color: '#fff',
  },
  input: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: 'DMSans_400Regular',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 4,
  },
  inputError: {
    borderColor: '#e03b2f',
  },
  fieldError: {
    color: '#e03b2f',
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
    marginLeft: 2,
  },
  errorText: {
    color: '#e03b2f',
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  successBox: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 10,
  },
  successEmoji: {
    fontSize: 44,
  },
  successTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Syne_700Bold',
  },
  successSub: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    lineHeight: 20,
  },
  guestBtn: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  guestText: {
    color: colors.textMuted,
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
    textDecorationLine: 'underline',
  },
});
