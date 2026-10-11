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
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';
import { HAZARD_EXPIRY_HOURS } from '../utils/reportExpiry';

export interface DropReportData {
  hazardKey: string;
  emoji: string;
  label: string;
  note: string;
}

type SubmitStatus = 'idle' | 'submitting' | 'success' | 'failure';

interface DropReportModalProps {
  visible: boolean;
  spotName?: string;
  onClose: () => void;
  onSubmit: (data: DropReportData) => Promise<{ success: boolean; error?: string }>;
  onDismiss?: () => void;
}

const DEFAULT_FAILURE_MESSAGE = "Check your connection and try again. Your selection and note are still here.";

interface HazardPickerItem {
  key: string;
  emoji: string;
  label: string;
}

const HAZARD_PICKER: HazardPickerItem[] = [
  { key: 'shark',        emoji: '🦈', label: 'Shark' },
  { key: 'rip_current',  emoji: '🌀', label: 'Rip Current' },
  { key: 'jellyfish',    emoji: '🪼', label: 'Jellyfish' },
  { key: 'water_quality',emoji: '🦠', label: 'Water Quality' },
  { key: 'beach_closed', emoji: '🚫', label: 'Closed' },
  { key: 'beach_patrol', emoji: '⚠️', label: 'Patrol' },
  { key: 'choppy',       emoji: '🌬️', label: 'Choppy' },
  { key: 'fire_risk',    emoji: '🔥', label: 'Fire Risk' },
  { key: 'deer_ticks',   emoji: '🦌', label: 'Deer Ticks' },
  { key: 'snake',        emoji: '🐍', label: 'Snake' },
  { key: 'wet_trail',    emoji: '🌧️', label: 'Wet Trail' },
  { key: 'icy_path',     emoji: '🧊', label: 'Icy Path' },
  { key: 'lightning',    emoji: '⚡', label: 'Lightning' },
  { key: 'crowded',      emoji: '👥', label: 'Crowded' },
  { key: 'parking_full', emoji: '🅿️', label: 'Parking Full' },
  { key: 'general',      emoji: '📍', label: 'General Note' },
];

export default function DropReportModal({
  visible,
  spotName,
  onClose,
  onSubmit,
  onDismiss,
}: DropReportModalProps) {
  const [selected, setSelected] = useState<HazardPickerItem | null>(null);
  const [note, setNote] = useState('');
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

  // Fresh open should never resume a stale success/failure screen from a
  // previous report at a different spot.
  useEffect(() => {
    if (visible) {
      setStatus('idle');
      setErrorMsg('');
    }
  }, [visible]);

  function handleClose() {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setSelected(null);
    setNote('');
    setStatus('idle');
    setErrorMsg('');
    onClose();
  }

  async function handleSubmit() {
    if (!selected || status === 'submitting') return;
    setStatus('submitting');
    let result: { success: boolean; error?: string } = { success: false };
    try {
      result = await onSubmit({ hazardKey: selected.key, emoji: selected.emoji, label: selected.label, note: note.trim() });
    } catch {
      result = { success: false };
    }
    if (!isMountedRef.current) return;
    if (result.success) {
      setStatus('success');
      successTimerRef.current = setTimeout(() => {
        if (!isMountedRef.current) return;
        setSelected(null);
        setNote('');
        setStatus('idle');
        onClose();
      }, 2800);
    } else {
      // Keep the selected hazard and note intact so the user can retry
      // without re-entering anything. Do not auto-close on failure.
      setErrorMsg(result.error || DEFAULT_FAILURE_MESSAGE);
      setStatus('failure');
    }
  }

  const expiryHours = selected ? (HAZARD_EXPIRY_HOURS[selected.key] ?? 4) : null;
  const isSubmitting = status === 'submitting';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose} onDismiss={onDismiss}>
      <Pressable
        style={styles.overlay}
        onPress={status === 'idle' || status === 'failure' ? handleClose : undefined}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheet}
        >
          <Pressable onPress={() => {}}>
            <View style={styles.handle} />

            {status === 'success' ? (
              <View style={styles.confirmContainer}>
                <Text style={styles.confirmEmoji}>✅</Text>
                <Text style={styles.confirmTitle}>
                  Report live for {expiryHours}h
                </Text>
                <Text style={styles.confirmSub}>
                  It may take a few seconds to appear on the map 🤙
                </Text>
                <View style={styles.sourcePill}>
                  <Text style={styles.sourcePillText}>👤 Your report is live · Community sourced</Text>
                </View>
              </View>
            ) : status === 'failure' ? (
              <View style={styles.confirmContainer}>
                <Text style={styles.confirmEmoji}>⚠️</Text>
                <Text style={styles.confirmTitle}>Couldn't submit your report</Text>
                <Text style={styles.confirmSub}>
                  {errorMsg || DEFAULT_FAILURE_MESSAGE}
                </Text>
                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={handleClose}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel report"
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleSubmit}
                    accessibilityRole="button"
                    accessibilityLabel="Retry submitting report"
                  >
                    <Text style={styles.submitText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                <Text style={styles.title}>Drop a Report</Text>
                {spotName && (
                  <Text style={styles.spotLabel}>Reporting at: {spotName}</Text>
                )}

                <Text style={styles.sectionLabel}>Select hazard type</Text>
                <ScrollView
                  style={styles.gridScroll}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                  <View style={styles.grid}>
                    {HAZARD_PICKER.map((item) => {
                      const isSelected = selected?.key === item.key;
                      return (
                        <TouchableOpacity
                          key={item.key}
                          style={[styles.gridItem, isSelected && styles.gridItemSelected]}
                          onPress={() => setSelected(item)}
                          activeOpacity={0.75}
                          disabled={isSubmitting}
                          accessibilityRole="button"
                          accessibilityLabel={item.label}
                          accessibilityState={{ selected: isSelected, disabled: isSubmitting }}
                        >
                          <Text style={styles.gridEmoji}>{item.emoji}</Text>
                          <Text style={[styles.gridLabel, isSelected && styles.gridLabelSelected]}>
                            {item.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <TextInput
                  style={styles.noteInput}
                  placeholder="Add a note (optional)"
                  placeholderTextColor={colors.textMuted}
                  value={note}
                  onChangeText={(t) => setNote(t.slice(0, 100))}
                  maxLength={100}
                  editable={!isSubmitting}
                  accessibilityLabel="Report note"
                  accessibilityHint="Optional details about this hazard"
                />

                {selected && (
                  <Text style={styles.reportingLabel}>
                    Reporting: {selected.emoji} {selected.label}
                  </Text>
                )}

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
                      <Text style={styles.submitText}>Drop Report</Text>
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
    marginBottom: 4,
  },
  spotLabel: {
    color: colors.accent,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 16,
  },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 10,
  },
  gridScroll: {
    maxHeight: 220,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gridItem: {
    width: '22%',
    aspectRatio: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  gridItemSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
    transform: [{ scale: 1.06 }],
  },
  gridEmoji: {
    fontSize: 22,
    marginBottom: 3,
  },
  gridLabel: {
    color: colors.textMuted,
    fontSize: 8.5,
    fontFamily: 'DMSans_500Medium',
    textAlign: 'center',
  },
  gridLabelSelected: {
    color: colors.accentLight,
  },
  noteInput: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  reportingLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    marginBottom: 14,
    textAlign: 'center',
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
  confirmContainer: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  confirmEmoji: {
    fontSize: 48,
  },
  confirmTitle: {
    color: colors.text,
    fontSize: 18,
    fontFamily: 'Syne_700Bold',
    textAlign: 'center',
  },
  confirmSub: {
    color: colors.textSecondary,
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
  sourcePill: {
    marginTop: 8,
    backgroundColor: colors.accentMuted,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  sourcePillText: {
    color: colors.accentLight,
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
  },
});
