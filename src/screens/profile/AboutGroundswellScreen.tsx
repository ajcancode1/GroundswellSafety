import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Linking,
} from 'react-native';
import { colors } from '../../theme/colors';
import { ProfileNavigation } from '../../types/navigation';

interface Props {
  navigation: ProfileNavigation;
}

export default function AboutGroundswellScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoSection}>
          <Text style={styles.logoEmoji}>🌊</Text>
          <Text style={styles.appName}>GROUNDSWELL</Text>
          <Text style={styles.tagline}>Know Before You Go</Text>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>Version 1.0.0</Text>
          </View>
        </View>

        <View style={styles.descCard}>
          <Text style={styles.descText}>
            Groundswell helps people make more informed decisions before visiting Long Island
            beaches and trails. It brings together official weather and hazard information,
            clearly labeled condition estimates, and recent community reports in one place.
          </Text>
          <Text style={[styles.descText, { marginTop: 12 }]}>
            Conditions can change quickly. Always check posted signs and follow guidance from
            lifeguards, park staff, the National Weather Service, and local authorities.
            Community reports are user-submitted and should be treated as supplemental
            information, not official safety guidance.
          </Text>
        </View>

        <Text style={styles.sectionLabel}>Follow Us</Text>
        <View style={styles.socialRow}>
          <TouchableOpacity
            style={styles.socialBtn}
            onPress={() => Linking.openURL('https://instagram.com/groundswell.app')}
            activeOpacity={0.7}
          >
            <Text style={styles.socialEmoji}>📸</Text>
            <Text style={styles.socialLabel}>Instagram</Text>
            <Text style={styles.socialHandle}>@groundswell.app</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.socialBtn}
            onPress={() => Linking.openURL('https://tiktok.com/@groundswellapp')}
            activeOpacity={0.7}
          >
            <Text style={styles.socialEmoji}>🎵</Text>
            <Text style={styles.socialLabel}>TikTok</Text>
            <Text style={styles.socialHandle}>@groundswellapp</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>
          Made with 🤙 on Long Island, NY
        </Text>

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
  content: { padding: 24 },
  logoSection: {
    alignItems: 'center',
    paddingVertical: 32,
    marginBottom: 24,
    backgroundColor: colors.backgroundCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoEmoji: { fontSize: 56, marginBottom: 12 },
  appName: {
    color: colors.accentLight,
    fontSize: 22,
    fontFamily: 'Syne_800ExtraBold',
    letterSpacing: 3,
    marginBottom: 6,
  },
  tagline: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    letterSpacing: 0.5,
    marginBottom: 16,
  },
  versionBadge: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  versionText: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
  },
  descCard: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 24,
  },
  descText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 22,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  socialRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  socialBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 18,
    backgroundColor: colors.backgroundCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  socialEmoji: { fontSize: 28, marginBottom: 6 },
  socialLabel: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginBottom: 2,
  },
  socialHandle: {
    color: colors.accentLight,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  footer: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
});
