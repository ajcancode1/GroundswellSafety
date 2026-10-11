import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Modal,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { getBeachChatMessages, sendBeachChatMessage, BeachChatMessage } from '../lib/supabaseService';
import { formatElapsed } from '../lib/liveData';
import ReportBlockMenu from './ReportBlockMenu';
import { ANONYMOUS_PUBLIC_NAME, getSafePublicName } from '../lib/publicIdentity';

interface BeachLocalChatProps {
  spotId: string;
  spotName: string;
  // Optional label overrides so this same component/storage can present as
  // trail-appropriate copy (e.g. "Trail Local Chat") without duplicating the
  // implementation. Defaults preserve the original beach-hub wording exactly.
  title?: string;
  helperText?: string;
}

const MAX_MESSAGE_LENGTH = 180;
const SEND_COOLDOWN_MS = 7000;
const VISIBLE_MESSAGE_LIMIT = 25;
const PREVIEW_MESSAGE_COUNT = 2;

type ChatStatus = 'loading' | 'ready' | 'error';

export default function BeachLocalChat({
  spotId,
  spotName,
  title = 'Local Chat',
  helperText = 'Share quick beach updates. Always follow lifeguards and posted signs.',
}: BeachLocalChatProps) {
  const { user, profile, blockedUserIds } = useAuth();

  const [messages, setMessages] = useState<BeachChatMessage[]>([]);
  const [status, setStatus] = useState<ChatStatus>('loading');
  const [chatOpen, setChatOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const lastSentAtRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadSeqRef = useRef(0);

  const loadMessages = useCallback(async () => {
    if (!spotId) return;
    const seq = ++loadSeqRef.current;
    setStatus('loading');
    try {
      const data = await getBeachChatMessages(spotId, VISIBLE_MESSAGE_LIMIT);
      if (loadSeqRef.current !== seq) return; // a newer load (or beach switch) superseded this one
      const visible = data.filter((m) => !m.user_id || !blockedUserIds.has(m.user_id));
      setMessages(visible);
      setStatus('ready');
    } catch {
      // getBeachChatMessages already fails soft and resolves with [] — this is
      // a last-resort guard so an unexpected error here can never crash the hub.
      if (loadSeqRef.current !== seq) return;
      setMessages([]);
      setStatus('error');
    }
  }, [spotId, blockedUserIds]);

  useEffect(() => {
    setMessages([]);
    loadMessages();
  }, [spotId, loadMessages]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  function showNotice(text: string) {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2500);
  }

  function openChat() {
    setChatOpen(true);
    loadMessages(); // refresh so the full view opens with the latest data
  }

  function closeChat() {
    setChatOpen(false);
  }

  async function handleSend() {
    const trimmed = inputText.trim();
    if (!trimmed || sending || !spotId) return;

    const now = Date.now();
    if (now - lastSentAtRef.current < SEND_COOLDOWN_MS) {
      showNotice('Please wait a few seconds before posting again.');
      return;
    }

    setSending(true);
    try {
      // Only ever store a genuinely valid, sanitized username — never an
      // email address and never the "Anonymous Local" fallback label itself.
      // getSafePublicName() returns ANONYMOUS_PUBLIC_NAME for anything
      // missing/invalid/email-shaped, so that specific result means "store
      // null," not "store the label."
      const safeName = getSafePublicName(profile?.username);
      const displayName = safeName === ANONYMOUS_PUBLIC_NAME ? null : safeName;

      const result = await sendBeachChatMessage({
        spotId,
        message: trimmed,
        displayName,
        userId: user?.id ?? null,
      });
      if (result.success) {
        lastSentAtRef.current = Date.now();
        setInputText('');
        await loadMessages();
      } else {
        showNotice(result.error ?? 'Could not send message.');
      }
    } catch {
      showNotice('Could not send message.');
    } finally {
      setSending(false);
    }
  }

  if (!spotId) return null;

  const canSend = inputText.trim().length > 0 && !sending;
  const previewMessages = messages.slice(0, PREVIEW_MESSAGE_COUNT);

  return (
    <>
      {/* Compact hub preview — no input here, just a peek + entry point into the full chat. */}
      <View style={styles.previewSection}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{title}</Text>
          <TouchableOpacity onPress={openChat} style={styles.openBtn} activeOpacity={0.85}>
            <Text style={styles.openBtnText}>Open Chat</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.helperText}>{helperText}</Text>

        {status === 'loading' && messages.length === 0 ? (
          <View style={styles.previewCenterBox}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : messages.length === 0 ? (
          <Text style={styles.previewEmptyText}>No local chat yet.</Text>
        ) : (
          previewMessages.map((m) => (
            <View key={m.id} style={styles.previewMessageRow}>
              <Text style={styles.previewMessageAuthor}>{getSafePublicName(m.display_name)}</Text>
              <Text style={styles.previewMessageText} numberOfLines={1}>{m.message}</Text>
            </View>
          ))
        )}
      </View>

      {/* Full chat lives in a Modal, which renders at the native root — outside the
          beach hub's fixed-height drawer/ScrollView — so KeyboardAvoidingView here
          actually has room to work instead of fighting the drawer's constrained layout. */}
      <Modal
        visible={chatOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={closeChat}
      >
        <SafeAreaView style={styles.modalSafeArea}>
          <KeyboardAvoidingView
            style={styles.modalKeyboard}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={closeChat} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={styles.modalClose}>✕ Close</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle} numberOfLines={1}>{spotName} Chat</Text>
              <TouchableOpacity
                onPress={loadMessages}
                disabled={status === 'loading'}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {status === 'loading' ? (
                  <ActivityIndicator size="small" color={colors.textMuted} />
                ) : (
                  <Text style={styles.modalRefresh}>↻</Text>
                )}
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalMessageList}
              contentContainerStyle={styles.modalMessageListContent}
              keyboardShouldPersistTaps="handled"
            >
              {status === 'loading' && messages.length === 0 ? (
                <View style={styles.modalCenterBox}>
                  <ActivityIndicator size="small" color={colors.accent} />
                </View>
              ) : status === 'error' ? (
                <View style={styles.modalCenterBox}>
                  <Text style={styles.modalEmptyText}>Couldn't load chat. Tap ↻ to try again.</Text>
                </View>
              ) : messages.length === 0 ? (
                <View style={styles.modalCenterBox}>
                  <Text style={styles.modalEmptyText}>No local chat yet. Be the first to post an update.</Text>
                </View>
              ) : (
                messages.map((m) => (
                  <View key={m.id} style={styles.messageCard}>
                    <View style={styles.messageMetaRow}>
                      <Text style={styles.messageAuthor} numberOfLines={1}>
                        {getSafePublicName(m.display_name)}
                      </Text>
                      <View style={styles.messageMetaRight}>
                        <Text style={styles.messageTime}>{formatElapsed(Date.parse(m.created_at) || null)}</Text>
                        <ReportBlockMenu
                          contentType="chat_message"
                          contentId={m.id}
                          authorUserId={m.user_id ?? null}
                          isOwnContent={!!user?.id && m.user_id === user.id}
                        />
                      </View>
                    </View>
                    <Text style={styles.messageText}>{m.message}</Text>
                  </View>
                ))
              )}
            </ScrollView>

            {notice && <Text style={styles.noticeText}>{notice}</Text>}

            <View style={styles.modalInputRow}>
              <TextInput
                style={styles.input}
                placeholder={`Post an update for ${spotName}`}
                placeholderTextColor={colors.textMuted}
                value={inputText}
                onChangeText={(t) => setInputText(t.slice(0, MAX_MESSAGE_LENGTH))}
                maxLength={MAX_MESSAGE_LENGTH}
                multiline
                // Multiline inputs don't reliably fire onSubmitEditing on return-key
                // press (return just inserts a newline) — the Send button is the
                // single, reliable way to send.
              />
              <TouchableOpacity
                style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
                onPress={handleSend}
                disabled={!canSend}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.sendBtnText}>Send</Text>
                )}
              </TouchableOpacity>
            </View>
            {inputText.length > 0 && (
              <Text style={styles.charCount}>{inputText.length}/{MAX_MESSAGE_LENGTH}</Text>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // ── Hub preview ────────────────────────────────────────────────────────
  previewSection: {
    paddingTop: 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    color: colors.text,
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  openBtn: {
    backgroundColor: colors.backgroundElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  openBtnText: {
    color: colors.accentLight,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },
  helperText: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    marginBottom: 8,
  },
  previewCenterBox: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  previewEmptyText: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
  },
  previewMessageRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 3,
  },
  previewMessageAuthor: {
    color: colors.accentLight,
    fontSize: 11,
    fontFamily: 'DMSans_700Bold',
  },
  previewMessageText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    flex: 1,
  },

  // ── Full-screen modal ──────────────────────────────────────────────────
  modalSafeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  modalKeyboard: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalClose: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: 'DMSans_500Medium',
  },
  modalTitle: {
    flex: 1,
    textAlign: 'center',
    color: colors.text,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    marginHorizontal: 8,
  },
  modalRefresh: {
    color: colors.textSecondary,
    fontSize: 16,
  },
  modalMessageList: {
    flex: 1,
  },
  modalMessageListContent: {
    padding: 14,
    gap: 8,
  },
  modalCenterBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  modalEmptyText: {
    color: colors.textMuted,
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
  },
  messageCard: {
    backgroundColor: colors.backgroundElevated,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  messageMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  messageAuthor: {
    color: colors.accentLight,
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
    flexShrink: 1,
  },
  messageTime: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
  },
  messageMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  messageText: {
    color: colors.text,
    fontSize: 13.5,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 18,
  },
  noticeText: {
    color: colors.ratingFair,
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'center',
    paddingBottom: 6,
  },
  modalInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: colors.backgroundElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    maxHeight: 100,
  },
  sendBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: 18,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  sendBtnText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: 'DMSans_700Bold',
  },
  charCount: {
    color: colors.textMuted,
    fontSize: 9,
    fontFamily: 'DMSans_400Regular',
    textAlign: 'right',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
});
