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

const SUPPORT_EMAIL = 'groundswellapp@gmail.com';

const NOT_ALLOWED = [
  'Threats or harassment',
  'Hate speech',
  'Dangerous misinformation',
  'Spam',
  'Impersonation',
  'Sexually explicit material',
  'Illegal content',
];

export default function CommunityGuidelinesScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Community Guidelines</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.intro}>
            Groundswell is a community of surfers, hikers, and outdoor enthusiasts sharing
            real conditions on Long Island. To keep it useful and safe for everyone, the
            following is not allowed anywhere in the app — chat messages, community posts,
            or crowd-sourced reports:
          </Text>
        </View>

        <View style={styles.card}>
          {NOT_ALLOWED.map((item) => (
            <View key={item} style={styles.ruleRow}>
              <Text style={styles.ruleBullet}>🚫</Text>
              <Text style={styles.ruleText}>{item}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Reporting & Blocking</Text>
          <Text style={styles.bodyText}>
            You can report any chat message, post, or report you believe breaks these rules,
            and block any user directly — from the content itself. Blocking immediately hides
            that user's chat messages, posts, and reports from your view.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Enforcement</Text>
          <Text style={styles.bodyText}>
            Groundswell may remove content or accounts that violate these guidelines at any
            time, without prior notice.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Safety Concerns</Text>
          <Text style={styles.bodyText}>
            If you have a safety concern that needs our attention, email us directly:
          </Text>
          <TouchableOpacity
            onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            activeOpacity={0.7}
          >
            <Text style={styles.emailLink}>{SUPPORT_EMAIL}</Text>
          </TouchableOpacity>
        </View>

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
  card: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  intro: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 21,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  ruleBullet: {
    fontSize: 14,
    marginRight: 10,
  },
  ruleText: {
    color: colors.text,
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
    flex: 1,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'Syne_700Bold',
    marginBottom: 8,
  },
  bodyText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 21,
  },
  emailLink: {
    color: colors.accentLight,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    marginTop: 8,
  },
});
