import { chatDayKey, chatDayLabel, useChatDayClock } from '@/lib/chatDay';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewInstance, TextInputInstance } from 'react-native';
import { View, Text, StyleSheet, TextInput, Pressable, Modal, ActivityIndicator, KeyboardAvoidingView, Keyboard, Platform, Alert, BackHandler, useWindowDimensions, DeviceEventEmitter, NativeModules, ScrollView } from 'react-native';
import { afterTabPaint } from '@/lib/tabPreparation';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import NetInfo from '@react-native-community/netinfo';
import { randomUUID } from 'expo-crypto';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useChatRecorder } from '@/lib/useChatRecorder';
import { ChatAudioPlayer, audioTime } from '@/components/chat/ChatAudioPlayer';
import { ArrowLeft, Info, Send, Camera, Paperclip, Keyboard as KeyboardIcon, Smile, X, Reply, Pin, PinOff, Copy, Trash2, MoreVertical, ChevronDown, Mic, Square, BarChart2, FileText, Film } from 'lucide-react-native';
import { ChatPalette as P } from '@/constants/Theme';
import { captureImageSafe, captureVideoSafe, pickMediaManySafe, pickDocumentsSafe } from '@/lib/mediaPicker';
import { useAuth } from '@/lib/auth';
import { useTranslation } from '@/lib/i18n';
import { CHAT_COPY } from '@/lib/chatCopy';
import { insertEmoji } from '@/lib/chatEmoji';
import { supabase } from '@/lib/supabase';
import { getChatGroupDetails, getGroupMessages, getChatMessage, sendChatMessage, toggleChatReaction, getChatPins, pinChatMessage, unpinChatMessage, deleteChatMessage } from '@/lib/chatApi';
import type { ChatGroup, ChatMessage, ChatMessageType, ChatPin } from '@/types/database';
import { ChatMessageBubble } from '@/components/chat/ChatMessageBubble';
import { ChatToolsModal, type ChatToolTarget } from '@/components/chat/ChatToolsModal';
import { ReplyPreview } from '@/components/chat/ReplyPreview';
import { MessageReactions } from '@/components/chat/MessageReactions';
import { ComposerMediaPanel } from '@/components/chat/ComposerMediaPanel';
import { ChatAttachmentMenu } from '@/components/chat/ChatAttachmentMenu';
import { ChatVideoPlayerModal } from '@/components/chat/ChatVideoPlayerModal';
import { ChatDocumentPreviewModal } from '@/components/chat/ChatDocumentPreviewModal';
import type { ChatRect } from '@/lib/chatReactionLayout';
import { prepareChatEmojis } from '@/lib/chatMediaWarmup';
import { stickerLibrary } from '@/lib/stickerLibrary';
import { useChatTyping } from '@/lib/useChatTyping';
import { TypingIndicator } from '@/components/chat/TypingIndicator';
import { getCachedChatRoom, getCachedChatGroup, saveChatRoom, forgetChatRoom, loadChatRoom, olderChatMessages, getStoredChatMessage, getSavedChatGroups, persistChatRoom, subscribeChatRooms, removeStoredChatMessage } from '@/lib/chatRoomCache';
import {
  enqueueChatMessage,
  flushQueuedChatMessages,
  getGroupSkipMediaSave,
  queuedToChatMessage,
  readQueuedChatMessages,
  type QueuedChatMessage,
} from '@/lib/chatOfflineQueue';

const messageKey = (message: ChatMessage) => message.id;
const messageType = (message: ChatMessage) => message.tipo;

/** Adjunto listo para enviar: se acumula en el compositor hasta que el usuario lo manda. */
type PendingAttachment = {
  key: string;
  tipo: 'imagen' | 'video' | 'archivo';
  uri: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  duration?: number;
};

const MAX_PENDING_ATTACHMENTS = 10;
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
const newPendingKey = () => `pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const formatAttachmentSize = (size?: number) => {
  if (!size || size <= 0) return '';
  return size > 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
};

export default function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter(); const insets = useSafeAreaInsets(); const { profile } = useAuth();
  const dimensions = useWindowDimensions();
  const chatNow = useChatDayClock();
  const userId = profile?.id || ''; const { language } = useTranslation(); const c = CHAT_COPY[language];
  const { typingNames, notifyTyping } = useChatTyping(id, userId, profile?.nombre || (language === 'en' ? 'Technician' : 'Técnico'));
  useEffect(() => {
    if (!userId) return;
    const cancel = afterTabPaint(() => {
      const timer = setTimeout(() => {
        void stickerLibrary.prepare(userId);
        void prepareChatEmojis();
      }, 1000);
      return () => clearTimeout(timer);
    });
    return cancel;
  }, [userId]);
  const cachedRoom = getCachedChatRoom(userId, id);
  const knownGroup = cachedRoom?.group ?? getCachedChatGroup(userId, id) ?? getSavedChatGroups(userId).find(g => g.id === id) ?? null;
  const roomKey = `${userId}:${id}`;
  const [dataOwner, setDataOwner] = useState(roomKey);
  const [group, setGroup] = useState<ChatGroup | null>(() => knownGroup);
  const [messages, setMessages] = useState<ChatMessage[]>(() => cachedRoom?.messages ?? []);
  const [pins, setPins] = useState<ChatPin[]>(() => cachedRoom?.pins ?? []);
  const [loading, setLoading] = useState(() => !cachedRoom && !knownGroup);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tools, setTools] = useState<ChatToolTarget | null>(null);
  const [showPins, setShowPins] = useState(false);
  const [mediaPanelOpen, setMediaPanelOpen] = useState(false);
  const [reactionAnchor, setReactionAnchor] = useState<(ChatRect & { id: string }) | null>(null);
  const [rootBounds, setRootBounds] = useState<ChatRect | null>(null);
  const [feedBounds, setFeedBounds] = useState<ChatRect | null>(null);
  const [fullImage, setFullImage] = useState<string | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [activeVideo, setActiveVideo] = useState<{ url: string; title?: string } | null>(null);
  const [activeDocument, setActiveDocument] = useState<{ url: string; fileName?: string; fileSize?: number; mimeType?: string } | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [skipMediaSave, setSkipMediaSave] = useState(false);
  const voice = useChatRecorder(setNotice, language);
  useFocusEffect(useCallback(() => () => { void voice.cancel(); }, [id]));
  const listRef = useRef<FlashListRef<ChatMessage>>(null);
  const rootRef = useRef<ViewInstance>(null);
  const feedRef = useRef<ViewInstance>(null);
  const selectedIdRef = useRef<string | null>(null);
  const selectedMeasure = useRef<((callback: (rect: ChatRect) => void) => void) | null>(null);
  const anchorFrame = useRef<number | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const sendLock = useRef(false); const activeRoom = useRef(roomKey);
  const sendSequence = useRef(0);
  const errorCopy = useRef(c.failed);
  useEffect(() => { errorCopy.current = c.failed; }, [c.failed]);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const selected = messages.find((message) => message.id === selectedId) || null;
  const feedExtra = useMemo(() => ({ selectedId, highlighted, pinnedIds: pins, skipMediaSave }), [selectedId, highlighted, pins, skipMediaSave]);
  const measureSelection = useCallback(() => {
    if (anchorFrame.current !== null || !selectedIdRef.current) return;
    anchorFrame.current = requestAnimationFrame(() => {
      anchorFrame.current = null;
      const selectedMessageId = selectedIdRef.current;
      selectedMeasure.current?.((rect) => {
        if (!selectedMessageId || selectedIdRef.current !== selectedMessageId) return;
        setReactionAnchor((prev) => rect.width <= 0 || rect.height <= 0 ? null : prev?.id === selectedMessageId && prev.x === rect.x && prev.y === rect.y && prev.width === rect.width && prev.height === rect.height ? prev : { ...rect, id: selectedMessageId });
      });
    });
  }, []);
  const measureBounds = useCallback(() => {
    if (!selectedIdRef.current) return;
    rootRef.current?.measureInWindow((x, y, width, height) => setRootBounds({ x, y, width, height }));
    feedRef.current?.measureInWindow((x, y, width, height) => setFeedBounds({ x, y, width, height }));
    measureSelection();
  }, [measureSelection]);
  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (!selectedId) { setReactionAnchor(null); selectedMeasure.current = null; }
  }, [selectedId]);
  useEffect(() => { measureBounds(); }, [dimensions.width, dimensions.height, measureBounds]);
  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', measureBounds);
    const shown = Keyboard.addListener('keyboardDidShow', measureBounds);
    return () => { hidden.remove(); shown.remove(); if (anchorFrame.current !== null) cancelAnimationFrame(anchorFrame.current); };
  }, [measureBounds]);
  const pinnedIds = useMemo(() => new Set(pins.map((pin) => pin.mensaje_id)), [pins]);
  const admin = group?.mi_rol === 'admin' || profile?.rol === 'admin' || profile?.rol === 'supervisor_instalacion';
  const textBlocked = Boolean(group?.solo_multimedia && !admin);
  const visibleCount = useRef(100);
  const atHistoryStart = useRef(false);
  const loadingOlder = useRef(false);
  const localRead = useRef(0);
  const refresh = useCallback(async () => {
    const [latest, fixed] = await Promise.all([getGroupMessages(id, 100), getChatPins(id)]);
    if (activeRoom.current !== roomKey) return;
    const details = getCachedChatRoom(userId, id)?.group ?? getSavedChatGroups(userId).find(group => group.id === id);
    const messages = [...latest].reverse();
    if (details) await persistChatRoom(userId, { group: { ...details, ultimo_mensaje: latest[0] ?? null }, messages, pins: fixed }).catch(() => {});
    const local = details ? await loadChatRoom(userId, id, visibleCount.current) : null;
    const queued = await readQueuedChatMessages(userId, id);
    if (activeRoom.current !== roomKey) return;
    const baseMsgs = local?.messages ?? messages;
    const pendingMsgs = queued.map(queuedToChatMessage);
    setMessages([...baseMsgs, ...pendingMsgs]); setPins(fixed);
    return { messages, pins: fixed };
  }, [id, userId, roomKey]);

  useEffect(() => subscribeChatRooms(userId, changedId => {
    if (changedId !== id || activeRoom.current !== roomKey) return;
    const request = ++localRead.current;
    const count = visibleCount.current + (atHistoryStart.current ? 100 : 0);
    void loadChatRoom(userId, id, count).then(local => {
      if (request !== localRead.current || activeRoom.current !== roomKey) return;
      if (local) { visibleCount.current = Math.max(visibleCount.current, local.messages.length); setGroup(local.group); setMessages(local.messages); setPins(local.pins); setLoading(false); }
      else { setGroup(null); setMessages([]); setPins([]); }
    }).catch(() => {});
  }), [id, userId, roomKey]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder.current || !messages.length) return;
    loadingOlder.current = true;
    try {
      const older = await olderChatMessages(userId, id, messages[0]);
      if (activeRoom.current !== roomKey || !older.length) return;
      visibleCount.current += older.length;
      setMessages(previous => {
        const ids = new Set(previous.map(message => message.id));
        return [...older.filter(message => !ids.has(message.id)), ...previous];
      });
    } finally { loadingOlder.current = false; }
  }, [id, userId, roomKey, messages]);

  useEffect(() => {
    activeRoom.current = roomKey;
    let active = true;
    if (!id || !userId) { setLoading(false); return; }
    sendSequence.current++; sendLock.current = false; setSending(false);
    visibleCount.current = 100;
    atHistoryStart.current = false;
    void loadChatRoom(userId, id).then(async local => {
      if (!active) return;
      const cached = local ?? getCachedChatRoom(userId, id);
      const queued = await readQueuedChatMessages(userId, id);
      if (!active) return;
      setDataOwner(roomKey);
      setLoading(!cached && !knownGroup); setGroup(cached?.group ?? knownGroup); setMessages([...(cached?.messages ?? []), ...queued.map(queuedToChatMessage)]); setPins(cached?.pins ?? []); setText(''); setReplyTo(null); setSelectedId(null); setTools(null); setNotice(''); setMediaPanelOpen(false); setAttachMenuOpen(false); setActiveVideo(null); setPending([]);
      afterTabPaint(() => {
        if (!active) return;
        void Promise.all([getChatGroupDetails(id, userId), refresh()]).then(async ([details, data]) => {
          if (!active) return;
          setGroup(details);
          if (!details) await forgetChatRoom(userId, id);
          else if (data) await persistChatRoom(userId, { group: details, ...data });
        }).catch(() => { if (active) setNotice(errorCopy.current); });
      });
    }).catch(() => { if (active) setNotice(errorCopy.current); }).finally(() => { if (active) setLoading(false); });
    const channel = supabase.channel(`chat_mobile_${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_mensajes' }, (payload) => {
        setReplyTo((prev) => prev?.id === payload.old.id ? null : prev);
        setSelectedId((prev) => prev === payload.old.id ? null : prev);
        setTools((prev) => prev?.kind === 'actions' && prev.message.id === payload.old.id ? null : prev);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_grupos', filter: `id=eq.${id}` }, (payload) => setGroup((prev) => prev ? { ...prev, ...payload.new } : null))
      .subscribe();
    return () => { active = false; activeRoom.current = ''; sendSequence.current++; void supabase.removeChannel(channel); };
  }, [id, userId, roomKey, refresh]);


  useFocusEffect(useCallback(() => {
    if (!id) return;
    void getGroupSkipMediaSave(id).then(setSkipMediaSave);
  }, [id]));

  useEffect(() => {
    if (!userId || !id) return;
    const flushNow = () => {
      void flushQueuedChatMessages(userId, (localId, sent) => {
        if (activeRoom.current !== roomKey) return;
        setMessages((prev) => prev.map((m) => (m.id === localId ? { ...sent, reacciones: [] } : m)));
        void refresh().catch(() => {});
      });
    };
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected === true && state.isInternetReachable !== false) {
        flushNow();
      }
    });
    flushNow();
    return () => unsubscribe();
  }, [id, refresh, roomKey, userId]);

  useEffect(() => () => { if (highlightTimer.current) clearTimeout(highlightTimer.current); if (focusTimer.current) clearTimeout(focusTimer.current); }, []);
  const focusedRoom = useRef('');
  useFocusEffect(useCallback(() => {
    // The mount effect already loads details; only revalidate after returning.
    if (focusedRoom.current !== roomKey) { focusedRoom.current = roomKey; return; }
    let active = true;
    if (id && userId) getChatGroupDetails(id, userId).then((details) => { if (active) { setGroup(details); if (!details) void forgetChatRoom(userId, id).catch(() => {}); } }).catch(() => { if (active) setNotice(errorCopy.current); });
    return () => { active = false; };
  }, [id, userId, roomKey]));
  useFocusEffect(useCallback(() => {
    const back = Platform.OS === 'android' ? BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeDocument) { setActiveDocument(null); return true; }
      if (activeVideo) { setActiveVideo(null); return true; }
      if (attachMenuOpen) { setAttachMenuOpen(false); return true; }
      if (mediaPanelOpen) { setMediaPanelOpen(false); return true; }
      if (selectedId) { setSelectedId(null); return true; }
      return false;
    }) : null;
    return () => { back?.remove(); };
  }, [selectedId, mediaPanelOpen, attachMenuOpen, activeVideo, activeDocument]));

  const focusComposer = useCallback(() => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => inputRef.current?.focus(), 180);
  }, []);
  const reply = useCallback((message: ChatMessage) => {
    setReplyTo(message); setSelectedId(null); setTools(null); setMediaPanelOpen(false); focusComposer();
  }, [focusComposer]);
  const selectMessage = useCallback((message: ChatMessage, measure: (callback: (rect: ChatRect) => void) => void) => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
    selectedIdRef.current = message.id; selectedMeasure.current = measure;
    setReactionAnchor(null); setSelectedId(message.id); setMediaPanelOpen(false); Keyboard.dismiss();
    rootRef.current?.measureInWindow((x, y, width, height) => setRootBounds({ x, y, width, height }));
    feedRef.current?.measureInWindow((x, y, width, height) => setFeedBounds({ x, y, width, height }));
    measureSelection();
  }, [measureSelection]);
  const fail = useCallback(() => setNotice(c.failed), [c]);
  const reaction = useCallback(async (messageId: string, emoji: string) => {
    if (!userId) return;
    setTools(null); setSelectedId(null); setNotice('');
    const target = messagesRef.current.find((m) => m.id === messageId);
    const hadReaction = Boolean(
      target?.reacciones?.some((r) => r.profile_id === userId && r.emoji === emoji)
    );
    const applyOptimisticReaction = (remove: boolean) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const current = m.reacciones || [];
          const next = remove
            ? current.filter((r) => !(r.profile_id === userId && r.emoji === emoji))
            : current.some((r) => r.profile_id === userId && r.emoji === emoji)
              ? current
              : [
                  ...current,
                  {
                    id: `optimistic-${messageId}-${emoji}-${Date.now()}`,
                    mensaje_id: messageId,
                    profile_id: userId,
                    emoji,
                    created_at: new Date().toISOString(),
                  },
                ];
          return { ...m, reacciones: next };
        })
      );
    };

    applyOptimisticReaction(hadReaction);
    try {
      await toggleChatReaction(messageId, userId, emoji);
      await refresh();
    } catch {
      if (activeRoom.current === roomKey) applyOptimisticReaction(!hadReaction);
      setNotice(c.failed);
    }
  }, [userId, roomKey, refresh, c]);
  const pin = useCallback(async (message: ChatMessage) => {
    setNotice('');
    try {
      if (pinnedIds.has(message.id)) await unpinChatMessage(message.id); else await pinChatMessage(message, userId);
      await refresh(); setSelectedId(null);
    } catch { setNotice(c.failed); }
  }, [pinnedIds, userId, refresh, c]);
  const copy = useCallback(async (message: ChatMessage) => {
    if (!message.contenido) return;
    try { const Clipboard = await import('expo-clipboard'); await Clipboard.setStringAsync(message.contenido); setNotice(c.copied); setSelectedId(null); } catch { setNotice(c.failed); }
  }, [c]);
  const remove = useCallback(async (message: ChatMessage) => {
    await deleteChatMessage(message.id);
    await removeStoredChatMessage(userId, message.id);
    setMessages((prev) => prev.filter((item) => item.id !== message.id).map((item) => item.reply?.id === message.id ? { ...item, reply: null, reply_to_id: null } : item));
    setPins((prev) => prev.filter((item) => item.mensaje_id !== message.id));
    setReplyTo((prev) => prev?.id === message.id ? null : prev); setSelectedId(null);
    void refresh().catch(fail);
  }, [refresh, fail, userId]);
  const jump = useCallback(async (messageId: string) => {
    try {
      let index = messages.findIndex((message) => message.id === messageId);
      if (index < 0) {
        const target = await getStoredChatMessage(userId, messageId) ?? await getChatMessage(messageId);
        if (!target || target.grupo_id !== id) { setNotice(c.missing); return; }
        const merged = [...messages, target].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
        index = merged.findIndex((message) => message.id === messageId); setMessages(merged);
      }
      setShowPins(false); setHighlighted(messageId);
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
      highlightTimer.current = setTimeout(() => setHighlighted(null), 1800);
      requestAnimationFrame(() => { void listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }).catch(fail); });
    } catch { setNotice(c.missing); }
  }, [messages, id, userId, c, fail]);

  const send = useCallback(async (tipo: ChatMessageType, mediaUri?: string, mediaMeta?: ChatMessage['media_meta'], overrideText?: string) => {
    const rawText = overrideText ?? text;
    if (!id || !userId || sendLock.current || (tipo === 'texto' && (!rawText.trim() || textBlocked))) return;
    notifyTyping(false); sendLock.current = true; setSending(true); setNotice('');
    const operation = ++sendSequence.current;
    const content = tipo === 'texto' ? rawText.trim() : undefined;
    try {
      const sent = await sendChatMessage({ grupo_id: id, remitente_id: userId, tipo, contenido: content, mediaUri, mediaMeta, reply_to_id: replyTo?.id });
      if (operation !== sendSequence.current || activeRoom.current !== roomKey) return;
      // Render the sent message even if the realtime event arrives late or the refresh fails.
      const message = { ...sent, reply: replyTo, reacciones: [] };
      const current = getCachedChatRoom(userId, id);
      if (current) saveChatRoom(userId, id, { ...current, group: { ...current.group, ultimo_mensaje: message }, messages: [...current.messages.filter(item => item.id !== message.id), message] });
      setMessages((prev) => prev.some((item) => item.id === sent.id) ? prev : [...prev, message]);
      if (tipo === 'texto' && !overrideText) { setText(''); setSelection({ start: 0, end: 0 }); }
      setReplyTo(null); setSelectedId(null);
      requestAnimationFrame(() => { listRef.current?.scrollToEnd({ animated: true }); });
      void refresh().catch(fail);
      return true;
    } catch {
      if (operation !== sendSequence.current || activeRoom.current !== roomKey) return;
      const queuedItem: QueuedChatMessage = {
        localId: `pending-${randomUUID()}`,
        grupo_id: id,
        remitente_id: userId,
        tipo,
        contenido: content,
        mediaUri,
        mediaMeta,
        reply_to_id: replyTo?.id || null,
        reply: replyTo || null,
        created_at: new Date().toISOString(),
      };
      await enqueueChatMessage(queuedItem);
      setMessages((prev) => [...prev, queuedToChatMessage(queuedItem)]);
      if (tipo === 'texto' && !overrideText) { setText(''); setSelection({ start: 0, end: 0 }); }
      setReplyTo(null); setSelectedId(null);
      requestAnimationFrame(() => { listRef.current?.scrollToEnd({ animated: true }); });
      return true;
    }
    finally { if (operation === sendSequence.current) { sendLock.current = false; setSending(false); } }
  }, [id, userId, text, textBlocked, replyTo, refresh, fail, c, notifyTyping]);
  /**
   * Los adjuntos ya no se envían solos: se acumulan aquí y el usuario decide
   * cuándo mandarlos, con o sin comentario.
   */
  const enqueue = useCallback((items: PendingAttachment[]) => {
    if (!items.length) return;
    const oversized = items.filter((item) => (item.fileSize || 0) > MAX_ATTACHMENT_BYTES);
    if (oversized.length) {
      setNotice(language === 'en' ? 'Choose files smaller than 50 MB.' : 'Elige archivos menores de 50 MB.');
    }
    const usable = items.filter((item) => (item.fileSize || 0) <= MAX_ATTACHMENT_BYTES);
    if (!usable.length) return;
    const room = MAX_PENDING_ATTACHMENTS - pending.length;
    if (room <= 0) {
      setNotice(language === 'en' ? `You can attach up to ${MAX_PENDING_ATTACHMENTS} files.` : `Puedes adjuntar hasta ${MAX_PENDING_ATTACHMENTS} archivos.`);
      return;
    }
    const accepted = usable.slice(0, room);
    if (accepted.length < usable.length) {
      setNotice(language === 'en' ? `Only ${MAX_PENDING_ATTACHMENTS} files per message.` : `Máximo ${MAX_PENDING_ATTACHMENTS} archivos por mensaje.`);
    }
    setPending((prev) => {
      const remaining = MAX_PENDING_ATTACHMENTS - prev.length;
      return remaining <= 0 ? prev : [...prev, ...accepted.slice(0, remaining)];
    });
  }, [pending.length, language]);

  const capturePhoto = async () => {
    if (sending) return;
    try {
      const uri = await captureImageSafe({ quality: 0.8 });
      if (uri) enqueue([{ key: newPendingKey(), tipo: 'imagen', uri, mimeType: 'image/jpeg', fileName: `foto_${Date.now()}.jpg` }]);
    } catch { fail(); }
  };
  const sendPastedImageRef = useRef<(uri: string, mimeType?: string) => void>(() => {});
  sendPastedImageRef.current = (uri: string, mimeType?: string) => {
    if (sending) return;
    enqueue([{ key: newPendingKey(), tipo: 'imagen', uri, mimeType: mimeType || 'image/jpeg', fileName: `pegado_${Date.now()}.${(mimeType || 'image/jpeg').includes('png') ? 'png' : (mimeType || '').includes('webp') ? 'webp' : 'jpg'}` }]);
  };
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = DeviceEventEmitter.addListener('onChatImagePasted', (payload?: { uri?: string; mimeType?: string }) => {
      if (payload?.uri) sendPastedImageRef.current(payload.uri, payload.mimeType);
    });
    return () => sub.remove();
  }, []);
  const recordVideo = async () => {
    if (sending) return;
    try {
      const result = await captureVideoSafe({ maxDuration: 120, quality: 0.85 });
      if (result) enqueue([{ key: newPendingKey(), tipo: 'video', uri: result.uri, duration: result.duration, fileSize: result.fileSize, fileName: result.fileName, mimeType: result.mimeType }]);
    } catch { fail(); }
  };
  const pickMedia = async () => {
    if (sending) return;
    try {
      const results = await pickMediaManySafe({ mediaTypes: 'all', quality: 0.85, selectionLimit: MAX_PENDING_ATTACHMENTS });
      if (results.length) enqueue(results.map((result) => ({ key: newPendingKey(), tipo: result.type, uri: result.uri, duration: result.duration, fileSize: result.fileSize, fileName: result.fileName, mimeType: result.mimeType })));
    } catch { fail(); }
  };
  const document = async () => {
    if (sending) return;
    try {
      const files = await pickDocumentsSafe({ type: ['*/*'], selectionLimit: MAX_PENDING_ATTACHMENTS });
      if (!files.length || activeRoom.current !== roomKey) return;
      enqueue(files.map((file) => ({ key: newPendingKey(), tipo: 'archivo' as const, uri: file.uri, fileName: file.name, fileSize: file.size, mimeType: file.mimeType || 'application/octet-stream' })));
    } catch { fail(); }
  };

  /**
   * Envía todos los adjuntos pendientes en orden. El comentario va como pie
   * de la primera foto/video; si solo hay documentos, se manda como texto
   * aparte para que no se pierda (la burbuja de archivo no muestra contenido).
   */
  const sendPending = useCallback(async () => {
    if (!id || !userId || sendLock.current || sending) return;
    const caption = text.trim();
    if (!pending.length) {
      if (caption && !textBlocked) await send('texto');
      return;
    }

    notifyTyping(false); sendLock.current = true; setSending(true); setNotice('');
    const operation = ++sendSequence.current;
    const batch = pending;
    const captionIndex = textBlocked ? -1 : batch.findIndex((item) => item.tipo !== 'archivo');
    const captionInline = Boolean(caption) && captionIndex >= 0;
    const captionAsText = Boolean(caption) && !textBlocked && captionIndex < 0;
    let replyId = replyTo?.id ?? null;
    let textSent = false;
    let captionDelivered = false;
    let notified = false;
    const unsent: PendingAttachment[] = [];

    const appendSent = (sent: ChatMessage, reply: ChatMessage | null) => {
      const message = { ...sent, reply, reacciones: [] };
      const current = getCachedChatRoom(userId, id);
      if (current) saveChatRoom(userId, id, { ...current, group: { ...current.group, ultimo_mensaje: message }, messages: [...current.messages.filter(item => item.id !== message.id), message] });
      setMessages((prev) => prev.some((item) => item.id === sent.id) ? prev : [...prev, message]);
    };

    try {
      if (captionAsText) {
        const sent = await sendChatMessage({ grupo_id: id, remitente_id: userId, tipo: 'texto', contenido: caption, reply_to_id: replyId, silent: notified });
        if (operation !== sendSequence.current || activeRoom.current !== roomKey) return;
        appendSent(sent, replyId ? replyTo : null);
        textSent = true; notified = true; replyId = null;
      }

      for (let index = 0; index < batch.length; index += 1) {
        const item = batch[index];
        try {
          const sent = await sendChatMessage({
            grupo_id: id,
            remitente_id: userId,
            tipo: item.tipo,
            contenido: captionInline && index === captionIndex ? caption : undefined,
            mediaUri: item.uri,
            mediaMeta: { fileName: item.fileName, fileSize: item.fileSize, mimeType: item.mimeType, duration: item.duration },
            reply_to_id: replyId,
            silent: notified,
          });
          if (operation !== sendSequence.current || activeRoom.current !== roomKey) return;
          appendSent(sent, replyId ? replyTo : null);
          if (index === captionIndex) captionDelivered = true;
          notified = true;
          replyId = null;
        } catch (error) {
          unsent.push(item, ...batch.slice(index + 1));
          throw error;
        }
      }

      if (textSent || captionDelivered) { setText(''); setSelection({ start: 0, end: 0 }); }
      setReplyTo(null); setSelectedId(null);
      setPending([]);
      requestAnimationFrame(() => { listRef.current?.scrollToEnd({ animated: true }); });
      void refresh().catch(fail);
    } catch {
      if (operation === sendSequence.current) {
        setNotice(c.failed);
        setPending(unsent);
        if (textSent || captionDelivered) { setText(''); setSelection({ start: 0, end: 0 }); }
      }
    } finally {
      if (operation === sendSequence.current) { sendLock.current = false; setSending(false); }
    }
  }, [id, userId, text, textBlocked, pending, replyTo, roomKey, refresh, fail, c, notifyTyping, send]);
  const toggleAttachMenu = () => {
    Keyboard.dismiss();
    setSelectedId(null);
    setMediaPanelOpen(false);
    setAttachMenuOpen((prev) => !prev);
  };
  const shareLocation = async () => {
    if (sending) return;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setNotice(language === 'en' ? 'Location permission denied.' : 'Permiso de ubicación denegado.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      const locLine = `https://maps.google.com/?q=${latitude},${longitude}`;
      await send('texto', undefined, undefined, locLine);
    } catch {
      setNotice(language === 'en' ? 'Could not get location.' : 'No se pudo obtener la ubicación.');
    }
  };
  const openPollModal = () => {
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollModalOpen(true);
  };
  const submitPoll = async () => {
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2 || sending) return;
    const body = `📊 ${language === 'en' ? 'Poll' : 'Encuesta'}: ${q}\n` + opts.map((o) => `• ${o}`).join('\n');
    setPollModalOpen(false);
    await send('texto', undefined, undefined, body);
  };
  const openVideo = useCallback((url: string, _meta?: ChatMessage['media_meta'], title?: string) => {
    setActiveVideo({ url, title: title || group?.nombre || c.video });
  }, [group?.nombre, c.video]);
  const openDocument = useCallback((url: string, meta?: ChatMessage['media_meta'], title?: string) => {
    setActiveDocument({ url, fileName: meta?.fileName || title, fileSize: meta?.fileSize, mimeType: meta?.mimeType });
  }, []);
  const chooseEmoji = (emoji: string) => {
    if (tools?.kind === 'actions') { void reaction(tools.message.id, emoji); return; }
    const next = insertEmoji(text, emoji, selection); setText(next.text); notifyTyping(Boolean(next.text.trim())); setSelection({ start: next.cursor, end: next.cursor });
  };
  const renderMessage = useCallback(({ item, index }: { item: ChatMessage; index: number }) => {
    const prev = messagesRef.current[index - 1];
    const showHeader = index === 0 || (prev && chatDayKey(prev.created_at) !== chatDayKey(item.created_at));
    const startsSenderGroup =
      index === 0 ||
      showHeader ||
      !prev ||
      prev.remitente_id !== item.remitente_id ||
      prev.tipo === 'sistema';
    return (
      <View>
        {showHeader ? (
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <Text style={{ backgroundColor: P.white, color: 'rgba(52,62,72,0.75)', borderWidth: 1, borderColor: 'rgba(52,62,72,0.15)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, fontSize: 12, fontFamily: 'Outfit_500Medium' }}>
              {chatDayLabel(item.created_at, language, chatNow)}
            </Text>
          </View>
        ) : null}
        <ChatMessageBubble
          message={item}
          userId={userId}
          startsSenderGroup={startsSenderGroup}
          pinned={pinnedIds.has(item.id)}
          highlighted={highlighted === item.id}
          selected={selectedId === item.id}
          skipMediaSave={skipMediaSave}
          onActions={selectMessage}
          onReply={reply}
          onReaction={reaction}
          onImage={setFullImage}
          onVideo={openVideo}
          onDocument={openDocument}
          onJump={jump}
          onError={fail}
        />
      </View>
    );
  }, [language, chatNow, userId, pinnedIds, highlighted, selectedId, selectMessage, reply, reaction, openVideo, openDocument, jump, fail]);
  const selectedPin = pins.find((item) => item.mensaje_id === selected?.id);
  const canUnpinSelected = !selectedPin || selectedPin.pinned_by === userId || admin;
  const toolMessage = tools?.kind === 'actions' ? tools.message : null;
  const toolPin = pins.find((item) => item.mensaje_id === toolMessage?.id);
  const composerBottomPadding = mediaPanelOpen
    ? 6
    : Platform.OS === 'android'
      ? insets.bottom > 24
        ? insets.bottom
        : Math.max(insets.bottom - 8, 8)
      : Math.max(insets.bottom, 10);

  return <View ref={rootRef} collapsable={false} onLayout={measureBounds} style={styles.container}>
    <View style={[styles.header, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      {selected ? <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={c.cancel} onPress={() => setSelectedId(null)} style={styles.headerButton}><ArrowLeft size={22} color={P.ink} /></Pressable>
        <Text style={styles.selectionCount}>1</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={c.reply} onPress={() => reply(selected)} style={styles.headerButton}><Reply size={23} color={P.ink} /></Pressable>
        {canUnpinSelected ? <Pressable accessibilityRole="button" accessibilityLabel={selectedPin ? c.unpin : c.pin} onPress={() => void pin(selected)} style={styles.headerButton}>{selectedPin ? <PinOff size={21} color={P.ink} /> : <Pin size={21} color={P.ink} />}</Pressable> : null}
        {selected.contenido ? <Pressable accessibilityRole="button" accessibilityLabel={c.copy} onPress={() => void copy(selected)} style={styles.headerButton}><Copy size={20} color={P.ink} /></Pressable> : null}
        {(selected.remitente_id === userId || admin) ? <Pressable accessibilityRole="button" accessibilityLabel={c.remove} onPress={() => setTools({ kind: 'actions', message: selected, initialPanel: 'delete' })} style={styles.headerButton}><Trash2 size={21} color={P.ink} /></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={c.actions} onPress={() => setTools({ kind: 'actions', message: selected })} style={styles.headerButton}><MoreVertical size={22} color={P.ink} /></Pressable>
      </View> : <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={c.back} onPress={() => router.back()} style={styles.headerButton}><ArrowLeft size={22} color={P.ink} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.info} style={styles.groupInfo} onPress={() => router.push(`/chat/group-info/${id}` as any)}>
          {group?.foto_url ? <Image source={{ uri: group.foto_url }} style={styles.avatar} contentFit="cover" /> : <View style={styles.avatarPlaceholder}><Text style={styles.avatarLetter}>{group?.nombre?.charAt(0).toUpperCase() || 'G'}</Text></View>}
          <View style={styles.groupTexts}><Text numberOfLines={1} style={styles.title}>{dataOwner === roomKey ? group?.nombre || c.loading : c.loading}</Text><Text numberOfLines={1} style={styles.subtitle}>{group?.solo_multimedia ? c.restricted : `${group?.miembros_count || 1} ${c.members}`}</Text></View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.moreOptions} onPress={() => router.push(`/chat/group-info/${id}` as any)} style={styles.headerButton}><MoreVertical size={22} color={P.ink} /></Pressable>
      </View>}
    </View>
    {pins.length ? <View style={styles.pinArea}><Pressable accessibilityRole="button" accessibilityLabel={c.pinned} accessibilityState={{ expanded: showPins }} onPress={() => setShowPins(!showPins)} style={styles.pinHeading}><Pin size={16} color={P.accent} /><Text style={styles.pinTitle}>{c.pinned} · {pins.length}</Text><Text numberOfLines={1} style={styles.pinSnippet}>{pins[0].message.contenido || c.photo}</Text><ChevronDown size={16} color={P.slate} /></Pressable>
      {showPins ? <View style={styles.pinList}><FlashList data={pins} keyExtractor={(item) => item.mensaje_id} renderItem={({ item }) => <View style={styles.pinRow}><Pressable accessibilityRole="button" accessibilityLabel={c.original} style={styles.pinMessage} onPress={() => void jump(item.mensaje_id)}><ReplyPreview message={item.message} userId={userId} /></Pressable>{(admin || item.pinned_by === userId) ? <Pressable accessibilityRole="button" accessibilityLabel={c.unpin} style={styles.iconButton} onPress={() => void pin(item.message)}><PinOff size={18} color={P.slate} /></Pressable> : null}</View>} /></View> : null}
    </View> : null}
    {notice ? <View accessibilityRole="alert" style={styles.notice}><Text style={styles.noticeText}>{notice}</Text><Pressable accessibilityLabel={c.close} onPress={() => setNotice('')} style={styles.iconButton}><X size={16} color={P.slate} /></Pressable></View> : null}
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View ref={feedRef} collapsable={false} style={styles.flex} onLayout={measureBounds}>
      {((loading || dataOwner !== roomKey) && messages.length === 0) ? <View style={styles.center}><ActivityIndicator color={P.accent} /><Text style={styles.empty}>{c.loading}</Text></View> : (!group && messages.length === 0) ? <View style={styles.center}><Text style={styles.empty}>{c.unavailable}</Text><Pressable onPress={() => { setLoading(true); Promise.all([getChatGroupDetails(id, userId), refresh()]).then(([details]) => setGroup(details)).catch(fail).finally(() => setLoading(false)); }} style={styles.retry}><Text style={styles.pinTitle}>{c.retry}</Text></Pressable></View> : <FlashList ref={listRef} data={messages} renderItem={renderMessage} keyExtractor={messageKey} getItemType={messageType} extraData={feedExtra} onStartReached={() => { void loadOlder().catch(fail); }} onStartReachedThreshold={0.2} onScroll={event => { atHistoryStart.current = event.nativeEvent.contentOffset.y < 80; measureSelection(); }} scrollEventThrottle={16}
        maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.2 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.feed} ListEmptyComponent={<Text style={styles.empty}>{c.emptyChat}</Text>} />}
      </View>
      <TypingIndicator names={typingNames} language={language} />
      {textBlocked ? <Text style={styles.restricted}>{c.restricted}</Text> : null}
      {group ? <View style={[styles.inputArea, { paddingBottom: composerBottomPadding }]}>
        {pending.length > 0 ? (
          <View style={styles.pendingTray}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pendingRow}>
              {pending.map((item) => (
                <View key={item.key} style={styles.pendingItem}>
                  {item.tipo === 'archivo' ? (
                    <View style={styles.pendingDoc}>
                      <FileText size={16} color={P.slate} />
                      <View style={styles.pendingDocText}>
                        <Text numberOfLines={1} ellipsizeMode="middle" style={styles.pendingDocName}>{item.fileName || (language === 'en' ? 'Document' : 'Documento')}</Text>
                        {item.fileSize ? <Text style={styles.pendingDocSize}>{formatAttachmentSize(item.fileSize)}</Text> : null}
                      </View>
                    </View>
                  ) : item.tipo === 'imagen' ? (
                    <Image source={{ uri: item.uri }} style={styles.pendingThumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.pendingThumb, styles.pendingVideoThumb]}>
                      <Film size={22} color={P.white} />
                      {item.duration ? <Text style={styles.pendingVideoTime}>{audioTime(item.duration)}</Text> : null}
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={language === 'en' ? 'Remove attachment' : 'Quitar adjunto'}
                    disabled={sending}
                    hitSlop={8}
                    onPress={() => setPending((prev) => prev.filter((entry) => entry.key !== item.key))}
                    style={styles.pendingRemove}
                  >
                    <X size={12} color={P.white} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}
        {voice.recording || voice.draft ? <View style={styles.inputRow}>
          <View style={styles.composerPill}>
            <View style={styles.voicePillRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={c.cancelAudio} disabled={sending} style={styles.iconButton} onPress={() => void voice.cancel()}><Trash2 size={20} color={P.slate} /></Pressable>
              <View style={styles.flex}>{voice.recording ? <Text accessibilityLiveRegion="polite" style={styles.recording}>{c.recording} {audioTime(voice.elapsed)}</Text> : voice.draft ? <ChatAudioPlayer uri={voice.draft.uri} duration={voice.draft.duration} label={c.audio} onError={fail} /> : null}</View>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={voice.recording ? c.stopAudio : c.sendAudio} disabled={sending} style={styles.send} onPress={() => { if (voice.recording) void voice.finish(); else if (voice.draft) void send('audio', voice.draft.uri, { duration: voice.draft.duration, mimeType: 'audio/mp4', fileName: 'nota-de-voz.m4a' }).then(sent => { if (sent) void voice.cancel(); }); }}>{sending ? <ActivityIndicator color={P.white} /> : voice.recording ? <Square size={18} color={P.white} /> : <Send size={19} color={P.white} />}</Pressable>
        </View> : <View style={styles.inputRow}>
          <View style={styles.composerPill}>
            {replyTo ? (
              <View style={styles.replyInPill}>
                <View style={styles.flex}><ReplyPreview message={replyTo} userId={userId} /></View>
                <Pressable accessibilityRole="button" accessibilityLabel={c.cancelReply} style={styles.replyCloseBtn} hitSlop={8} onPress={() => setReplyTo(null)}><X size={16} color={P.slate} /></Pressable>
              </View>
            ) : null}
            <View style={styles.inputPillRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={mediaPanelOpen ? c.keyboard : c.mediaPicker} disabled={sending} style={styles.iconButton} onPress={() => { if (mediaPanelOpen) { setMediaPanelOpen(false); focusComposer(); } else { Keyboard.dismiss(); setSelectedId(null); setAttachMenuOpen(false); setMediaPanelOpen(true); } }}>{mediaPanelOpen ? <KeyboardIcon size={22} color={P.slate} /> : <Smile size={22} color={P.slate} />}</Pressable>
              <TextInput ref={inputRef} accessibilityLabel={c.message} style={styles.input} placeholder={textBlocked ? c.restricted : c.placeholder} placeholderTextColor={P.muted} multiline editable={!textBlocked && !sending} value={text} onChangeText={(value) => { setText(value); notifyTyping(Boolean(value.trim())); }} onFocus={() => { setMediaPanelOpen(false); setAttachMenuOpen(false); if (Platform.OS === 'android') setTimeout(() => { NativeModules.ImagePaste?.attachToFocusedInput?.(); }, 60); }} selection={selection} onSelectionChange={(event) => setSelection(event.nativeEvent.selection)} />
              <Pressable accessibilityRole="button" accessibilityLabel={c.attachments} disabled={sending} style={styles.attachmentIcon} onPress={toggleAttachMenu}><Paperclip size={20} color={attachMenuOpen ? P.accent : P.slate} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={c.camera} disabled={sending} style={styles.iconButton} onPress={() => void capturePhoto()}><Camera size={21} color={P.slate} /></Pressable>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={text.trim() || pending.length ? c.send : c.recordAudio} disabled={sending || voice.starting || (textBlocked && Boolean(text.trim()) && pending.length === 0)} onPress={() => { if (pending.length) { Keyboard.dismiss(); setMediaPanelOpen(false); setAttachMenuOpen(false); void sendPending(); } else if (text.trim()) void send('texto'); else { Keyboard.dismiss(); setMediaPanelOpen(false); setAttachMenuOpen(false); void voice.start(); } }} style={[styles.send, (sending || voice.starting) && styles.disabled]}>{sending || voice.starting ? <ActivityIndicator size="small" color={P.white} /> : text.trim() || pending.length ? <Send size={19} color={P.white} /> : <Mic size={21} color={P.white} />}</Pressable>
        </View>}
      </View> : null}
      {mediaPanelOpen && group ? <View pointerEvents="auto">
        <ComposerMediaPanel key={`${id}:${userId}`} userId={userId} textBlocked={textBlocked} sending={sending} onEmoji={chooseEmoji} onSticker={(url) => { void send('sticker', url); }} onClose={() => { Keyboard.dismiss(); setMediaPanelOpen(false); }} />
      </View> : null}
    </KeyboardAvoidingView>
    {selected && reactionAnchor?.id === selected.id && rootBounds && feedBounds && !tools ? <MessageReactions anchor={reactionAnchor} viewport={feedBounds} root={rootBounds} outgoing={selected.remitente_id === userId} onReact={(emoji) => { void reaction(selected.id, emoji); }} onMore={() => setTools({ kind: 'actions', message: selected, initialPanel: 'emoji' })} /> : null}
    {tools ? <ChatToolsModal key={tools.kind === 'actions' ? tools.message.id : 'composer'} target={tools} userId={userId} canDelete={Boolean(toolMessage && (toolMessage.remitente_id === userId || admin))} pinned={Boolean(toolPin)} canUnpin={!toolPin || toolPin.pinned_by === userId || admin}
      onClose={() => setTools(null)} onReply={() => { if (toolMessage) reply(toolMessage); }} onCopy={() => { if (toolMessage) void copy(toolMessage); }} onPin={() => { if (toolMessage) void pin(toolMessage); }} onDelete={() => toolMessage ? remove(toolMessage) : Promise.resolve()} onEmoji={chooseEmoji} /> : null}
    <Modal visible={Boolean(fullImage)} transparent animationType="fade" onRequestClose={() => setFullImage(null)}><View style={styles.lightbox}><BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /><View style={styles.lightboxDim} />{fullImage ? <Image source={{ uri: fullImage }} style={styles.lightboxImage} contentFit="contain" /> : null}<Pressable accessibilityRole="button" accessibilityLabel={c.closeImage} onPress={() => setFullImage(null)} style={[styles.lightboxClose, { top: insets.top + 8 }]}><X size={24} color={P.white} /></Pressable></View></Modal>
    <ChatAttachmentMenu
      visible={attachMenuOpen}
      onClose={() => setAttachMenuOpen(false)}
      onPickMedia={() => void pickMedia()}
      onShareLocation={() => void shareLocation()}
      onCreatePoll={openPollModal}
      onPickDocument={() => void document()}
      bottomOffset={mediaPanelOpen ? 310 : composerBottomPadding + 52}
    />
    <Modal visible={pollModalOpen} transparent animationType="fade" onRequestClose={() => setPollModalOpen(false)}>
      <View style={styles.pollOverlay}>
        <View style={styles.pollCard}>
          <View style={styles.pollTopAccent} />
          <View style={styles.pollBody}>
            <View style={styles.pollHeader}>
              <View style={styles.pollTitleRow}>
                <BarChart2 size={18} color="#F78C26" />
                <Text style={styles.pollTitle}>{language === 'en' ? 'New poll' : 'Nueva encuesta'}</Text>
              </View>
              <Pressable onPress={() => setPollModalOpen(false)} style={styles.iconButton}>
                <X size={20} color={P.slate} />
              </Pressable>
            </View>
            <TextInput
              style={styles.pollQuestionInput}
              placeholder={language === 'en' ? 'Question' : 'Pregunta'}
              placeholderTextColor={P.muted}
              value={pollQuestion}
              onChangeText={setPollQuestion}
            />
            {pollOptions.map((opt, idx) => (
              <View key={idx} style={styles.pollOptionRow}>
                <View style={styles.pollRadioCircle} />
                <TextInput
                  style={styles.pollOptionInput}
                  placeholder={`${language === 'en' ? 'Option' : 'Opción'} ${idx + 1}`}
                  placeholderTextColor={P.muted}
                  value={opt}
                  onChangeText={(val) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? val : v)))}
                />
              </View>
            ))}
            {pollOptions.length < 4 && (
              <Pressable
                onPress={() => setPollOptions((prev) => [...prev, ''])}
                style={styles.pollAddBtn}
              >
                <View style={styles.pollRadioDashed} />
                <Text style={styles.pollAddText}>{language === 'en' ? 'Add option' : 'Agregar opción'}</Text>
              </Pressable>
            )}
            <View style={styles.pollActions}>
              <Pressable onPress={() => setPollModalOpen(false)} style={styles.pollCancelBtn}>
                <Text style={styles.pollCancelText}>{language === 'en' ? 'Cancel' : 'Cancelar'}</Text>
              </Pressable>
              <Pressable
                onPress={() => void submitPoll()}
                disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2 || sending}
                style={[
                  styles.pollSubmitBtn,
                  (!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2 || sending) && styles.disabled,
                ]}
              >
                <Text style={styles.pollSubmitText}>{language === 'en' ? 'Send' : 'Enviar'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
    <ChatVideoPlayerModal
      visible={Boolean(activeVideo)}
      url={activeVideo?.url || null}
      title={activeVideo?.title}
      onClose={() => setActiveVideo(null)}
      onError={fail}
    />
    <ChatDocumentPreviewModal
      visible={Boolean(activeDocument)}
      url={activeDocument?.url || null}
      fileName={activeDocument?.fileName}
      fileSize={activeDocument?.fileSize}
      mimeType={activeDocument?.mimeType}
      onClose={() => setActiveDocument(null)}
      onError={fail}
    />
  </View>;
}

const styles = StyleSheet.create({
  recording: { fontFamily: 'Outfit_500Medium', fontSize: 14, color: P.ink, paddingVertical: 12 },
  closedMediaPanel: { height: 0, opacity: 0, overflow: 'hidden' },
  attachmentIcon: { width: 34, height: 42, alignItems: 'center', justifyContent: 'center' },
  pendingTray: { paddingTop: 2, paddingBottom: 2 },
  pendingRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 6, paddingTop: 8, paddingBottom: 2 },
  pendingItem: { position: 'relative' },
  pendingThumb: { width: 62, height: 62, borderRadius: 10, backgroundColor: 'rgba(52,62,72,0.12)' },
  pendingVideoThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: P.slate },
  pendingVideoTime: { position: 'absolute', bottom: 4, right: 6, fontFamily: 'Outfit_500Medium', fontSize: 10, color: P.white },
  pendingDoc: { width: 170, height: 62, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(52,62,72,0.2)', backgroundColor: P.white, paddingHorizontal: 10, paddingRight: 26, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pendingDocText: { flex: 1, minWidth: 0 },
  pendingDocName: { fontFamily: 'Outfit_500Medium', fontSize: 12, color: P.ink },
  pendingDocSize: { fontFamily: 'Outfit_400Regular', fontSize: 10, color: P.slate, marginTop: 2 },
  pendingRemove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: P.ink, borderWidth: 2, borderColor: P.white, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, backgroundColor: P.white }, flex: { flex: 1 }, header: { backgroundColor: P.white }, headerRow: { height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 2 }, headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, groupInfo: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 10, alignItems: 'center' }, groupTexts: { flex: 1 }, avatar: { width: 38, height: 38, borderRadius: 19 }, avatarPlaceholder: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: P.accent, alignItems: 'center', justifyContent: 'center' }, avatarLetter: { fontFamily: 'Outfit_600SemiBold', color: P.ink, fontSize: 16 }, title: { fontFamily: 'Outfit_600SemiBold', color: P.ink, fontSize: 15 }, subtitle: { fontFamily: 'Outfit_400Regular', color: P.ink, opacity: 0.75, fontSize: 11, marginTop: 3 }, selectionCount: { flex: 1, fontFamily: 'Outfit_600SemiBold', color: P.ink, fontSize: 20 },
  quickBar: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 12, paddingVertical: 4, borderBottomWidth: 1, borderColor: P.line }, quickButton: { minWidth: 40, height: 44, alignItems: 'center', justifyContent: 'center' }, feed: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, empty: { textAlign: 'center', color: P.muted, fontFamily: 'Outfit_400Regular', padding: 24, lineHeight: 22 }, retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderWidth: 1, borderColor: P.line, borderRadius: 8 },
  pinArea: { borderBottomWidth: 1, borderColor: P.line, paddingHorizontal: 12 }, pinHeading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }, pinTitle: { fontFamily: 'Outfit_600SemiBold', color: P.slate, fontSize: 12 }, pinSnippet: { flex: 1, fontFamily: 'Outfit_400Regular', fontSize: 12, color: P.muted }, pinList: { height: 160, marginBottom: 8 }, pinRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }, pinMessage: { flex: 1, minWidth: 0 },
  notice: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: P.line, paddingLeft: 16 }, noticeText: { flex: 1, fontFamily: 'Outfit_400Regular', fontSize: 12, color: P.slate, lineHeight: 18 }, restricted: { fontFamily: 'Outfit_400Regular', color: P.slate, fontSize: 12, paddingHorizontal: 16, paddingVertical: 8 },
  inputArea: { paddingHorizontal: 8, paddingTop: 4, backgroundColor: P.white }, inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 }, composerPill: { flex: 1, minWidth: 0, backgroundColor: P.white, borderRadius: 24, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 4, paddingVertical: 2, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1 }, replyInPill: { position: 'relative', flexDirection: 'row', alignItems: 'flex-start', paddingTop: 4, paddingHorizontal: 4 }, replyCloseBtn: { position: 'absolute', top: 8, right: 10, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, inputPillRow: { flexDirection: 'row', alignItems: 'flex-end' }, voicePillRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 }, iconButton: { width: 38, height: 42, justifyContent: 'center', alignItems: 'center' }, input: { flex: 1, minWidth: 0, minHeight: 42, maxHeight: 120, fontFamily: 'Outfit_400Regular', fontSize: 15, lineHeight: 21, color: P.ink, paddingHorizontal: 4, paddingTop: 10, paddingBottom: 10, backgroundColor: 'transparent' }, send: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: P.accent }, disabled: { opacity: 0.4 }, attachments: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingLeft: 12, paddingTop: 2 }, attachment: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6 }, attachmentLabel: { fontFamily: 'Outfit_400Regular', color: P.muted, fontSize: 11 },
  lightbox: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' }, lightboxDim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.78)' }, lightboxClose: { position: 'absolute', right: 8, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)' }, lightboxImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  pollOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'center', padding: 20 },
  pollCard: { backgroundColor: P.white, borderRadius: 18, overflow: 'hidden' },
  pollTopAccent: { height: 5, backgroundColor: '#F78C26' },
  pollBody: { padding: 18, gap: 12 },
  pollHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pollTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pollTitle: { fontFamily: 'Outfit_600SemiBold', fontSize: 16, color: P.ink },
  pollQuestionInput: { backgroundColor: '#F8FAFC', borderBottomWidth: 2, borderBottomColor: '#F78C26', borderTopLeftRadius: 8, borderTopRightRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'Outfit_500Medium', fontSize: 14, color: P.ink },
  pollOptionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pollRadioCircle: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#CBD5E1' },
  pollRadioDashed: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#F78C26' },
  pollOptionInput: { flex: 1, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingVertical: 7, fontFamily: 'Outfit_400Regular', fontSize: 13.5, color: P.ink },
  pollAddBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  pollAddText: { fontFamily: 'Outfit_500Medium', fontSize: 13, color: '#F78C26' },
  pollActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  pollCancelBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  pollCancelText: { fontFamily: 'Outfit_500Medium', fontSize: 13.5, color: P.slate },
  pollSubmitBtn: { backgroundColor: '#F78C26', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 9 },
  pollSubmitText: { fontFamily: 'Outfit_600SemiBold', fontSize: 13.5, color: P.white },
});
