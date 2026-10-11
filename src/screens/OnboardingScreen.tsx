import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  useWindowDimensions,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_KEY = 'groundswell_onboarding_done';

interface Slide {
  key: string;
  title: string;
  subtitle: string;
  body: string;
}

const SLIDES: Slide[] = [
  {
    key: 's1',
    title: 'GROUNDSWELL',
    subtitle: 'Know Before You Go',
    body: 'Current conditions and safety alerts for Long Island surfers and hikers',
  },
  {
    key: 's2',
    title: 'Community Powered 🤙',
    subtitle: '',
    body: 'Share reports and help the community stay informed',
  },
  {
    key: 's3',
    title: 'Your Local Outdoor Guide 🗺️',
    subtitle: '',
    body: 'Latest surf conditions, trail hazards, NOAA alerts and more',
  },
];

interface Props {
  onComplete: () => void;
}

export default function OnboardingScreen({ onComplete }: Props) {
  const { width } = useWindowDimensions();
  const flatListRef = useRef<FlatList<Slide>>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  async function finish() {
    try {
      await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
    } catch (e) {
      // If the flag can't be persisted, the user may see onboarding again next
      // launch — but they must still be able to proceed into the app now.
      if (__DEV__) console.warn('[OnboardingScreen] Failed to persist onboarding flag', e);
    } finally {
      onComplete();
    }
  }

  function skip() {
    finish();
  }

  function next() {
    if (currentIndex < SLIDES.length - 1) {
      flatListRef.current?.scrollToIndex({ index: currentIndex + 1, animated: true });
      setCurrentIndex(currentIndex + 1);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />

      {currentIndex < SLIDES.length - 1 && (
        <TouchableOpacity style={styles.skipBtn} onPress={skip} activeOpacity={0.8}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      )}

      <FlatList
        ref={flatListRef}
        data={SLIDES}
        keyExtractor={item => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={false}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        renderItem={({ item, index }) => (
          <View style={[styles.slide, { width }]}>
            {index === 0 ? (
              <View style={styles.logoWrap}>
                <View style={styles.logoIcon}>
                  <Text style={styles.logoWave}>🌊</Text>
                </View>
                <Text style={styles.logoText}>{item.title}</Text>
                <Text style={styles.tagline}>{item.subtitle}</Text>
                <Text style={styles.body}>{item.body}</Text>
              </View>
            ) : (
              <View style={styles.contentWrap}>
                <Text style={styles.slideTitle}>{item.title}</Text>
                <Text style={styles.body}>{item.body}</Text>
              </View>
            )}
          </View>
        )}
        onMomentumScrollEnd={e => {
          const page = Math.round(e.nativeEvent.contentOffset.x / width);
          setCurrentIndex(page);
        }}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View key={i} style={[styles.dot, i === currentIndex && styles.dotActive]} />
          ))}
        </View>

        {currentIndex < SLIDES.length - 1 ? (
          <TouchableOpacity style={styles.nextBtn} onPress={next} activeOpacity={0.85}>
            <Text style={styles.nextBtnText}>Next →</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.startBtn} onPress={finish} activeOpacity={0.85}>
            <Text style={styles.startBtnText}>Get Started</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#0a1628',
  },
  skipBtn: {
    position: 'absolute',
    top: 56,
    right: 24,
    zIndex: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  skipText: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 13,
    fontFamily: 'DMSans_500Medium',
  },
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  logoWrap: {
    alignItems: 'center',
    gap: 10,
  },
  logoIcon: {
    width: 96,
    height: 96,
    borderRadius: 28,
    backgroundColor: '#0f2a48',
    borderWidth: 1.5,
    borderColor: '#1e3f60',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#22c896',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  logoWave: {
    fontSize: 44,
  },
  logoText: {
    color: '#22c896',
    fontSize: 26,
    fontFamily: 'Syne_800ExtraBold',
    letterSpacing: 2,
  },
  tagline: {
    color: '#f0f4f8',
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    textAlign: 'center',
    marginTop: 4,
  },
  contentWrap: {
    alignItems: 'center',
    gap: 16,
  },
  slideTitle: {
    color: '#f0f4f8',
    fontSize: 26,
    fontFamily: 'Syne_700Bold',
    textAlign: 'center',
  },
  body: {
    color: '#8899aa',
    fontSize: 16,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    lineHeight: 24,
    marginTop: 8,
  },
  footer: {
    paddingHorizontal: 32,
    paddingBottom: 40,
    gap: 28,
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#1e3050',
  },
  dotActive: {
    width: 22,
    borderRadius: 4,
    backgroundColor: '#1a9e75',
  },
  nextBtn: {
    width: '100%',
    backgroundColor: '#152340',
    borderRadius: 16,
    paddingVertical: 17,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e3050',
  },
  nextBtnText: {
    color: '#f0f4f8',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
  startBtn: {
    width: '100%',
    backgroundColor: '#1a9e75',
    borderRadius: 16,
    paddingVertical: 17,
    alignItems: 'center',
    shadowColor: '#1a9e75',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  startBtnText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.3,
  },
});
