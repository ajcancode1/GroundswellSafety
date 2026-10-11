import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';
import { REPORT_REASONS, ReportReason } from '../lib/moderation';

type SubmitStatus = 'idle' | 'submitting' | 'success' | 'failure';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: ReportReason) => Promise<{ success: boolean; error?: string }>;
}

export default function ReportContentModal({ visible, onClose, onSubmit }: Props) {
  const [selected, setSelected] = useState<ReportReason | null>(null);
  const [status, setStatus] = useState<SubmitStatus>('idle');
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
  // selection from a previous report.
  useEffect(() => {
    if (visible) {
      setSelected(null);
      setStatus('idle');
      setErrorMsg('');
    }
  }, [visible]);

  function handleClose() {
    if (status === 'submitting') return;
    setSelected(null);
    setStatus('idle');
    setErrorMsg('');
    onClose();
  }

  async function handleSubmit() {
    if (!selected || status === 'submitting') return;
    setStatus('submitting');
    let result: { success: boolean; error?: string };
    try {
      result = await onSubmit(selected);
    } catch {
      result = { success: false, error: "Couldn't submit your report. Please try again." };
    }
    if (!isMountedRef.current) return;
    if (result.success) {
      setStatus('success');
      successTimerRef.current = setTimeout(() => {
        if (!isMountedRef.current) return;
        setSelected(null);
        setStatus('idle');
        onClose();
      }, 1800);
    } else {
      setErrorMsg(result.error || "Couldn't submit your report. Please try again.");
      setStatus('failure');
    }
  }

  const isSubmitting = status === 'submitting';
  const overlayClosable = status === 'idle' || status === 'failure';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.overlay} onPress={overlayClosable ? handleClose : undefined}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          {status === 'success' ? (
            <View style={styles.centerBlock}>
              <Text style={styles.emoji}>✅</Text>
              <Text style={styles.title}>Report Submitted</Text>
              <Text style={styles.sub}>Thanks — our team will review this content.</Text>
            </View>
          ) : (
            <>
              <Text style={styles.title}>Report Content</Text>
              <Text style={styles.helper}>Why are you reporting this?</Text>

              <View style={styles.reasonList}>
                {REPORT_REASONS.map((r) => {
                  const isSelected = selected === r.key;
                  return (
                    <TouchableOpacity
                      key={r.key}
                      style={[styles.reasonRow, isSelected && styles.reasonRowActive]}
                      onPress={() => setSelected(r.key)}
                      disabled={isSubmitting}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={r.label}
                      accessibilityState={{ selected: isSelected, disabled: isSubmitting }}
                    >
                      <Text style={[styles.reasonText, isSelected && styles.reasonTextActive]}>{r.label}</Text>
                      {isSelected && <Text style={styles.reasonCheck}>✓</Text>}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {status === 'failure' && <Text style={styles.errorText}>{errorMsg}</Text>}

              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={handleClose}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel report"
                  accessibilityState={{ disabled: isSubmitting }}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, (!selected || isSubmitting) && styles.submitBtnDisabled]}
                  onPress={handleSubmit}
                  disabled={!selected || isSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel="Submit report"
                  accessibilityState={{ disabled: !selected || isSubmitting, busy: isSubmitting }}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.submitText}>Submit Report</Text>
                  )}
                </TouchableOpacity>
              </View>
            </>
          )}
        </Pressable>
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
    marginBottom: 4,
  },
  helper: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 14,
  },
  reasonList: {
    gap: 8,
    marginBottom: 14,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  reasonRowActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
  },
  reasonText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
  },
  reasonTextActive: {
    color: colors.accentLight,
  },
  reasonCheck: {
    color: colors.accentLight,
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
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
  submitBtn: {
    flex: 2,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.4,
  },
  submitText: {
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
