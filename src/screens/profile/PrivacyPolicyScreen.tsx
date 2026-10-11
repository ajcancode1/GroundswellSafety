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

export default function PrivacyPolicyScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Privacy Policy</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.updated}>Last updated: July 2026</Text>

        <Text style={styles.heading}>1. Information We Collect</Text>
        <Text style={styles.body}>
          Groundswell may collect location data when you use the app to show nearby surf and
          trail conditions. Location data is used only within the app and is not stored on
          our servers without your consent.
        </Text>
        <Text style={[styles.body, { marginTop: 8 }]}>
          When you submit reports, we collect the content of the report along with an
          approximate timestamp. We do not collect personally identifiable information
          unless you choose to create an account.
        </Text>
        <Text style={[styles.body, { marginTop: 8 }]}>
          Groundswell uses Supabase for authentication and to store application data
          (accounts, reports, saved spots, hypes, and local chat messages).
        </Text>

        <Text style={styles.heading}>2. How We Use Your Information</Text>
        <Text style={styles.body}>
          Information you provide is used to display community reports, improve app
          functionality, and provide accurate local conditions. We do not sell your
          personal information to third parties.
        </Text>

        <Text style={styles.heading}>3. Location Data</Text>
        <Text style={styles.body}>
          Location access is used to show your position on the map and find conditions
          near you. You can disable location access at any time through your device settings.
          The app remains functional without location access.
        </Text>

        <Text style={styles.heading}>4. Data Retention &amp; Account Deletion</Text>
        <Text style={styles.body}>
          User-submitted reports are retained to provide community condition data. If you
          have an account, you can permanently delete it at any time from Profile → Delete
          Account. Deleting your account removes your profile and associated
          user-generated content — reports, saved spots, hypes, and local chat messages —
          except where we are subject to a clearly documented legal retention requirement.
          This action cannot be undone.
        </Text>

        <Text style={styles.heading}>5. Third-Party Services</Text>
        <Text style={styles.body}>
          Groundswell uses mapping services (Google Maps) and may use analytics services
          to improve the app experience. These services have their own privacy policies
          which we encourage you to review.
        </Text>

        <Text style={styles.heading}>6. Children's Privacy</Text>
        <Text style={styles.body}>
          Groundswell is not directed to children under 13. We do not knowingly collect
          personal information from children.
        </Text>

        <Text style={styles.heading}>7. Contact</Text>
        <Text style={styles.body}>
          For privacy-related questions, support, or account requests, contact us at{' '}
          groundswellapp@gmail.com.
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
