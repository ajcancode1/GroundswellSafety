import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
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

type EmojiChoice = '🏄' | '🥾' | '🤙';

const EMOJI_OPTIONS: { emoji: EmojiChoice; label: string }[] = [
  { emoji: '🏄', label: 'Surfer' },
  { emoji: '🥾', label: 'Hiker' },
  { emoji: '🤙', label: 'Both' },
];

export default function EditProfileScreen({ navigation }: Props) {
  const [displayName, setDisplayName] = useState('');
  const [location, setLocation] = useState('Long Island, NY');
  const [bio, setBio] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState<EmojiChoice>('🏄');

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Profile</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarEmoji}>{selectedEmoji}</Text>
          </View>
        </View>

        <Text style={styles.sectionLabel}>Profile Emoji</Text>
        <View style={styles.emojiRow}>
          {EMOJI_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.emoji}
              style={[styles.emojiOption, selectedEmoji === opt.emoji && styles.emojiOptionActive]}
              onPress={() => setSelectedEmoji(opt.emoji)}
              activeOpacity={0.7}
            >
              <Text style={styles.emojiOptionEmoji}>{opt.emoji}</Text>
              <Text style={[styles.emojiOptionLabel, selectedEmoji === opt.emoji && styles.emojiOptionLabelActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionLabel}>Display Name</Text>
        <TextInput
          style={styles.input}
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Your name"
          placeholderTextColor={colors.textMuted}
          returnKeyType="next"
        />

        <Text style={styles.sectionLabel}>Location</Text>
        <TextInput
          style={styles.input}
          value={location}
          onChangeText={setLocation}
          placeholder="City, State"
          placeholderTextColor={colors.textMuted}
          returnKeyType="next"
        />

        <Text style={styles.sectionLabel}>Bio</Text>
        <TextInput
          style={[styles.input, styles.bioInput]}
          value={bio}
          onChangeText={setBio}
          placeholder="Tell the crew about yourself…"
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          returnKeyType="done"
        />

        <TouchableOpacity style={styles.saveBtn} activeOpacity={0.85}>
          <Text style={styles.saveBtnText}>Save Changes</Text>
        </TouchableOpacity>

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
  avatarRow: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.backgroundElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.accent,
  },
  avatarEmoji: { fontSize: 36 },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 4,
  },
  emojiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  emojiOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.backgroundCard,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  emojiOptionActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
  },
  emojiOptionEmoji: { fontSize: 26, marginBottom: 6 },
  emojiOptionLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
  },
  emojiOptionLabelActive: { color: colors.accentLight },
  input: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  bioInput: {
    height: 110,
    paddingTop: 12,
  },
  saveBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  saveBtnText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
  },
});
