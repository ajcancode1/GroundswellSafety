import React from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { ProfileNavigation } from '../types/navigation';

interface Props {
  navigation: ProfileNavigation;
  onContinue: () => void;
}

export default function AuthSuccessScreen({ onContinue }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <Text style={styles.icon}>✓</Text>
        <Text style={styles.title}>Account Created</Text>
        <Text style={styles.body}>You are signed in and ready to use Groundswell.</Text>

        <TouchableOpacity style={styles.button} onPress={onContinue} activeOpacity={0.85}>
          <Text style={styles.buttonText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 24 },
  card: {
    backgroundColor: colors.backgroundCard,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  icon: { color: colors.accent, fontSize: 44, fontFamily: 'DMSans_700Bold' },
  title: { color: colors.text, fontSize: 22, fontFamily: 'Syne_700Bold', marginTop: 12 },
  body: { color: colors.textSecondary, fontSize: 14, fontFamily: 'DMSans_400Regular', textAlign: 'center', marginTop: 8 },
  button: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 24, marginTop: 22 },
  buttonText: { color: '#fff', fontSize: 16, fontFamily: 'DMSans_700Bold' },
});
