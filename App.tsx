import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import {
  useFonts,
  Syne_400Regular,
  Syne_600SemiBold,
  Syne_700Bold,
  Syne_800ExtraBold,
} from '@expo-google-fonts/syne';
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import AppNavigator from './src/navigation/AppNavigator';
import OnboardingScreen from './src/screens/OnboardingScreen';
import { AuthProvider } from './src/context/AuthContext';
import { colors } from './src/theme/colors';

const ONBOARDING_KEY = 'groundswell_onboarding_done';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (__DEV__) console.error('[Groundswell] Unhandled crash:', error, info);
  }

  handleRestart = () => {
    Updates.reloadAsync().catch((e) => {
      // Reload isn't available in every runtime (e.g. Expo Go) — fail quietly
      // instead of leaving an unhandled promise rejection behind.
      if (__DEV__) console.warn('[Groundswell] Updates.reloadAsync failed', e);
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={crashStyles.container}>
          <Text style={crashStyles.logo}>GROUNDSWELL</Text>
          <Text style={crashStyles.message}>Something went wrong.</Text>
          <TouchableOpacity
            style={crashStyles.button}
            onPress={this.handleRestart}
            activeOpacity={0.8}
          >
            <Text style={crashStyles.buttonText}>Tap to restart</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const crashStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#071320',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  logo: {
    color: '#22c896',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 16,
  },
  message: {
    color: '#8aa0b8',
    fontSize: 16,
    marginBottom: 32,
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#1251a3',
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2a7adb',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Syne_400Regular,
    Syne_600SemiBold,
    Syne_700Bold,
    Syne_800ExtraBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });

  useEffect(() => {
    if (fontError && __DEV__) {
      console.warn('[Groundswell] Custom font loading failed — continuing with system font fallback', fontError);
    }
  }, [fontError]);

  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let val: string | null = null;
      try {
        val = await AsyncStorage.getItem(ONBOARDING_KEY);
      } catch (e) {
        // Storage failure — fall back to showing onboarding (same as a fresh
        // install with no stored flag) rather than hanging on the spinner.
        if (__DEV__) console.warn('[Groundswell] Failed to read onboarding flag', e);
      } finally {
        if (!cancelled) setShowOnboarding(val !== 'true');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // A font-loading error means useFonts will never flip fontsLoaded to true —
  // without this, that alone would spin forever. Treat a load error the same
  // as "done" and let RN fall back to its default system font per Text style.
  if ((!fontsLoaded && !fontError) || showOnboarding === null) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        {showOnboarding ? (
          <OnboardingScreen onComplete={() => setShowOnboarding(false)} />
        ) : (
          <AuthProvider>
            <AppNavigator />
          </AuthProvider>
        )}
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
