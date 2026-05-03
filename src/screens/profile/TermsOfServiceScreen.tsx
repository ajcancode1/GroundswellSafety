import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { colors } from '../../theme/colors';
import { ProfileNavigation } from '../../types/navigation';

interface Props {
  navigation: ProfileNavigation;
}

export default function TermsOfServiceScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Terms of Service</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.updated}>Last updated: April 2025</Text>

        <Text style={styles.heading}>1. Acceptance of Terms</Text>
        <Text style={styles.body}>
          By accessing or using Groundswell, you agree to be bound by these Terms of Service.
          If you do not agree to these terms, please do not use the app.
        </Text>

        <Text style={styles.heading}>2. Use of the App</Text>
        <Text style={styles.body}>
          Groundswell is provided for personal, non-commercial use. You agree to use the app
          responsibly and in accordance with all applicable laws. You may not use the app
          for any unlawful purpose or in any manner that could damage or impair the service.
        </Text>

        <Text style={styles.heading}>3. User Reports</Text>
        <Text style={styles.body}>
          When you submit condition reports or other content through Groundswell, you grant
          us a non-exclusive, royalty-free license to use, display, and distribute that content
          within the app. You are responsible for the accuracy of any reports you submit.
        </Text>

        <Text style={styles.heading}>4. Disclaimer of Warranties</Text>
        <Text style={styles.body}>
          Groundswell is provided "as is" without any warranties, express or implied.
          Surf and trail condition data is provided for informational purposes only.
          Always exercise personal judgment and follow all safety guidelines when engaging
          in outdoor activities. Conditions can change rapidly — never rely solely on
          app data for safety decisions.
        </Text>

        <Text style={styles.heading}>5. Limitation of Liability</Text>
        <Text style={styles.body}>
          To the fullest extent permitted by law, Groundswell and its developers shall not
          be liable for any indirect, incidental, or consequential damages arising from your
          use of the app or reliance on any information provided.
        </Text>

        <Text style={styles.heading}>6. Changes to Terms</Text>
        <Text style={styles.body}>
          We reserve the right to update these Terms of Service at any time. Continued use
          of the app after changes constitutes your acceptance of the new terms.
        </Text>

        <Text style={styles.heading}>7. Contact</Text>
        <Text style={styles.body}>
          For questions about these terms, please contact us through the app's Report a Bug
          feature or via our social media channels.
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
  content: { padding: 20 },
  updated: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 20,
  },
  heading: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    marginTop: 20,
    marginBottom: 8,
  },
  body: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 22,
  },
});
