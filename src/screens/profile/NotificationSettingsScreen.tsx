import React, { useState } from 'react';
import {
  View,
  Text,
  Switch,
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

interface NotifSetting {
  key: string;
  emoji: string;
  label: string;
  description: string;
}

const SETTINGS: NotifSetting[] = [
  {
    key: 'shark',
    emoji: '🦈',
    label: 'Shark Alerts',
    description: 'Get notified of shark sightings near surf spots',
  },
  {
    key: 'rip',
    emoji: '🌊',
    label: 'Rip Current Warnings',
    description: 'Dangerous rip current conditions at your saved spots',
  },
  {
    key: 'trail',
    emoji: '⚠️',
    label: 'Trail Closures',
    description: 'Trail closures and hazard updates from NY State Parks',
  },
  {
    key: 'tick',
    emoji: '🦌',
    label: 'Tick Advisories',
    description: 'High deer tick activity alerts for hiking areas',
  },
  {
    key: 'hype',
    emoji: '🤙',
    label: 'Spot Hype Notifications',
    description: "Get notified when a spot you've saved is getting hyped",
  },
];

export default function NotificationSettingsScreen({ navigation }: Props) {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({
    shark: true,
    rip: true,
    trail: true,
    tick: false,
    hype: true,
  });

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionLabel}>Alert Settings</Text>

        {SETTINGS.map((setting) => (
          <View key={setting.key} style={styles.row}>
            <Text style={styles.rowEmoji}>{setting.emoji}</Text>
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>{setting.label}</Text>
              <Text style={styles.rowDesc}>{setting.description}</Text>
            </View>
            <Switch
              value={enabled[setting.key]}
              onValueChange={(val) =>
                setEnabled((prev) => ({ ...prev, [setting.key]: val }))
              }
              trackColor={{ false: colors.backgroundElevated, true: colors.accent }}
              thumbColor={enabled[setting.key] ? colors.accentLight : colors.textMuted}
              ios_backgroundColor={colors.backgroundElevated}
            />
          </View>
        ))}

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
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
  },
  rowEmoji: {
    fontSize: 22,
    marginRight: 14,
  },
  rowBody: {
    flex: 1,
    marginRight: 12,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 2,
  },
  rowDesc: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
});
