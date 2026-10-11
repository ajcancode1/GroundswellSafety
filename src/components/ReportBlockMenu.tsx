import React, { useState } from 'react';
import { Alert, StyleProp, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { blockUser, reportContent, ReportedContentType, ReportReason } from '../lib/moderation';
import ReportContentModal from './ReportContentModal';

interface Props {
  // Author of the content being viewed, if known. Omit/null for anonymous,
  // session-only content — Report is still offered, Block is not (there's no
  // account to block).
  authorUserId?: string | null;
  // Caller-computed: true when the signed-in/session user is the author of
  // this content. The menu renders nothing in that case — you can't report or
  // block your own content.
  isOwnContent: boolean;
  contentType: ReportedContentType;
  contentId: string;
  style?: StyleProp<ViewStyle>;
}

export default function ReportBlockMenu({ authorUserId, isOwnContent, contentType, contentId, style }: Props) {
  const { user, refreshBlockedUsers } = useAuth();
  const [reportModalVisible, setReportModalVisible] = useState(false);

  if (isOwnContent) return null;

  function requireSignIn(): boolean {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to report content or block users.');
      return true;
    }
    return false;
  }

  function handleReportPress() {
    if (requireSignIn()) return;
    setReportModalVisible(true);
  }

  function handleBlockPress() {
    if (requireSignIn()) return;
    if (!authorUserId) return;
    Alert.alert(
      'Block this user?',
      "You won't see their chat messages, posts, or reports anymore. They will not be notified.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: doBlock },
      ],
    );
  }

  async function doBlock() {
    if (!user || !authorUserId) return;
    const result = await blockUser(user.id, authorUserId);
    if (result.success) {
      await refreshBlockedUsers();
      Alert.alert('User Blocked', 'You will no longer see content from this user.');
    } else {
      Alert.alert('Could Not Block User', result.error ?? 'Please try again.');
    }
  }

  function openMenu() {
    const buttons: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Report Content', onPress: handleReportPress },
    ];
    if (authorUserId) {
      buttons.push({ text: 'Block User', style: 'destructive', onPress: handleBlockPress });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Content Options', undefined, buttons);
  }

  async function handleReportSubmit(reason: ReportReason): Promise<{ success: boolean; error?: string }> {
    if (!user) return { success: false, error: 'Please sign in to report content.' };
    return reportContent({
      reporterId: user.id,
      reportedUserId: authorUserId ?? null,
      contentType,
      contentId,
      reason,
    });
  }

  return (
    <>
      <TouchableOpacity
        onPress={openMenu}
        style={[styles.btn, style]}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel="Report or block"
      >
        <Text style={styles.btnText}>⋯</Text>
      </TouchableOpacity>
      <ReportContentModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        onSubmit={handleReportSubmit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    minWidth: 24,
    minHeight: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    color: colors.textMuted,
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    lineHeight: 16,
  },
});
