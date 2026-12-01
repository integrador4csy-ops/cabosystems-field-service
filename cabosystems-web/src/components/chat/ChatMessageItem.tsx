import { FluentEmoji, EmojiText } from './FluentEmoji';
import { getEmojiOnlyCount, getEmojiMessageSize } from '../../lib/emoji';
import { useTranslation } from '../../context/LanguageContext';
import React, { useState } from 'react';
import { MessageActions } from './MessageActions';
import { ReplyPreview } from './ReplyPreview';
import { ChatAudioPlayer } from './ChatAudioPlayer';
import { ChatVideoPlayer } from './ChatVideoPlayer';
import { ChatSystemMessage } from './ChatSystemMessage';
import {
  FileText,
  FileSpreadsheet,
  FileArchive,
  FileCode,
  FileImage,
  Pin,
  CheckCheck,
  Maximize2,
  Download,
  MapPin,
  Check,
  CheckCircle2,
  X,
} from 'lucide-react';
import { getDocumentInfo } from '../../lib/chatDocumentTypes';
import { downloadRemoteFile } from '../../lib/fileDownload';
import type { ChatMessage } from '../../types/chat';

interface ChatMessageItemProps {
  message: ChatMessage;
  currentUserId: string;
  startsSenderGroup?: boolean;
  isGlobalAdmin: boolean;
  onImageClick: (url: string, caption?: string | null) => void;
  onDocumentClick?: (doc: { url: string; fileName?: string; fileSize?: number; mimeType?: string }) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onReply: (message: ChatMessage) => void;
  onPin: (message: ChatMessage) => void;
  onJumpToMessage: (id: string) => void;
  onError: () => void;
  pinned: boolean;
  canUnpin: boolean;
}


export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({
  message,
  currentUserId,
  startsSenderGroup = true,
  isGlobalAdmin,
  onImageClick,
  onDocumentClick,
  onToggleReaction,
  onDeleteMessage, onReply, onPin, onJumpToMessage, onError, pinned, canUnpin,
}) => {
  const { t, locale } = useTranslation();

  const [pollModalOpen, setPollModalOpen] = useState(false);

  const emojiCount = message.tipo === 'texto' ? getEmojiOnlyCount(message.contenido || '') : 0;
  const isEmojiOnly = emojiCount > 0;

  const isMe = message.remitente_id === currentUserId;
  const canDelete = isMe || isGlobalAdmin;
  const tailClass = startsSenderGroup && !isEmojiOnly && message.tipo !== 'sticker' ? (isMe ? 'chat-tail-outgoing' : 'chat-tail-incoming') : '';

  const senderProfile = message.profiles;
  const senderName = isMe ? t("Tú") : senderProfile?.nombre || t("Técnico CaboSystems");
  const initials = (senderProfile?.nombre || 'T')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const timeFormatted = new Date(message.created_at).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (message.tipo === 'sistema') {
    return (
      <ChatSystemMessage
        message={message}
        timeFormatted={timeFormatted}
        onImageClick={onImageClick}
      />
    );
  }

  // Aggregate reactions by emoji
  const reactionCounts: { [emoji: string]: { count: number; hasMe: boolean; names: string[]; voters: { id: string; nombre: string; avatar_url?: string | null }[] } } = {};
  (message.reacciones || []).forEach((r) => {
    if (!reactionCounts[r.emoji]) {
      reactionCounts[r.emoji] = { count: 0, hasMe: false, names: [], voters: [] };
    }
    reactionCounts[r.emoji].count += 1;
    if (r.profile_id === currentUserId) {
      reactionCounts[r.emoji].hasMe = true;
    }
    if (r.profiles?.nombre) {
      reactionCounts[r.emoji].names.push(r.profiles.nombre);
    }
    reactionCounts[r.emoji].voters.push({
      id: r.profile_id,
      nombre: r.profiles?.nombre || (r.profile_id === currentUserId ? t('Tú') : t('Usuario')),
      avatar_url: r.profiles?.avatar_url ?? null,
    });
  });
  const mapMatch = message.tipo === 'texto' ? (message.contenido || '').match(/https?:\/\/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) : null;
  const POLL_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
  const pollMatch = !mapMatch && message.tipo === 'texto'
    ? (message.contenido || '').match(/^📊\s*(?:Poll|Encuesta):\s*(.+)\n([\s\S]+)$/)
    : null;
  const pollOptions = pollMatch
    ? pollMatch[2].split('\n').map((l) => l.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean).slice(0, 4)
    : [];
  const isPollCard = Boolean(pollMatch && pollOptions.length >= 2);
  const pollVotes = isPollCard
    ? pollOptions.map((_, idx) => {
        const key = POLL_EMOJIS[idx];
        const info = reactionCounts[key];
        return {
          count: info?.count || 0,
          hasMe: Boolean(info?.hasMe),
          emoji: key,
          voters: info?.voters || [],
        };
      })
    : [];
  const totalPollVotes = pollVotes.reduce((sum, v) => sum + v.count, 0);
  const visibleReactionEntries = Object.entries(reactionCounts).filter(
    ([emoji]) => !isPollCard || !POLL_EMOJIS.includes(emoji)
  );
  const hasReactions = visibleReactionEntries.length > 0;
  const insideSenderName = !isMe && startsSenderGroup ? (
    <div className="text-[11px] font-bold text-brand-600 mb-1 pr-6 truncate">
      {senderName}
    </div>
  ) : null;
  const bodySenderName = !message.reply ? insideSenderName : null;

  return (
    <div
      id={`chat-message-${message.id}`}
      className={`group/msg relative flex gap-2.5 ${startsSenderGroup ? 'mt-3 mb-0.5' : 'my-0.5'} items-end transition-all ${
        isMe ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Avatar (only on first message of consecutive sender group) */}
      {!isMe ? (
        startsSenderGroup ? (
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-brand-500 text-xs font-bold shrink-0 overflow-hidden mb-1 shadow-2xs">
            {senderProfile?.avatar_url ? (
              <img
                src={senderProfile.avatar_url}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
        ) : (
          <div className="w-8 shrink-0" aria-hidden="true" />
        )
      ) : null}

      {/* Message Bubble Container */}
      <div className={`flex flex-col max-w-[calc(100%-80px)] sm:max-w-[72%] md:max-w-[64%] relative ${isMe ? 'items-end' : 'items-start'}`}>
        {/* Bubble Body with Action Toolbar in corner */}
        <div data-message-bubble className={`chat-bubble-body relative ${message.reply ? `chat-reply-bubble ${isMe ? 'chat-reply-outgoing' : 'chat-reply-incoming'} ${tailClass}` : ''} ${hasReactions ? 'mb-4' : ''}`}>
          <div className={`absolute z-10 ${isEmojiOnly ? (isMe ? 'top-0 -left-7' : 'top-0 -right-7') : 'top-1.5 right-1.5'}`}>
            <MessageActions
              message={message}
              canDelete={canDelete}
              pinned={pinned}
              canUnpin={canUnpin}
              onReply={() => onReply(message)}
              onPin={() => onPin(message)}
              onDelete={() => onDeleteMessage(message.id)}
              onReaction={(emoji) => onToggleReaction(message.id, emoji)}
              onError={onError}
              triggerClassName={
                message.tipo === 'imagen' || message.tipo === 'video'
                  ? "message-options-trigger flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:opacity-100 transition-colors cursor-pointer"
                  : isMe && !isEmojiOnly
                  ? "message-options-trigger flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/15 text-white hover:bg-black/25 focus-visible:opacity-100 transition-colors cursor-pointer"
                  : message.reply
                  ? "message-options-trigger message-options-reply flex h-6 w-6 shrink-0 items-center justify-center rounded-full focus-visible:opacity-100 transition-colors cursor-pointer"
                  : "message-options-trigger flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:opacity-100 transition-colors cursor-pointer bg-white/80 shadow-2xs"
              }
            />
          </div>
          {message.reply && insideSenderName ? <div className="px-2 pt-1 pb-0.5">{insideSenderName}</div> : null}
          {message.reply && <button type="button" onClick={() => onJumpToMessage(message.reply!.id)} className="chat-inline-quote block w-full max-w-full" aria-label={t('Ver mensaje original')}>
            <ReplyPreview message={message.reply} currentUserId={currentUserId} />
          </button>}

          {message.tipo === 'audio' && message.media_url && (
            <div className={`relative ${message.reply ? '' : tailClass} rounded-2xl p-2.5 shadow-2xs ${
              isMe
                ? 'bg-brand-500 text-white rounded-tr-xs'
                : 'bg-white border border-slate-200 text-[#343e48] rounded-tl-xs'
            }`}>
              {bodySenderName}
              <ChatAudioPlayer
                src={message.media_url}
                isMe={isMe}
                duration={message.media_meta?.duration}
              />
              <div className={`flex items-center justify-end gap-1 mt-1 text-[10px] select-none ${
                isMe ? 'text-white/85' : 'text-slate-400'
              }`}>
                <span>{timeFormatted}</span>
                {pinned && <Pin size={10} className={isMe ? 'text-white/85' : 'text-slate-400'} />}
                {isMe && <CheckCheck size={12} className={isMe ? 'text-white' : 'text-brand-500'} />}
              </div>
            </div>
          )}
          {message.tipo === 'archivo' && message.media_url && (() => {
            const docInfo = getDocumentInfo(message.media_meta?.fileName, message.media_meta?.mimeType, message.media_url);
            const renderDocIcon = () => {
              switch (docInfo.category) {
                case 'excel':
                  return <FileSpreadsheet size={22} style={{ color: docInfo.primaryColor }} />;
                case 'archive':
                  return <FileArchive size={22} style={{ color: docInfo.primaryColor }} />;
                case 'image':
                  return <FileImage size={22} style={{ color: docInfo.primaryColor }} />;
                case 'text':
                  return <FileCode size={22} style={{ color: docInfo.primaryColor }} />;
                default:
                  return <FileText size={22} style={{ color: docInfo.primaryColor }} />;
              }
            };
            const fileName = message.media_meta?.fileName || message.contenido || t('Documento');
            const fileSize = message.media_meta?.fileSize;
            const mimeType = message.media_meta?.mimeType;

            const handleOpenPreview = () => {
              if (onDocumentClick) {
                onDocumentClick({
                  url: message.media_url!,
                  fileName,
                  fileSize,
                  mimeType,
                });
              } else {
                window.open(message.media_url!, '_blank', 'noopener,noreferrer');
              }
            };
            const mapMatch = message.tipo === 'texto' ? (message.contenido || '').match(/https?:\/\/maps\.google\.com\/\?q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) : null;
  const POLL_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
  const pollMatch = !mapMatch && message.tipo === 'texto'
    ? (message.contenido || '').match(/^📊\s*(?:Poll|Encuesta):\s*(.+)\n([\s\S]+)$/)
    : null;
  const pollOptions = pollMatch
    ? pollMatch[2].split('\n').map((l) => l.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean).slice(0, 4)
    : [];
  const isPollCard = Boolean(pollMatch && pollOptions.length >= 2);
  const pollVotes = isPollCard
    ? pollOptions.map((_, idx) => {
        const key = POLL_EMOJIS[idx];
        const info = reactionCounts[key];
        return { count: info?.count || 0, hasMe: Boolean(info?.hasMe), emoji: key };
      })
    : [];
  const totalPollVotes = pollVotes.reduce((sum, v) => sum + v.count, 0);
  const visibleReactionEntries = Object.entries(reactionCounts).filter(
    ([emoji]) => !isPollCard || !POLL_EMOJIS.includes(emoji)
  );

  return (
              <div className={`relative ${!message.reply && tailClass ? "chat-tail-incoming" : ""} flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[#343e48] shadow-2xs max-w-sm`}>
                {bodySenderName}
                <div
                  className="flex items-center gap-3 cursor-pointer group/doc hover:opacity-90 transition-opacity pr-6"
                  onClick={handleOpenPreview}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenPreview();
                    }
                  }}
                  title={fileName}
                >
                  <div
                    className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border"
                    style={{ backgroundColor: docInfo.bgColor, borderColor: docInfo.borderColor }}
                  >
                    {renderDocIcon()}
                    <span
                      className="absolute -bottom-1.5 px-1 py-0.2 rounded text-[7.5px] font-bold text-white uppercase tracking-wider"
                      style={{ backgroundColor: docInfo.primaryColor }}
                    >
                      {docInfo.badgeLabel}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#1e293b] group-hover/doc:text-brand-500 transition-colors" title={fileName}>
                      {fileName}
                    </span>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <span>
                        {fileSize
                          ? (fileSize > 1024 * 1024
                              ? (fileSize / (1024 * 1024)).toFixed(1) + ' MB'
                              : (fileSize / 1024).toFixed(0) + ' KB')
                          : docInfo.badgeLabel}
                      </span>
                      <span>•</span>
                      <span className="truncate">{docInfo.typeName}</span>
                    </div>
                  </div>
                </div>

                {/* Renglón de acciones: Preview y Descarga */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleOpenPreview}
                    className="flex flex-1 items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                  >
                    <span>{t('Vista previa')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void downloadRemoteFile(message.media_url!, fileName);
                    }}
                    className="flex items-center justify-center p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                    title={t('Descargar archivo')}
                  >
                    <Download size={15} />
                  </button>
                </div>

                {/* Renglón extra: Palomitas/Hora */}
                <div className="flex items-center justify-end pt-1 text-[10px] text-slate-400 select-none">
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span>{timeFormatted}</span>
                    {pinned && <Pin size={10} className="text-slate-400" />}
                    {isMe && <CheckCheck size={12} className="text-brand-500" />}
                  </div>
                </div>

                {/* Emoji sobresaliendo en la esquina inferior izquierda */}
                {Object.keys(reactionCounts).length > 0 && (
                  <div className="absolute -bottom-2.5 left-3 z-20">
                    <div className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 shadow-md border border-slate-200/90 text-slate-700">
                      {Object.entries(reactionCounts).map(([emoji, { count, hasMe, names }]) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => onToggleReaction(message.id, emoji)}
                          title={names.join(', ')}
                          className={`flex items-center justify-center min-w-[18px] h-5 transition-transform hover:scale-125 cursor-pointer ${
                            hasMe ? 'text-brand-500 font-bold' : 'text-slate-600'
                          }`}
                        >
                          <FluentEmoji emoji={emoji} size={15} />
                          {count > 1 && <span className="text-[10px] font-bold ml-1">{count}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          {/* Type: Image */}
          {message.tipo === 'imagen' && message.media_url && (
            <button
              type="button"
              onClick={() => onImageClick(message.media_url!, message.contenido)}
              aria-label={t("Ver evidencia fotográfica")}
              className="relative block cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-left shadow-2xs group/img"
            >
              {insideSenderName && <div className="px-3 pt-2 pb-1">{bodySenderName}</div>}
              <img
                src={message.media_url}
                alt={t("Evidencia fotográfica")}
                loading="lazy"
                decoding="async"
                className="max-h-72 w-auto max-w-full rounded-2xl object-cover transition-transform duration-200 group-hover/img:scale-102"
              />
              <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/20 transition-all flex items-center justify-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover/img:opacity-100 transition-opacity shadow-lg">
                  <Maximize2 size={16} aria-hidden="true" />
                </div>
              </div>
              <div className="absolute bottom-1.5 right-1.5 z-10 flex items-center gap-1 rounded-md bg-black/60 backdrop-blur-xs px-1.5 py-0.5 text-[10px] text-white select-none">
                <span>{timeFormatted}</span>
                {pinned && <Pin size={10} className="text-white/80" aria-hidden="true" />}
                {isMe && <CheckCheck size={12} className="text-white" aria-hidden="true" />}
              </div>
            </button>
          )}

          {/* Type: Video */}
          {message.tipo === 'video' && message.media_url && (
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-black shadow-xs max-w-sm">
              {insideSenderName && <div className="bg-white px-3 pt-2 pb-1">{bodySenderName}</div>}
              <ChatVideoPlayer src={message.media_url} />
              <div className="absolute bottom-1.5 right-1.5 z-10 flex items-center gap-1 rounded-md bg-black/60 backdrop-blur-xs px-1.5 py-0.5 text-[10px] text-white select-none pointer-events-none">
                <span>{timeFormatted}</span>
                {pinned && <Pin size={10} className="text-white/80" />}
                {isMe && <CheckCheck size={12} className="text-white" />}
              </div>
            </div>
          )}

          {/* Type: Sticker */}
          {message.tipo === 'sticker' && message.media_url && (
            <div className="py-1">
              {bodySenderName}
              <img
                src={message.media_url}
                alt={t("Sticker")}
                width={112}
                height={112}
                loading="lazy"
                decoding="async"
                className="h-28 w-28 object-contain"
              />
              <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 select-none">
                <span>{timeFormatted}</span>
                {pinned && <Pin size={10} className="text-slate-400" />}
                {isMe && <CheckCheck size={12} className="text-brand-500" />}
              </div>
            </div>
          )}

          {/* Type: Interactive Poll Card */}
          {isPollCard && pollMatch ? (
            <div
              className={`w-[272px] sm:w-[288px] overflow-hidden rounded-2xl shadow-2xs ${message.reply ? '' : tailClass} ${
                isMe
                  ? 'bg-brand-500 text-white rounded-tr-xs'
                  : 'bg-white border border-slate-200 text-slate-900 rounded-tl-xs'
              }`}
            >
              <div className="px-3.5 pt-3 pb-2">
                {bodySenderName}
                <p className={`text-[15px] font-bold leading-snug pr-6 ${isMe ? 'text-white' : 'text-slate-900'}`}>
                  {pollMatch[1]}
                </p>
                <div className={`mt-1 mb-3 flex items-center gap-1.5 text-[11.5px] ${isMe ? 'text-white/85' : 'text-slate-400'}`}>
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span>{t('Selecciona una opción.')}</span>
                </div>
                <div className="space-y-2.5">
                  {pollOptions.map((opt, idx) => {
                    const vote = pollVotes[idx];
                    const pct = totalPollVotes > 0 ? Math.round((vote.count / totalPollVotes) * 100) : 0;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onToggleReaction(message.id, vote.emoji)}
                        className="w-full text-left cursor-pointer group focus:outline-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                                vote.hasMe
                                  ? isMe
                                    ? 'border-white bg-white text-[#F78C26]'
                                    : 'border-[#F78C26] bg-[#F78C26] text-white'
                                  : isMe
                                  ? 'border-white/60 bg-transparent group-hover:border-white'
                                  : 'border-slate-300 bg-white group-hover:border-[#F78C26]/70'
                              }`}
                            >
                              {vote.hasMe && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span className={`text-[13.5px] font-medium truncate ${isMe ? 'text-white' : 'text-slate-800'}`}>
                              {opt}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {vote.voters.length > 0 && (
                              <div className="flex -space-x-1.5">
                                {vote.voters.slice(0, 3).map((v) => (
                                  <span
                                    key={v.id}
                                    title={v.nombre}
                                    className={`flex h-4 w-4 items-center justify-center rounded-full overflow-hidden text-[8px] font-bold ring-[1.5px] ${
                                      isMe ? 'ring-[#F78C26] bg-white/25 text-white' : 'ring-white bg-orange-100 text-[#F78C26]'
                                    }`}
                                  >
                                    {v.avatar_url ? (
                                      <img src={v.avatar_url} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                      v.nombre.charAt(0).toUpperCase()
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                            <span className={`text-xs font-semibold tabular-nums ${isMe ? 'text-white/95' : 'text-slate-600'}`}>
                              {vote.count}
                            </span>
                          </div>
                        </div>
                        <div className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${isMe ? 'bg-white/25' : 'bg-slate-200/80'}`}>
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${isMe ? 'bg-white' : 'bg-[#F78C26]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className={`mt-2.5 flex items-center justify-end gap-1 text-[10px] select-none ${isMe ? 'text-white/85' : 'text-slate-400'}`}>
                  <span>{timeFormatted}</span>
                  {pinned && <Pin size={10} className={isMe ? 'text-white/85' : 'text-slate-400'} />}
                  {isMe && <CheckCheck size={12} className="text-white" />}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPollModalOpen(true)}
                className={`w-full border-t py-2 text-center text-[13px] font-semibold transition-colors cursor-pointer ${
                  isMe
                    ? 'border-white/20 text-white hover:bg-white/10'
                    : 'border-slate-100 text-[#F78C26] hover:bg-orange-50/50'
                }`}
              >
                {t('Ver votos')}
              </button>
            </div>
          ) : mapMatch ? (
            <a
              href={mapMatch[0]}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition-shadow hover:shadow-md"
            >
              {insideSenderName && <div className="px-3 pt-2 pb-1">{bodySenderName}</div>}
              <div className="relative h-32 w-full bg-slate-100 overflow-hidden">
                <iframe
                  title={t('Ubicación actual')}
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(`${mapMatch[1]},${mapMatch[2]}`)}&z=16&output=embed`}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full w-full border-0 pointer-events-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">{t('Ubicación actual')}</p>
                </div>
                <div className="flex items-center gap-1 text-slate-400 shrink-0">
                  <span className="text-[10px] font-medium">{timeFormatted}</span>
                  {isMe && <CheckCheck size={12} className="text-brand-500" />}
                </div>
              </div>
            </a>
          ) : Boolean(message.contenido) && message.tipo !== 'archivo' && (
            <div
              className={isEmojiOnly ? 'emoji-only-message py-1' : `relative ${message.reply ? '' : tailClass} rounded-2xl px-3.5 pt-2 pb-1.5 text-xs shadow-2xs break-words ${
                message.tipo !== 'texto' ? 'mt-1.5' : ''
              } ${
                isMe
                  ? 'bg-brand-500 text-white font-medium'
                  : 'bg-white border border-slate-200 text-[#343e48] font-normal'
              }`}
            >
              {bodySenderName}
              <div className="whitespace-pre-wrap leading-relaxed pr-5">
                <EmojiText text={message.contenido || ''} size={isEmojiOnly ? getEmojiMessageSize(emojiCount) : 20} />
              </div>
              <div className={`flex items-center justify-end gap-1.5 mt-1 select-none leading-none ${
                isMe && !isEmojiOnly ? 'text-white/85' : 'text-slate-400'
              }`}>
                <span className="text-[10px] font-medium">{timeFormatted}</span>
                {pinned && <Pin size={10} className={isMe && !isEmojiOnly ? 'text-white/85' : 'text-slate-400'} aria-label={t("Mensaje fijado")} />}
                {isMe && <CheckCheck size={13} className={isMe && !isEmojiOnly ? 'text-white' : 'text-brand-500'} />}
              </div>
            </div>
          )}

          {/* Reaction Emoji: circular badge with white background overlapping the bottom left (for non-file messages) */}
          {visibleReactionEntries.length > 0 && message.tipo !== 'archivo' && (
            <div className="absolute -bottom-2.5 left-2.5 z-20">
              <div className="flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 shadow-md border border-slate-200/90 text-slate-700">
                {visibleReactionEntries.map(([emoji, { count, hasMe, names }]) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onToggleReaction(message.id, emoji)}
                    title={names.join(', ')}
                    className={`flex items-center justify-center min-w-[20px] h-5 transition-transform hover:scale-125 cursor-pointer ${
                      hasMe ? 'text-brand-500 font-bold' : 'text-slate-600'
                    }`}
                  >
                    <FluentEmoji emoji={emoji} size={15} />
                    {count > 1 && <span className="text-[10px] font-bold ml-0.5">{count}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {pollModalOpen && isPollCard && pollMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setPollModalOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="min-w-0 pr-2">
                <p className="text-sm font-bold text-slate-900 truncate">{pollMatch[1]}</p>
                <p className="text-[11px] text-slate-400">
                  {totalPollVotes} {totalPollVotes === 1 ? t('voto') : t('votos')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPollModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                aria-label={t('Cerrar')}
              >
                <X size={16} />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 px-4 py-2">
              {pollOptions.map((opt, idx) => {
                const vote = pollVotes[idx];
                return (
                  <div key={idx} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-800">{opt}</span>
                      <span className="text-[11px] font-semibold text-[#F78C26] tabular-nums">
                        {vote.count} {vote.count === 1 ? t('voto') : t('votos')}
                      </span>
                    </div>
                    {vote.voters.length > 0 ? (
                      <div className="space-y-1.5">
                        {vote.voters.map((v) => (
                          <div key={v.id} className="flex items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full overflow-hidden bg-orange-100 text-[10px] font-bold text-[#F78C26]">
                              {v.avatar_url ? (
                                <img src={v.avatar_url} alt="" className="h-full w-full object-cover" />
                              ) : (
                                v.nombre.charAt(0).toUpperCase()
                              )}
                            </span>
                            <span className="text-xs text-slate-700 truncate">{v.nombre}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">{t('Sin votos aún')}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
