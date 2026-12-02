import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
import { View, Text, Pressable, StyleSheet, Linking, Modal, ScrollView, TouchableOpacity } from 'react-native';
import Animated, { cancelAnimation, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Image } from 'expo-image';
import { Pin, Play, CheckCheck, Clock, Reply, Download, MapPin, Check, CheckCircle2, X } from 'lucide-react-native';
import { resolveCachedChatImageUri } from '@/lib/chatOfflineQueue';
import { ChatPalette as P } from '@/constants/Theme';
import { CHAT_COPY } from '@/lib/chatCopy';
import { useTranslation } from '@/lib/i18n';
import { getEmojiOnlyCount, getEmojiMessageSize } from '@/lib/chatEmoji';
import { shouldCompleteReplyGesture } from '@/lib/chatGestures';
import { getDocumentInfo } from '@/lib/chatDocumentTypes';
import type { ChatMessage } from '@/types/database';
import type { ChatRect } from '@/lib/chatReactionLayout';
import { FluentEmoji, EmojiText, EmojiOnlyMessage } from './FluentEmoji';
import { ReplyPreview } from './ReplyPreview';
import { ChatAudioPlayer } from './ChatAudioPlayer';
import { ChatVideoPreview } from './ChatVideoPreview';
import { ChatDocumentBadge } from './ChatDocumentBadge';
import { ChatSystemMessage } from './ChatSystemMessage';
import { LocationPreviewMap } from './LocationPreviewMap';

function formatVideoDuration(seconds?: number): string {
  if (seconds == null || isNaN(seconds) || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/** Iniciales del remitente para el avatar (mismo cálculo que la web). */
function senderInitials(name?: string | null): string {
  const initials = (name || 'T')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
  return initials || 'T';
}

export const ChatMessageBubble = memo(function ChatMessageBubble({ message, userId, startsSenderGroup = true, pinned, highlighted, selected, skipMediaSave = false, onActions, onReply, onReaction, onImage, onVideo, onDocument, onJump, onError }: {
  message: ChatMessage; userId: string; startsSenderGroup?: boolean; pinned: boolean; highlighted: boolean; selected: boolean; skipMediaSave?: boolean;
  onActions: (message: ChatMessage, measure: (callback: (rect: ChatRect) => void) => void) => void; onReaction: (id: string, emoji: string) => void;
  onImage: (url: string) => void; onVideo?: (url: string, meta?: ChatMessage['media_meta'], title?: string) => void;
  onDocument?: (url: string, meta?: ChatMessage['media_meta'], title?: string) => void;
  onJump: (id: string) => void; onError: () => void;
  onReply: (message: ChatMessage) => void;
}) {
  const { t: tr } = useInterfaceTranslation();
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [cachedImageUri, setCachedImageUri] = useState<string | null>(null);
  const isPending = Boolean((message as ChatMessage & { __pending?: boolean }).__pending);

  useEffect(() => {
    let active = true;
    if (message.tipo !== 'imagen' || !message.media_url) {
      setCachedImageUri(null);
      return;
    }
    if (skipMediaSave) {
      setCachedImageUri(message.media_url);
      return;
    }
    void resolveCachedChatImageUri(message.grupo_id, message.id, message.media_url, false).then((uri) => {
      if (active) setCachedImageUri(uri);
    });
    return () => { active = false; };
  }, [message.grupo_id, message.id, message.media_url, message.tipo, skipMediaSave]);
  if (message.tipo === 'sistema') {
    return <ChatSystemMessage message={message} onImage={onImage} />;
  }
  const { language } = useTranslation(); const c = CHAT_COPY[language];
  const isMe = message.remitente_id === userId;
  const count = message.tipo === 'texto' ? getEmojiOnlyCount(message.contenido || '') : 0;
  const noBubble = !message.reply && (count > 0 || message.tipo === 'sticker');
  const isDocument = message.tipo === 'archivo';
  const outgoingColor = isMe && !noBubble && !isDocument ? P.white : P.slate;
  const outgoingText = isMe && !noBubble && !isDocument ? styles.outgoingText : undefined;
  const docInfo = useMemo(() => (message.tipo === 'archivo' ? getDocumentInfo(message.media_meta?.fileName, message.media_meta?.mimeType, message.media_url) : null), [message.tipo, message.media_meta, message.media_url]);
  const bubbleRef = useRef<ViewInstance>(null);
  const liveMessageId = useRef(message.id);
  const translateX = useSharedValue(0);
  useLayoutEffect(() => { liveMessageId.current = message.id; cancelAnimation(translateX); translateX.value = 0; }, [message.id, translateX]);
  const measureBubble = useCallback((callback: (rect: ChatRect) => void) => {
    if (liveMessageId.current !== message.id || !bubbleRef.current) { callback({ x: 0, y: 0, width: 0, height: 0 }); return; }
    bubbleRef.current?.measureInWindow((x, y, width, height) => callback({ x, y, width, height }));
  }, [message.id]);
  const select = useCallback(() => onActions(message, measureBubble), [message, measureBubble, onActions]);
  const replyIfCurrent = useCallback((id: string) => { if (liveMessageId.current === id) onReply(message); }, [message, onReply]);
  const messageId = message.id;
  const pan = useMemo(() => Gesture.Pan().activeOffsetX(14).failOffsetX(-14).failOffsetY([-12, 12]).maxPointers(1)
    .onUpdate(event => { translateX.value = Math.min(88, Math.max(0, event.translationX)); })
    .onEnd(event => { if (shouldCompleteReplyGesture(event.translationX, event.translationY)) scheduleOnRN(replyIfCurrent, messageId); })
    .onFinalize(() => { translateX.value = withSpring(0, { damping: 24, stiffness: 300 }); }), [translateX, replyIfCurrent, messageId]);
  const swipeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
  const hintStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, translateX.value / 60) }));
  const reactions = useMemo(() => {
    const grouped = new Map<string, { count: number; mine: boolean; voters: { id: string; nombre: string; avatar_url?: string | null }[] }>();
    for (const reaction of message.reacciones || []) {
      const entry = grouped.get(reaction.emoji) || { count: 0, mine: false, voters: [] };
      entry.count++;
      entry.mine ||= reaction.profile_id === userId;
      entry.voters.push({
        id: reaction.profile_id,
        nombre: reaction.profiles?.nombre || (reaction.profile_id === userId ? (language === 'en' ? 'You' : 'Tú') : (language === 'en' ? 'User' : 'Usuario')),
        avatar_url: reaction.profiles?.avatar_url ?? null,
      });
      grouped.set(reaction.emoji, entry);
    }
    return [...grouped.entries()];
  }, [message.reacciones, userId, language]);
  const POLL_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
  const pollMatch = message.tipo === 'texto' ? (message.contenido || '').match(/^📊\s*(?:Poll|Encuesta):\s*(.+)\n([\s\S]+)$/) : null;
  const pollOptions = pollMatch ? pollMatch[2].split('\n').map((l) => l.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean).slice(0, 4) : [];
  const isPollCard = Boolean(pollMatch && pollOptions.length >= 2);
  const visibleReactions = useMemo(() => {
    return isPollCard ? reactions.filter(([e]) => !POLL_EMOJIS.includes(e)) : reactions;
  }, [isPollCard, reactions]);
  const hasVisibleReactions = visibleReactions.length > 0;
  return <><GestureDetector gesture={pan}><View collapsable={false} style={styles.swipeContainer}><Pressable onLongPress={select} delayLongPress={350} style={[styles.swipeContainer, selected && styles.selected]} accessibilityHint={c.actions}
    accessibilityActions={[{ name: 'longpress', label: c.actions }, { name: 'reply', label: c.reply }]}
    onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'reply') onReply(message); else if (event.nativeEvent.actionName === 'longpress') select(); }}>
    <Animated.View pointerEvents="none" style={[styles.replyHint, hintStyle]}><Reply size={20} color={P.slate} /></Animated.View>
    <Animated.View style={[styles.row, !startsSenderGroup && styles.rowGrouped, hasVisibleReactions && !noBubble && styles.rowWithReactions, isMe ? styles.rowMe : styles.rowOther, swipeStyle]}>
    {!isMe ? (startsSenderGroup ? (
      <View style={styles.avatar}>
        {message.profiles?.avatar_url ? (
          <Image source={{ uri: message.profiles.avatar_url }} style={styles.avatarImg} contentFit="cover" cachePolicy="memory-disk" recyclingKey={`avatar-${message.id}`} />
        ) : (
          <Text style={styles.avatarText} numberOfLines={1}>{senderInitials(message.profiles?.nombre)}</Text>
        )}
      </View>
    ) : (
      <View style={styles.avatarSpacer} accessibilityElementsHidden importantForAccessibility="no" />
    )) : null}
    <View ref={bubbleRef} collapsable={false} style={[styles.message, highlighted && styles.highlight]}>
      <View style={[styles.bubble, isMe ? styles.outgoing : styles.incoming, !startsSenderGroup && (isMe ? styles.outgoingGrouped : styles.incomingGrouped), noBubble && styles.noBubble, isDocument && styles.documentBubble, message.reply && styles.replyBubble, isPollCard && styles.pollBubble, hasVisibleReactions && !noBubble && { paddingBottom: 14 }]}>
        {!isMe && startsSenderGroup ? (
          <Text style={[styles.sender, message.reply ? styles.senderInReply : null]}>{message.profiles?.nombre || c.colleague}</Text>
        ) : null}
        {message.reply ? <Pressable accessibilityRole="button" accessibilityLabel={c.original} onPress={() => onJump(message.reply!.id)} onLongPress={select} delayLongPress={350} style={styles.quote}><ReplyPreview message={message.reply} userId={userId} outgoing={isMe && !noBubble && !isDocument} /></Pressable> : null}
        {message.tipo === 'imagen' && message.media_url ? <Pressable accessibilityRole="button" accessibilityLabel={c.photo} onPress={() => onImage(cachedImageUri || message.media_url!)} onLongPress={select} delayLongPress={350}><Image source={{ uri: cachedImageUri || message.media_url }} style={styles.image} contentFit="cover" cachePolicy={skipMediaSave ? 'none' : 'memory-disk'} recyclingKey={message.id} /></Pressable> : null}
        {message.tipo === 'sticker' && message.media_url ? <Image source={{ uri: message.media_url }} style={styles.sticker} contentFit="contain" cachePolicy="memory-disk" recyclingKey={message.id} /> : null}
        {message.tipo === 'video' && message.media_url ? <Pressable accessibilityRole="button" accessibilityLabel={`${c.video}${message.media_meta?.duration ? `, ${formatVideoDuration(message.media_meta.duration)}` : ''}`} onLongPress={select} delayLongPress={350} onPress={() => { if (onVideo) { onVideo(message.media_url!, message.media_meta, message.profiles?.nombre ? tr('Video de {value0}', {value0: message.profiles.nombre}) : undefined); } else { void Linking.openURL(message.media_url!).catch(onError); } }} style={styles.video}>
          <ChatVideoPreview url={message.media_url!} thumbnailUrl={message.media_thumbnail_url} />
          <View style={styles.videoPlayBadge}><Play size={20} color={P.white} fill={P.white} /></View>
          <View style={styles.videoMetaPill}><Text style={styles.videoMetaText}>{message.media_meta?.duration ? `${formatVideoDuration(message.media_meta.duration)} · ${c.video}` : c.video}</Text></View>
        </Pressable> : null}
        {message.tipo === 'audio' && message.media_url ? <ChatAudioPlayer key={message.id} uri={message.media_url} duration={message.media_meta?.duration} outgoing={isMe} label={c.audio} onError={onError} /> : null}
        {message.tipo === 'archivo' && message.media_url && docInfo ? (
          <View style={styles.documentCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${tr(docInfo.typeName)}: ${message.media_meta?.fileName || c.document}`}
              onLongPress={select}
              delayLongPress={350}
              onPress={() => {
                if (onDocument) {
                  onDocument(message.media_url!, message.media_meta, message.media_meta?.fileName || message.contenido || tr(docInfo.typeName));
                } else {
                  void Linking.openURL(message.media_url!).catch(onError);
                }
              }}
              style={styles.documentTopRow}
            >
              <ChatDocumentBadge info={docInfo} size={42} />
              <View style={styles.documentBody}>
                <Text style={styles.documentFileName} numberOfLines={1} ellipsizeMode="middle">
                  {message.media_meta?.fileName || message.contenido || c.document}
                </Text>
                <View style={styles.documentMetaRow}>
                  <Text style={styles.documentMetaText}>
                    {message.media_meta?.fileSize
                      ? (message.media_meta.fileSize > 1024 * 1024
                          ? (message.media_meta.fileSize / (1024 * 1024)).toFixed(1) + ' MB'
                          : (message.media_meta.fileSize / 1024).toFixed(0) + ' KB')
                      : docInfo.badgeLabel}
                  </Text>
                  <Text style={styles.documentDot}>•</Text>
                  <Text style={styles.documentTypeLabel} numberOfLines={1} ellipsizeMode="tail">
                    {tr(docInfo.typeName)}
                  </Text>
                </View>
              </View>
            </Pressable>

            <View style={styles.documentDivider} />

            <View style={styles.documentActionsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={c.preview || tr("Vista previa")}
                onPress={() => {
                  if (onDocument) {
                    onDocument(message.media_url!, message.media_meta, message.media_meta?.fileName || message.contenido || tr(docInfo.typeName));
                  } else {
                    void Linking.openURL(message.media_url!).catch(onError);
                  }
                }}
                style={({ pressed }) => [styles.docPreviewBtn, pressed && { opacity: 0.8 }]}
              >
                <Text style={styles.docPreviewBtnText}>
                  {c.preview || tr("Vista previa")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={c.download || tr("Descargar archivo")}
                onPress={() => {
                  void Linking.openURL(message.media_url!).catch(onError);
                }}
                style={({ pressed }) => [styles.docDownloadBtn, pressed && { opacity: 0.8 }]}
              >
                <Download size={14} color={P.slate} />
              </Pressable>
            </View>
          </View>
        ) : null}
        {(() => {
          const mapMatch = message.tipo === 'texto' ? (message.contenido || '').match(/https?:\/\/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) : null;
          if (mapMatch) {
            return (
              <Pressable
                onPress={() => void Linking.openURL(mapMatch[0]).catch(onError)}
                style={styles.locationCard}
                accessibilityRole="link"
                accessibilityLabel={language === 'en' ? 'Open location in Google Maps' : 'Abrir ubicación en Google Maps'}
              >
                <View style={styles.locationMapBox}>
                  <LocationPreviewMap latitude={Number(mapMatch[1])} longitude={Number(mapMatch[2])} />
                </View>
                <View style={styles.locationFooter}>
                  <Text style={styles.locationTitle} numberOfLines={1}>
                    {language === 'en' ? 'Current location' : 'Ubicación actual'}
                  </Text>
                </View>
              </Pressable>
            );
          }
          if (isPollCard && pollMatch) {
            const reactionMap = new Map(reactions);
            const totalVotes = pollOptions.reduce((sum, _, i) => sum + (reactionMap.get(POLL_EMOJIS[i])?.count || 0), 0);
            const timeLabel = new Date(message.created_at).toLocaleTimeString(language === 'es' ? 'es-MX' : 'en-US', { hour: '2-digit', minute: '2-digit' });
            return (
              <View style={styles.pollContainer}>
                <View style={styles.pollBody}>
                  <Text style={[styles.pollQuestionText, isMe && styles.outgoingText]}>{pollMatch[1]}</Text>
                  <View style={styles.pollSubtitleRow}>
                    <CheckCircle2 size={13} color={isMe ? 'rgba(255,255,255,0.85)' : P.slate} />
                    <Text style={[styles.pollSubtitleText, isMe && styles.pollSubtitleTextMe]}>
                      {language === 'en' ? 'Select an option.' : 'Selecciona una opción.'}
                    </Text>
                  </View>
                  <View style={styles.pollOptionsList}>
                    {pollOptions.map((opt, idx) => {
                      const key = POLL_EMOJIS[idx];
                      const info = reactionMap.get(key);
                      const voteCount = info?.count || 0;
                      const mine = Boolean(info?.mine);
                      const voters = info?.voters || [];
                      const pct = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                      return (
                        <Pressable
                          key={idx}
                          onPress={() => onReaction(message.id, key)}
                          onLongPress={select}
                          delayLongPress={350}
                          style={styles.pollOptionItem}
                        >
                          <View style={styles.pollOptionRow}>
                            <View style={styles.pollOptionLeft}>
                              <View
                                style={[
                                  styles.pollCheckCircle,
                                  isMe ? styles.pollCheckCircleMe : styles.pollCheckCircleOther,
                                  mine && (isMe ? styles.pollCheckCircleActiveMe : styles.pollCheckCircleActiveOther),
                                ]}
                              >
                                {mine ? <Check size={11} color={isMe ? '#F78C26' : '#FFFFFF'} strokeWidth={3} /> : null}
                              </View>
                              <Text style={[styles.pollOptionLabel, isMe && styles.outgoingText]} numberOfLines={2}>
                                {opt}
                              </Text>
                            </View>
                            <View style={styles.pollOptionRight}>
                              {voters.length > 0 ? (
                                <View style={styles.pollMiniAvatars}>
                                  {voters.slice(0, 3).map((v, vIdx) => (
                                    <View
                                      key={v.id}
                                      style={[
                                        styles.pollMiniAvatar,
                                        vIdx > 0 && { marginLeft: -5 },
                                        isMe ? styles.pollMiniAvatarMe : styles.pollMiniAvatarOther,
                                      ]}
                                    >
                                      {v.avatar_url ? (
                                        <Image source={{ uri: v.avatar_url }} style={styles.pollMiniAvatarImg} contentFit="cover" />
                                      ) : (
                                        <Text style={[styles.pollMiniAvatarText, isMe && styles.outgoingText]}>
                                          {v.nombre.charAt(0).toUpperCase()}
                                        </Text>
                                      )}
                                    </View>
                                  ))}
                                </View>
                              ) : null}
                              <Text style={[styles.pollOptionCount, isMe && styles.pollOptionCountMe]}>
                                {voteCount}
                              </Text>
                            </View>
                          </View>
                          <View style={[styles.pollBarTrack, isMe ? styles.pollBarTrackMe : styles.pollBarTrackOther]}>
                            <View
                              style={[
                                styles.pollBarFill,
                                isMe ? styles.pollBarFillMe : styles.pollBarFillOther,
                                { width: `${pct}%` },
                              ]}
                            />
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={[styles.meta, styles.pollMeta]}>
                    {pinned ? <Pin size={11} color={outgoingColor} accessibilityLabel={c.pinStatus} /> : null}
                    <Text style={[styles.time, outgoingText]}>{timeLabel}</Text>
                    {isMe ? <CheckCheck size={13} color={outgoingColor} /> : null}
                  </View>
                </View>
                <Pressable
                  onPress={() => setPollModalOpen(true)}
                  style={({ pressed }) => [
                    styles.pollViewVotesBtn,
                    isMe ? styles.pollViewVotesBtnMe : styles.pollViewVotesBtnOther,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={[styles.pollViewVotesText, isMe ? styles.outgoingText : styles.pollViewVotesTextOther]}>
                    {language === 'en' ? 'View votes' : 'Ver votos'}
                  </Text>
                </Pressable>
              </View>
            );
          }
          if (message.contenido && message.tipo !== 'archivo') {
            return count ? <EmojiOnlyMessage text={message.contenido} size={getEmojiMessageSize(count)} /> : <EmojiText text={message.contenido} style={[styles.text, outgoingText]} size={20} />;
          }
          return null;
        })()}
        {!isPollCard ? <View style={styles.meta}>{pinned ? <Pin size={11} color={outgoingColor} accessibilityLabel={c.pinStatus} /> : null}<Text style={[styles.time, outgoingText]}>{new Date(message.created_at).toLocaleTimeString(language === 'es' ? 'es-MX' : 'en-US', { hour: '2-digit', minute: '2-digit' })}</Text>{isMe ? (isPending ? <Clock size={12} color={isDocument ? P.accent : outgoingColor} /> : <CheckCheck size={13} color={isDocument ? P.accent : outgoingColor} />) : null}</View> : null}
        {hasVisibleReactions ? <View style={[styles.reactions, isMe ? styles.reactionsMe : styles.reactionsOther]}><View style={styles.reactionsBubble}>{visibleReactions.map(([emoji, reaction]) => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`${c.react} ${emoji}, ${reaction.count}`} accessibilityState={{ selected: reaction.mine }} onPress={() => onReaction(message.id, emoji)} onLongPress={select} delayLongPress={350} style={[styles.reaction, reaction.mine && styles.myReaction]}><FluentEmoji emoji={emoji} size={19} />{reaction.count > 1 ? <Text style={styles.reactionCount}>{reaction.count}</Text> : null}</Pressable>)}</View></View> : null}
      </View>
    </View>
    </Animated.View>
  </Pressable></View></GestureDetector>
  {isPollCard && pollMatch ? (
    <Modal visible={pollModalOpen} transparent animationType="fade" onRequestClose={() => setPollModalOpen(false)}>
      <Pressable style={styles.pollModalBackdrop} onPress={() => setPollModalOpen(false)}>
        <Pressable style={styles.pollModalCard} onPress={() => {}}>
          <View style={styles.pollModalHeader}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.pollModalTitle} numberOfLines={2}>{pollMatch[1]}</Text>
              <Text style={styles.pollModalSub}>
                {(() => {
                  const map = new Map(reactions);
                  const total = pollOptions.reduce((sum, _, i) => sum + (map.get(POLL_EMOJIS[i])?.count || 0), 0);
                  return `${total} ${total === 1 ? (language === 'en' ? 'vote' : 'voto') : (language === 'en' ? 'votes' : 'votos')}`;
                })()}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setPollModalOpen(false)} style={styles.pollModalClose} hitSlop={8}>
              <X size={18} color={P.slate} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.pollModalBody}>
            {pollOptions.map((opt, idx) => {
              const info = new Map(reactions).get(POLL_EMOJIS[idx]);
              const voters = info?.voters || [];
              const countVotes = info?.count || 0;
              return (
                <View key={idx} style={styles.pollModalOptionBlock}>
                  <View style={styles.pollModalOptionHeader}>
                    <Text style={styles.pollModalOptionTitle}>{opt}</Text>
                    <Text style={styles.pollModalOptionCount}>
                      {countVotes} {countVotes === 1 ? (language === 'en' ? 'vote' : 'voto') : (language === 'en' ? 'votes' : 'votos')}
                    </Text>
                  </View>
                  {voters.length > 0 ? (
                    voters.map((v) => (
                      <View key={v.id} style={styles.pollModalVoterRow}>
                        <View style={styles.pollModalVoterAvatar}>
                          {v.avatar_url ? (
                            <Image source={{ uri: v.avatar_url }} style={styles.pollMiniAvatarImg} contentFit="cover" />
                          ) : (
                            <Text style={styles.pollModalVoterInitial}>{v.nombre.charAt(0).toUpperCase()}</Text>
                          )}
                        </View>
                        <Text style={styles.pollModalVoterName}>{v.nombre}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.pollModalEmpty}>{language === 'en' ? 'No votes yet' : 'Sin votos aún'}</Text>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  ) : null}
  </>;
});
const styles = StyleSheet.create({
  document: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 160, maxWidth: '100%', minHeight: 52 },
  documentBubble: { backgroundColor: P.white, borderColor: P.line, borderTopRightRadius: 12, borderTopLeftRadius: 12 },
  documentCard: { width: 226, maxWidth: '100%' },
  documentTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  documentFileName: { fontFamily: 'Outfit_600SemiBold', fontSize: 13, lineHeight: 17, color: P.ink },
  documentMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, flexShrink: 1, overflow: 'hidden' },
  documentMetaText: { fontFamily: 'Outfit_500Medium', fontSize: 10, color: P.slate, flexShrink: 0 },
  documentDot: { fontSize: 9, color: P.slate, flexShrink: 0 },
  documentTypeLabel: { fontFamily: 'Outfit_400Regular', fontSize: 10, color: P.slate, flexShrink: 1 },
  documentBody: { flex: 1, minWidth: 0, justifyContent: 'center', overflow: 'hidden' },
  documentDivider: { height: 1, backgroundColor: P.line, marginTop: 8, marginBottom: 6 },
  documentActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  docPreviewBtn: { flex: 1, height: 30, borderRadius: 7, backgroundColor: 'rgba(52, 62, 72, 0.04)', alignItems: 'center', justifyContent: 'center' },
  locationCard: { width: 226, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: P.line, backgroundColor: P.white, marginBottom: 4 },
  locationMapBox: { height: 120, backgroundColor: '#E2E8F0', overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: P.line },
  locationFooter: { paddingHorizontal: 10, paddingVertical: 8 },
  locationTitle: { fontFamily: 'Outfit_600SemiBold', fontSize: 12.5, color: P.ink },
  pollBubble: { padding: 0, overflow: 'hidden' },
  pollContainer: { width: 248, maxWidth: '100%' },
  pollBody: { paddingHorizontal: 13, paddingTop: 11, paddingBottom: 8 },
  pollQuestionText: { fontFamily: 'Outfit_700Bold', fontSize: 15, color: P.ink, lineHeight: 20 },
  pollSubtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, marginBottom: 11 },
  pollSubtitleText: { fontFamily: 'Outfit_400Regular', fontSize: 11.5, color: P.slate },
  pollSubtitleTextMe: { color: 'rgba(255,255,255,0.85)' },
  pollOptionsList: { gap: 10 },
  pollOptionItem: { gap: 5 },
  pollOptionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pollOptionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  pollOptionRight: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  pollCheckCircle: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.75, alignItems: 'center', justifyContent: 'center' },
  pollCheckCircleMe: { borderColor: 'rgba(255,255,255,0.65)', backgroundColor: 'transparent' },
  pollCheckCircleOther: { borderColor: '#CBD5E1', backgroundColor: P.white },
  pollCheckCircleActiveMe: { borderColor: '#FFFFFF', backgroundColor: '#FFFFFF' },
  pollCheckCircleActiveOther: { borderColor: '#F78C26', backgroundColor: '#F78C26' },
  pollOptionLabel: { flex: 1, fontFamily: 'Outfit_500Medium', fontSize: 13.5, color: P.ink },
  pollMiniAvatars: { flexDirection: 'row', alignItems: 'center' },
  pollMiniAvatar: { width: 16, height: 16, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  pollMiniAvatarMe: { borderColor: '#F78C26', backgroundColor: 'rgba(255,255,255,0.28)' },
  pollMiniAvatarOther: { borderColor: '#FFFFFF', backgroundColor: '#FFEDD5' },
  pollMiniAvatarImg: { width: '100%', height: '100%' },
  pollMiniAvatarText: { fontFamily: 'Outfit_700Bold', fontSize: 8, color: '#F78C26' },
  pollOptionCount: { fontFamily: 'Outfit_600SemiBold', fontSize: 12, color: P.slate },
  pollOptionCountMe: { color: 'rgba(255,255,255,0.95)' },
  pollBarTrack: { height: 6, borderRadius: 3, overflow: 'hidden', width: '100%' },
  pollBarTrackMe: { backgroundColor: 'rgba(255,255,255,0.25)' },
  pollBarTrackOther: { backgroundColor: '#E2E8F0' },
  pollBarFill: { height: '100%', borderRadius: 3 },
  pollBarFillMe: { backgroundColor: '#FFFFFF' },
  pollBarFillOther: { backgroundColor: '#F78C26' },
  pollMeta: { marginTop: 8 },
  pollViewVotesBtn: { borderTopWidth: 1, paddingVertical: 9, alignItems: 'center', justifyContent: 'center' },
  pollViewVotesBtnMe: { borderTopColor: 'rgba(255,255,255,0.22)' },
  pollViewVotesBtnOther: { borderTopColor: P.line },
  pollViewVotesText: { fontFamily: 'Outfit_600SemiBold', fontSize: 13 },
  pollViewVotesTextOther: { color: '#F78C26' },
  pollModalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  pollModalCard: { width: '100%', maxWidth: 360, maxHeight: '72%', backgroundColor: P.white, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: P.line },
  pollModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: P.line },
  pollModalTitle: { fontFamily: 'Outfit_700Bold', fontSize: 15, color: P.ink },
  pollModalSub: { fontFamily: 'Outfit_400Regular', fontSize: 11.5, color: P.slate, marginTop: 2 },
  pollModalClose: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  pollModalBody: { paddingHorizontal: 16, paddingVertical: 6 },
  pollModalOptionBlock: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 6 },
  pollModalOptionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pollModalOptionTitle: { flex: 1, fontFamily: 'Outfit_600SemiBold', fontSize: 13, color: P.ink },
  pollModalOptionCount: { fontFamily: 'Outfit_600SemiBold', fontSize: 11.5, color: '#F78C26' },
  pollModalVoterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  pollModalVoterAvatar: { width: 24, height: 24, borderRadius: 12, overflow: 'hidden', backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center' },
  pollModalVoterInitial: { fontFamily: 'Outfit_700Bold', fontSize: 10.5, color: '#F78C26' },
  pollModalVoterName: { fontFamily: 'Outfit_400Regular', fontSize: 13, color: P.ink },
  pollModalEmpty: { fontFamily: 'Outfit_400Regular', fontSize: 12, color: P.slate },
  docPreviewBtnText: { fontFamily: 'Outfit_500Medium', fontSize: 11, color: P.slate },
  docDownloadBtn: { width: 30, height: 30, borderRadius: 7, backgroundColor: 'rgba(52, 62, 72, 0.04)', alignItems: 'center', justifyContent: 'center' },
  swipeContainer: { position: 'relative', width: '100%', minHeight: 44 }, selected: { backgroundColor: P.wash, borderRadius: 8 }, replyHint: { position: 'absolute', left: 10, top: '40%' },
  avatar: { width: 32, height: 32, borderRadius: 10, overflow: 'hidden', backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center', marginRight: 6 }, avatarImg: { width: '100%', height: '100%' }, avatarText: { fontFamily: 'Outfit_700Bold', fontSize: 12, color: '#F78C26' }, avatarSpacer: { width: 32, marginRight: 6 },
  row: { marginTop: 6, marginBottom: 4, flexDirection: 'row', gap: 4, alignItems: 'flex-start' }, rowGrouped: { marginTop: 1, marginBottom: 2 }, rowWithReactions: { marginBottom: 18 }, rowMe: { flexDirection: 'row-reverse' }, rowOther: { flexDirection: 'row' }, message: { maxWidth: '82%', position: 'relative' }, bubble: { padding: 10, borderRadius: 12, borderWidth: 1, gap: 6, position: 'relative' }, incoming: { backgroundColor: P.white, borderColor: P.line, borderTopLeftRadius: 3 }, incomingGrouped: { borderTopLeftRadius: 12 }, outgoing: { backgroundColor: P.accent, borderColor: P.accent, borderTopRightRadius: 3 }, outgoingGrouped: { borderTopRightRadius: 12 }, noBubble: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0 },
  sender: { fontFamily: 'Outfit_600SemiBold', color: '#F78C26', fontSize: 12 }, senderInReply: { paddingHorizontal: 5, paddingTop: 2 }, text: { fontFamily: 'Outfit_400Regular', fontSize: 15, lineHeight: 23, color: P.ink }, meta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 4, marginLeft: 12 }, time: { fontFamily: 'Outfit_400Regular', fontSize: 10, color: P.slate }, image: { width: 230, maxWidth: '100%', height: 210, borderRadius: 8 }, sticker: { width: 128, height: 128 },
  video: { width: 226, maxWidth: '100%', height: 154, backgroundColor: '#1E293B', alignItems: 'center', justifyContent: 'center', borderRadius: 10, overflow: 'hidden', position: 'relative' },
  videoPlayBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(247, 140, 38, 0.94)', alignItems: 'center', justifyContent: 'center', paddingLeft: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 5, elevation: 3 },
  videoMetaPill: { position: 'absolute', bottom: 6, left: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: 'rgba(15, 23, 42, 0.76)' },
  videoMetaText: { color: P.white, fontFamily: 'Outfit_500Medium', fontSize: 10 },
  outgoingText: { color: P.white },
  replyBubble: { padding: 5, gap: 8 }, quote: { alignSelf: 'stretch', minWidth: 140 }, options: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  reactions: { position: 'absolute', bottom: -14, zIndex: 10 },
  reactionsMe: { left: 8 },
  reactionsOther: { left: 8 },
  reactionsBubble: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6, minWidth: 32, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#000', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.12, shadowRadius: 2.5, elevation: 3 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  myReaction: { transform: [{ scale: 1.05 }] },
  reactionCount: { color: P.slate, fontSize: 11, fontFamily: 'Outfit_600SemiBold' }, highlight: { borderWidth: 2, borderColor: P.accent, borderRadius: 14, padding: 2 },
});
