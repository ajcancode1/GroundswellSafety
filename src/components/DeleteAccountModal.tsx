import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';

type DeleteStatus = 'idle' | 'confirming' | 'deleting' | 'success' | 'failure';

interface Props {
  visible: boolean;
  onClose: () => void;
  onConfirmDelete: () => Promise<{ success: boolean; error?: string }>;
  onDeleted: () => void;
}

const CONFIRM_WORD = 'DELETE';

export default function DeleteAccountModal({ visible, onClose, onConfirmDelete, onDeleted }: Props) {
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<DeleteStatus>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const isMountedRef = useRef(true);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
        successTimerRef.current = null;
      }
    };
  }, []);

  // Fresh open should never resume a stale success/failure screen or leftover
  // typed confirmation from a previous attempt.
  useEffect(() => {
    if (visible) {
      setInput('');
      setStatus('idle');
      setErrorMsg('');
    }
  }, [visible]);

  function handleChangeInput(text: string) {
    setInput(text);
    if (status === 'idle' || status === 'confirming') {
      setStatus(text.trim() === CONFIRM_WORD ? 'confirming' : 'idle');
    }
  }

  function handleClose() {
    if (status === 'deleting') return;
    setInput('');
    setStatus('idle');
    setErrorMsg('');
    onClose();
  }

  async function handleDelete() {
    if (status !== 'confirming') return;
    setStatus('deleting');
    let result: { success: boolean; error?: string };
    try {
      result = await onConfirmDelete();
    } catch {
      result = { success: false, error: "We couldn't delete your account. Please try again." };
    }
    if (!isMountedRef.current) return;
    if (result.success) {
      setStatus('success');
      successTimerRef.current = setTimeout(() => {
        if (!isMountedRef.current) return;
        onDeleted();
      }, 1800);
    } else {
      setErrorMsg(result.error || "We couldn't delete your account. Please try again.");
      setStatus('failure');
    }
  }

  const canDelete = status === 'confirming';
  const isBusy = status === 'deleting';
  const overlayClosable = status === 'idle' || status === 'confirming' || status === 'failure';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.overlay} onPress={overlayClosable ? handleClose : undefined}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheet}
        >
          <Pressable onPress={() => {}}>
            <View style={styles.handle} />

            {status === 'success' ? (
              <View style={styles.centerBlock}>
                <Text style={styles.emoji}>✅</Text>
                <Text style={styles.title}>Account Deleted</Text>
                <Text style={styles.sub}>
                  Your account and associated data have been removed. You're back in guest mode.
                </Text>
              </View>
            ) : (
              <>
                <Text style={styles.title}>Delete Account</Text>
                <Text style={styles.warning}>
                  This permanently deletes your account. Your profile and user-generated content —
                  reports, saved spots, hypes, and local chat messages — will be removed according
                  to our deletion policy. This cannot be undone.
                </Text>

                <Text style={styles.inputLabel}>Type DELETE to confirm</Text>
                <TextInput
                  style={styles.input}
                  value={input}
                  onChangeText={handleChangeInput}
                  placeholder="DELETE"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isBusy}
                  accessibilityLabel="Type DELETE to confirm account deletion"
                  accessibilityHint="Enter the word DELETE exactly to enable the delete button"
                />

                {status === 'failure' && (
                  <Text style={styles.errorText}>{errorMsg}</Text>
                )}

                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={handleClose}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel account deletion"
                    accessibilityState={{ disabled: isBusy }}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.deleteBtn, !canDelete && styles.deleteBtnDisabled]}
                    onPress={handleDelete}
                    disabled={!canDelete}
                    accessibilityRole="button"
                    accessibilityLabel="Permanently delete my account"
                    accessibilityState={{ disabled: !canDelete, busy: isBusy }}
                  >
                    {isBusy ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.deleteText}>Delete Account</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.backgroundCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: '90%',
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontFamily: 'Syne_700Bold',
    marginBottom: 10,
  },
  warning: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 20,
    marginBottom: 18,
  },
  inputLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: 'DMSans_700Bold',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  errorText: {
    color: '#e03b2f',
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
  },
  deleteBtn: {
    flex: 2,
    backgroundColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e03b2f',
  },
  deleteBtnDisabled: {
    opacity: 0.4,
  },
  deleteText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
  },
  centerBlock: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  emoji: {
    fontSize: 48,
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
});
