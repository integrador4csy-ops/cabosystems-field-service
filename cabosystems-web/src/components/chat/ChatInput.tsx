import { ChatPopover } from './ChatPopover';
import { ReplyPreview } from './ReplyPreview';
import { ChatAudioPlayer } from './ChatAudioPlayer';
import { useTranslation } from '../../context/LanguageContext';
import React, { lazy, Suspense, useCallback, useEffect, useState, useRef } from 'react';
const EmojiPicker = lazy(() => import('./EmojiPicker'));
import {
  Send,
  Mic, Square, Paperclip, FileText,
  Image as ImageIcon, MapPin, BarChart2,
  Video,
  Smile,
  X,
  Plus,
  Loader2,
} from 'lucide-react';
import { useVoiceNote } from '../../lib/useVoiceNote';
import { sendChatMessage } from '../../lib/chatApi';
import type { ChatMessage, ChatMessageType } from '../../types/chat';

interface ChatInputProps {
  groupId: string;
  currentUserId: string;
  isAdmin: boolean;
  soloMultimedia: boolean;
  onMessageSent: () => void;
  onTypingChange: (typing: boolean) => void;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
}



interface PendingWebMedia {
  id: string;
  file: File;
  previewUrl: string;
  tipo: ChatMessageType;
  duration?: number;
}

const MAX_PENDING_WEB_MEDIA = 10;

function detectMediaType(file: File): ChatMessageType {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'imagen';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'archivo';
}

export const ChatInput: React.FC<ChatInputProps> = ({
  groupId,
  currentUserId,
  isAdmin,
  soloMultimedia,
  onMessageSent, onTypingChange, replyTo, onCancelReply,
}) => {
  const { t, language } = useTranslation();
  const [text, setText] = useState('');
  const sendLock = useRef(false);
  const [pendingMedia, setPendingMedia] = useState<PendingWebMedia[]>([]);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [sending, setSending] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
  const closePicker = useCallback(() => setEmojiAnchor(null), []);
  const [attachAnchor, setAttachAnchor] = useState<HTMLElement | null>(null);
  const closeAttachMenu = useCallback(() => setAttachAnchor(null), []);
  const [fileAccept, setFileAccept] = useState('*/*');
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [sendError, setSendError] = useState(false);
  const [recordError, setRecordError] = useState(false);
  const pendingRef = useRef<PendingWebMedia[]>([]);
  pendingRef.current = pendingMedia;

  const enqueueFiles = useCallback((files: File[], duration?: number) => {
    const valid: PendingWebMedia[] = [];
    for (const file of files) {
      if (file.size > 50 * 1024 * 1024) {
        alert(t('El archivo supera 50 MB.'));
        continue;
      }
      valid.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        tipo: detectMediaType(file),
        duration,
      });
    }
    if (!valid.length) return;
    setPendingMedia((prev) => {
      const available = Math.max(0, MAX_PENDING_WEB_MEDIA - prev.length);
      const accepted = valid.slice(0, available);
      for (const dropped of valid.slice(available)) {
        URL.revokeObjectURL(dropped.previewUrl);
      }
      if (!accepted.length) return prev;
      setActivePreviewIndex(prev.length);
      return [...prev, ...accepted];
    });
  }, [t]);

  const voice = useVoiceNote((file, duration) => { enqueueFiles([file], duration); }, () => setRecordError(true));
  useEffect(() => {
    voice.cancel();
    setPendingMedia((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setActivePreviewIndex(0);
    setText(''); setRecordError(false); setSendError(false);
    return () => {
      onTypingChange(false);
    };
  }, [groupId, currentUserId, voice.cancel, onTypingChange]);

  useEffect(() => () => {
    pendingRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (replyTo) textareaRef.current?.focus(); }, [replyTo]);

  // When solo_multimedia is active and user is not admin, disable regular text
  const isTextBlocked = soloMultimedia && !isAdmin;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length) enqueueFiles(files);
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const collected: File[] = [];
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) collected.push(file);
        }
      }
    }
    if (!collected.length && e.clipboardData?.files?.length) {
      collected.push(...Array.from(e.clipboardData.files));
    }
    if (collected.length) {
      e.preventDefault();
      enqueueFiles(collected);
    }
  };

  const handlePickAccept = (accept: string) => {
    closeAttachMenu();
    setFileAccept(accept);
    requestAnimationFrame(() => {
      if (fileInputRef.current) {
        fileInputRef.current.accept = accept;
        fileInputRef.current.click();
      }
    });
  };

  const handleShareLocation = () => {
    closeAttachMenu();
    if (!navigator.geolocation) {
      alert(t('Tu navegador no soporta geolocalización.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (sendLock.current || sending) return;
        const { latitude, longitude } = pos.coords;
        const locLine = `https://maps.google.com/?q=${latitude},${longitude}`;
        try {
          sendLock.current = true;
          setSending(true);
          setSendError(false);
          await sendChatMessage({
            grupo_id: groupId,
            remitente_id: currentUserId,
            tipo: 'texto',
            contenido: locLine,
            reply_to_id: replyTo?.id,
          });
          onCancelReply();
          onMessageSent();
        } catch (err) {
          console.error('Error sending location:', err);
          setSendError(true);
        } finally {
          sendLock.current = false;
          setSending(false);
        }
      },
      () => alert(t('No se pudo obtener la ubicación.'))
    );
  };

  const handleInsertPoll = async () => {
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2 || sendLock.current || sending) return;
    const body = `📊 ${language === 'en' ? 'Poll' : 'Encuesta'}: ${q}\n` + opts.map((o) => `• ${o}`).join('\n');
    setPollOpen(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    try {
      sendLock.current = true;
      setSending(true);
      setSendError(false);
      await sendChatMessage({
        grupo_id: groupId,
        remitente_id: currentUserId,
        tipo: 'texto',
        contenido: body,
        reply_to_id: replyTo?.id,
      });
      onCancelReply();
      onMessageSent();
    } catch (err) {
      console.error('Error sending poll:', err);
      setSendError(true);
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  const removeMediaItem = (id: string) => {
    setPendingMedia((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((item) => item.id !== id);
      setActivePreviewIndex((idx) => Math.max(0, Math.min(idx, next.length - 1)));
      return next;
    });
  };

  const clearAllMedia = () => {
    setPendingMedia((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setActivePreviewIndex(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sendLock.current || sending || voice.recording || voice.starting) return;

    const trimmed = text.trim();
    if (!trimmed && pendingMedia.length === 0) return;

    // Solo multimedia enforcement
    if (isTextBlocked && pendingMedia.length === 0) {
      alert(t("Este grupo está configurado como Solo Multimedia. Debes adjuntar una foto o video."));
      return;
    }

    try {
      onTypingChange(false);
      sendLock.current = true;
      setSending(true);
      setSendError(false);

      if (pendingMedia.length === 0) {
        await sendChatMessage({
          grupo_id: groupId,
          remitente_id: currentUserId,
          tipo: 'texto',
          contenido: trimmed,
          reply_to_id: replyTo?.id,
        });
      } else {
        const captionIndex = pendingMedia.findIndex((m) => m.tipo === 'imagen' || m.tipo === 'video');
        let currentReplyId = replyTo?.id;

        if (trimmed && captionIndex === -1 && !isTextBlocked) {
          await sendChatMessage({
            grupo_id: groupId,
            remitente_id: currentUserId,
            tipo: 'texto',
            contenido: trimmed,
            reply_to_id: currentReplyId,
          });
          currentReplyId = undefined;
        }

        for (let i = 0; i < pendingMedia.length; i++) {
          const item = pendingMedia[i];
          await sendChatMessage({
            grupo_id: groupId,
            remitente_id: currentUserId,
            tipo: item.tipo,
            contenido: trimmed && i === captionIndex ? trimmed : undefined,
            mediaFile: item.file,
            mediaMeta: {
              fileName: item.file.name,
              fileSize: item.file.size,
              mimeType: item.file.type,
              duration: item.duration,
            },
            reply_to_id: currentReplyId,
          });
          currentReplyId = undefined;
        }
      }

      setText('');
      clearAllMedia();
      closePicker();
      onCancelReply();
      onMessageSent();
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } catch (err) {
      console.error('Error sending message:', err);
      setSendError(true);
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      handleSend();
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const input = textareaRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? start;
    setText((prev) => prev.slice(0, start) + emoji + prev.slice(end));
    closePicker();
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length); });
  };

  return (
    <div className="bg-transparent px-3 pb-3 pt-1 sm:px-4 sm:pb-4">
      {recordError && <p role="alert" className="mb-2 text-xs text-red-600">{t('No se pudo grabar. Permite el micrófono y abre la página mediante HTTPS o localhost.')}</p>}
      {sendError && <p role="alert" className="mb-2 text-xs text-red-600">{t('No se pudo enviar el mensaje. Intenta de nuevo.')}</p>}

      {/* Solo Multimedia Info Banner if active */}
      {soloMultimedia && (
        <div className="mb-2.5 flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-xs text-amber-800">
          <div className="flex items-center gap-2 font-medium">
            <Video size={14} className="text-amber-600 shrink-0" />
            <span>
              {isTextBlocked
                ? t("Modo Solo Multimedia activo: Envía fotos o videos de evidencia técnica.")
                : t("Modo Solo Multimedia activo (Tienes permisos de administrador para texto).")}
            </span>
          </div>
        </div>
      )}

      {/* Selected Media Preview (WhatsApp-style multi-file preview) */}
      {pendingMedia.length > 0 && (() => {
        const activeItem = pendingMedia[activePreviewIndex] || pendingMedia[0];
        return (
          <div className="mb-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {activeItem.tipo === 'imagen' ? (
              <div className="relative flex items-center justify-center bg-slate-100/80 p-2">
                <img
                  src={activeItem.previewUrl}
                  alt={t("Preview")}
                  className="max-h-56 w-auto max-w-full rounded-xl object-contain"
                />
                <button
                  type="button"
                  onClick={() => removeMediaItem(activeItem.id)}
                  aria-label={t("Quitar imagen")}
                  className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/65 text-white hover:bg-slate-900/85 transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            ) : activeItem.tipo === 'video' ? (
              <div className="relative flex items-center justify-center bg-black p-2">
                <video
                  src={activeItem.previewUrl}
                  controls
                  className="max-h-56 w-auto max-w-full rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => removeMediaItem(activeItem.id)}
                  aria-label={t("Quitar video")}
                  className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/65 text-white hover:bg-slate-900/85 transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 bg-slate-50 p-2.5">
                <div className="relative h-12 w-12 rounded-xl border border-slate-200 bg-slate-800 flex items-center justify-center shrink-0">
                  {activeItem.tipo === 'audio' ? <Mic size={22} className="text-white" /> : <FileText size={22} className="text-white" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#343e48] truncate">{activeItem.file.name}</p>
                  <p className="text-[11px] text-slate-400">
                    {(activeItem.file.size / (1024 * 1024)).toFixed(2)} MB · {activeItem.tipo === 'audio' ? t('Nota de voz') : t('Documento')}
                  </p>
                </div>
                {activeItem.tipo === 'audio' && <ChatAudioPlayer src={activeItem.previewUrl} compact className="max-w-[240px]" />}
                <button
                  type="button"
                  onClick={() => removeMediaItem(activeItem.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-1.5 bg-white">
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1">
                {pendingMedia.map((item, idx) => (
                  <div key={item.id} className="relative shrink-0 group">
                    <button
                      type="button"
                      onClick={() => setActivePreviewIndex(idx)}
                      className={`h-11 w-11 rounded-lg overflow-hidden border-2 flex items-center justify-center bg-slate-100 transition-all cursor-pointer ${
                        idx === activePreviewIndex ? 'border-[#f78c26]' : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                      title={item.file.name}
                    >
                      {item.tipo === 'imagen' ? (
                        <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />
                      ) : item.tipo === 'video' ? (
                        <Video size={16} className="text-slate-600" />
                      ) : item.tipo === 'audio' ? (
                        <Mic size={16} className="text-slate-600" />
                      ) : (
                        <FileText size={16} className="text-slate-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMediaItem(item.id)}
                      aria-label={t('Quitar archivo')}
                      className="absolute -right-1 -top-1 hidden group-hover:flex h-4 w-4 items-center justify-center rounded-full bg-slate-800 text-white text-[10px] cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
                {pendingMedia.length < MAX_PENDING_WEB_MEDIA && (
                  <button
                    type="button"
                    onClick={() => { setFileAccept('*/*'); requestAnimationFrame(() => fileInputRef.current?.click()); }}
                    className="h-11 w-11 shrink-0 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-500 hover:border-[#f78c26] hover:text-[#f78c26] hover:bg-orange-50/50 transition-colors cursor-pointer"
                    title={t('Agregar más archivos')}
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-medium text-slate-400">
                  {pendingMedia.length} {pendingMedia.length === 1 ? t('archivo') : t('archivos')}
                </span>
                {pendingMedia.length > 1 && (
                  <button
                    type="button"
                    onClick={clearAllMedia}
                    className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 cursor-pointer"
                  >
                    {t('Quitar todo')}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {voice.recording && <div className="mb-2 flex items-center justify-between text-sm text-[#343e48]"><span>{t('Grabando')} {Math.floor(voice.elapsed / 60)}:{String(Math.floor(voice.elapsed % 60)).padStart(2, '0')}</span><button type="button" onClick={voice.cancel} aria-label={t('Descartar grabación')}><X size={20} /></button></div>}

      {/* Unified WhatsApp-Web-style Floating Composer Pill */}
      <div
        className={`border border-slate-200/90 bg-white shadow-md ${
          replyTo ? 'rounded-2xl p-1.5' : 'rounded-full px-2 py-1'
        }`}
      >
        {replyTo && (
          <div className="relative mb-1.5 flex items-center rounded-xl bg-[#f1f5f9] pr-9 overflow-hidden" aria-label={t('Respondiendo mensaje')}>
            <div className="min-w-0 flex-1">
              <ReplyPreview message={replyTo} currentUserId={currentUserId} />
            </div>
            <button
              type="button"
              onClick={onCancelReply}
              aria-label={t('Cancelar respuesta')}
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/80 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-end gap-1">
          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={fileAccept}
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Media Attach Button with Menu */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={(event) => attachAnchor ? closeAttachMenu() : setAttachAnchor(event.currentTarget)}
              aria-expanded={Boolean(attachAnchor)}
              aria-haspopup="menu"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:text-[#f78c26] hover:bg-orange-50 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
              title={t("Adjuntar archivo, foto o video")}
              disabled={sending || voice.recording}
            >
              <Paperclip size={18} />
            </button>

            {attachAnchor && (
              <ChatPopover anchor={attachAnchor} onClose={closeAttachMenu} width={150} label={t('Adjuntar')}>
                <div role="menu" className="w-full rounded-2xl bg-white p-1 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handlePickAccept('.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,application/*')}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-left"
                  >
                    <FileText size={16} className="text-[#f78c26] shrink-0" />
                    <span>{language === 'en' ? 'Documents' : 'Documentos'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handlePickAccept('image/*,video/*')}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-left"
                  >
                    <ImageIcon size={16} className="text-[#f78c26] shrink-0" />
                    <span>{language === 'en' ? 'Gallery' : 'Galería'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleShareLocation}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-left"
                  >
                    <MapPin size={16} className="text-[#f78c26] shrink-0" />
                    <span>{language === 'en' ? 'Location' : 'Ubicación'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { closeAttachMenu(); setPollOpen(true); }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-left"
                  >
                    <BarChart2 size={16} className="text-[#f78c26] shrink-0" />
                    <span>{language === 'en' ? 'Poll' : 'Encuesta'}</span>
                  </button>
                </div>
              </ChatPopover>
            )}
          </div>

          {/* Emoji Button with Popover */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={(event) => emojiAnchor ? closePicker() : setEmojiAnchor(event.currentTarget)}
              disabled={isTextBlocked || sending || voice.recording}
              aria-expanded={Boolean(emojiAnchor)}
              aria-haspopup="dialog"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:text-[#f78c26] hover:bg-orange-50 transition-colors cursor-pointer disabled:opacity-40"
              title={t("Insertar emoji")}
            >
              <Smile size={19} />
            </button>

            {emojiAnchor && <ChatPopover anchor={emojiAnchor} onClose={closePicker} label={t('Selector de emojis')}>
              <Suspense fallback={<div className="p-6"><Loader2 className="animate-spin" /></div>}><EmojiPicker onSelect={handleInsertEmoji} onClose={closePicker} /></Suspense>
            </ChatPopover>}
          </div>

          {/* Text Input Area */}
          <div className="relative flex-1 min-w-0">
            <textarea
              aria-label={t("Mensaje para el grupo")}
              ref={textareaRef}
              rows={1}
              disabled={isTextBlocked || sending || voice.recording}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                onTypingChange(Boolean(e.target.value.trim()));
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 100)}px`;
              }}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              placeholder={
                isTextBlocked
                  ? t("Solo multimedia activo. Adjunta una foto o video arriba.")
                  : language === 'en' ? 'Type a message' : 'Escribe un mensaje'
              }
              className={`block h-9 min-h-9 w-full resize-none border-0 bg-transparent px-2 py-2 text-sm leading-5 font-normal text-[#343e48] placeholder-slate-500 focus:outline-none max-h-[100px] ${
                isTextBlocked ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            />
          </div>

          {/* Mic / Send Button inside the unified pill */}
          <button
            type="button"
            onClick={() => { if (voice.recording) voice.stop(); else if (text.trim() || pendingMedia.length > 0) void handleSend(); else { setRecordError(false); void voice.start(); } }}
            disabled={sending || voice.starting || (isTextBlocked && Boolean(text.trim()) && pendingMedia.length === 0)}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer ${
              voice.recording || text.trim() || pendingMedia.length > 0
                ? 'bg-[#f78c26] hover:bg-[#ea580c] text-white shadow-xs'
                : 'text-slate-500 hover:text-[#f78c26] hover:bg-orange-50'
            }`}
            title={voice.recording ? t("Detener grabación") : text.trim() || pendingMedia.length > 0 ? t("Enviar mensaje") : t("Grabar nota de voz")}
            aria-label={voice.recording ? t("Detener grabación") : text.trim() || pendingMedia.length > 0 ? t("Enviar mensaje") : t("Grabar nota de voz")}
          >
            {sending ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              voice.recording ? <Square size={15} /> : text.trim() || pendingMedia.length > 0 ? <Send size={16} /> : <Mic size={19} />
            )}
          </button>
        </form>
      </div>

      {pollOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setPollOpen(false)}>
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="h-1.5 w-full bg-[#F78C26]" />
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart2 size={18} className="text-[#F78C26]" />
                  <h4 className="text-base font-medium text-slate-900">{language === 'en' ? 'New poll' : 'Nueva encuesta'}</h4>
                </div>
                <button type="button" onClick={() => setPollOpen(false)} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"><X size={18} /></button>
              </div>
              <input
                type="text"
                autoFocus
                placeholder={language === 'en' ? 'Question' : 'Pregunta'}
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                className="w-full border-b-2 border-slate-200 bg-slate-50/70 rounded-t-lg px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#F78C26] focus:bg-orange-50/20 focus:outline-none transition-colors"
              />
              <div className="space-y-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2.5">
                    <span className="h-4 w-4 rounded-full border-2 border-slate-300 shrink-0" />
                    <input
                      type="text"
                      placeholder={`${language === 'en' ? 'Option' : 'Opción'} ${idx + 1}`}
                      value={opt}
                      onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                      className="w-full border-b border-slate-200 px-1 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-[#F78C26] focus:outline-none transition-colors"
                    />
                  </div>
                ))}
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="flex items-center gap-2.5 pt-1 text-xs font-medium text-[#F78C26] hover:underline cursor-pointer"
                  >
                    <span className="h-4 w-4 rounded-full border-2 border-dashed border-[#F78C26]/60 shrink-0" />
                    <span>{language === 'en' ? 'Add option' : 'Agregar opción'}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPollOpen(false)}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {language === 'en' ? 'Cancel' : 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleInsertPoll()}
                  disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2 || sending}
                  className="rounded-lg bg-[#F78C26] px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-[#EA580C] disabled:opacity-45 cursor-pointer"
                >
                  {language === 'en' ? 'Send' : 'Enviar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
