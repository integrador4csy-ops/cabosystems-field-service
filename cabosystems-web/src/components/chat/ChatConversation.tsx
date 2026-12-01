import { chatDayKey, chatDayLabel, useChatDayClock } from '../../lib/chatDay';
import { startsSenderGroup } from '../../lib/chatMessageGrouping';
import { useTranslation } from '../../context/LanguageContext';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  Pin, PinOff, X,
  Archive,
  Users,
  ArrowLeft,
  MoreVertical,
  Search,
  Video,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  getChatMessage, pinChatMessage, unpinChatMessage,
  deleteChatMessage,
  toggleChatReaction,
} from '../../lib/chatApi';
import type { ChatGroup, ChatMessage, ChatPin } from '../../types/chat';
import { ChatMessageItem } from './ChatMessageItem';
import { ReplyPreview } from './ReplyPreview';
import { useDialog } from '../ui/useDialog';
import { ChatInput } from './ChatInput';
import { ImageLightboxModal } from './ImageLightboxModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { useSectionResources } from '../../context/SectionResources';
import { chatSnapshot } from '../../lib/chatSnapshot';
import { createChatRefreshQueue } from '../../lib/chatRefreshQueue';
import { useChatTyping } from '../../lib/useChatTyping';
import { TypingIndicator } from './TypingIndicator';

interface ChatConversationProps {
  group: ChatGroup;
  currentUserId: string;
  currentUserName: string;
  isGlobalAdmin: boolean;
  isSystemAdmin?: boolean;
  onToggleArchive?: () => void;
  onBack: () => void;
  onOpenInfo: () => void;
  onGroupChanged: () => void;
}

export const ChatConversation: React.FC<ChatConversationProps> = ({
  group,
  currentUserId,
  currentUserName,
  isGlobalAdmin,
  isSystemAdmin = false,
  onToggleArchive,
  onBack,
  onOpenInfo,
  onGroupChanged,
}) => {
  const { t, language } = useTranslation();
  const { typingNames, notifyTyping } = useChatTyping(group.id, currentUserId, currentUserName);
  const chatNow = useChatDayClock();
  const resources = useSectionResources();
  const cached = resources.queries.read<Awaited<ReturnType<typeof chatSnapshot>>>(`conversation:${group.id}`);
  const [messages, setMessages] = useState<ChatMessage[]>(cached?.messages || []);
  const [loading, setLoading] = useState(!cached);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption?: string | null;
  } | null>(null);
  const [previewDocument, setPreviewDocument] = useState<{
    url: string;
    fileName?: string | null;
    fileSize?: number | null;
    mimeType?: string | null;
  } | null>(null);
  const [searchInChat, setSearchInChat] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [pins, setPins] = useState<ChatPin[]>(cached?.pins || []);
  const [showPins, setShowPins] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const deleteDialogRef = useDialog(Boolean(deleteTarget), () => { if (!deletingRef.current) setDeleteTarget(null); });
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const activeGroupRef = useRef(group.id);
  const loadedGroup = useRef('');
  const messagesRef = useRef(messages);
  const pinsRef = useRef(pins);
  const messageQueue = useRef<ReturnType<typeof createChatRefreshQueue> | null>(null);
  useLayoutEffect(() => { messagesRef.current = messages; pinsRef.current = pins; }, [messages, pins]);
  useLayoutEffect(() => { activeGroupRef.current = group.id; }, [group.id]);
  const scrollToBottom = (smooth = true) => messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });

  const refresh = useCallback(async (force = true) => {
    const { messages: data, pins: pinned } = await resources.queries.load(`conversation:${group.id}`, () => chatSnapshot(group.id), force, 15_000);
    if (activeGroupRef.current !== group.id) return;
    setMessages(data);
    setPins(pinned);
    loadedGroup.current = group.id;
  }, [group.id, resources]);

  useEffect(() => {
    let active = true;
    const initial = loadedGroup.current !== group.id;
    if (initial) {
      const saved = resources.queries.read<Awaited<ReturnType<typeof chatSnapshot>>>(`conversation:${group.id}`);
      setLoading(!saved); setMessages(saved?.messages || []); setPins(saved?.pins || []); setReplyTo(null); setDeleteTarget(null); setShowPins(false);
    }
    setActionError('');
    const report = (error: unknown) => { console.error('Chat refresh failed:', JSON.stringify(error)); if (active) setActionError(t('No se pudo actualizar el chat. Intenta de nuevo.')); };
    const initialRead = refresh(false).then(() => { if (active && initial) requestAnimationFrame(() => scrollToBottom(false)); }).catch(report).finally(() => { if (active) setLoading(false); });
    const queue = createChatRefreshQueue(async (ids) => {
      await initialRead;
      if (!active) return;
      if (ids.includes('#focus')) { await refresh(ids.length > 1); return; }
      if (ids.includes('*')) { await refresh(); return; }
      const updated = await Promise.all(ids.map(getChatMessage));
      if (!active) return;
      resources.queries.invalidate(`conversation:${group.id}`);
      const byId = new Map(updated.filter((message): message is ChatMessage => Boolean(message && message.grupo_id === group.id)).map(message => [message.id, message]));
      setMessages(previous => previous.map(message => byId.get(message.id) ?? message));
    });
    messageQueue.current = queue;
    const reload = () => { void queue.request('*').catch(report); };
    const focus = () => { if (document.visibilityState === 'visible') void queue.request('#focus').catch(report); };
    window.addEventListener('focus', focus);
    const channel = supabase.channel(`chat_web_${group.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensajes', filter: `grupo_id=eq.${group.id}` }, () => {
        const container = chatContainerRef.current;
        const atBottom = !container || container.scrollHeight - container.scrollTop - container.clientHeight < 140;
        queue.request('*').then(() => { if (active && atBottom) requestAnimationFrame(() => scrollToBottom()); }).catch(report);
        onGroupChanged();
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_mensajes' }, (payload) => {
        if (!messagesRef.current.some(message => message.id === payload.old.id || message.reply_to_id === payload.old.id)) return;
        setMessages((prev) => prev.filter((message) => message.id !== payload.old.id).map((message) => message.reply?.id === payload.old.id ? { ...message, reply: null, reply_to_id: null } : message));
        setReplyTo((prev) => prev?.id === payload.old.id ? null : prev);
        reload();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reacciones' }, (payload) => {
        const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
        const message = messagesRef.current.find(message => message.id === row.mensaje_id || message.reacciones?.some(reaction => reaction.id === row.id));
        if (message) void queue.request(message.id).catch(report);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_pins', filter: `grupo_id=eq.${group.id}` }, () => {
        reload();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_grupos', filter: `id=eq.${group.id}` }, onGroupChanged)
      .subscribe();
    return () => { active = false; queue.stop(); if (messageQueue.current === queue) messageQueue.current = null; window.removeEventListener('focus', focus); supabase.removeChannel(channel); };
  }, [group.id, refresh, onGroupChanged, t, resources]);

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    setActionError('');
    const target = messagesRef.current.find((m) => m.id === messageId);
    const hadReaction = Boolean(
      target?.reacciones?.some((r) => r.profile_id === currentUserId && r.emoji === emoji)
    );
    const applyOptimisticReaction = (remove: boolean) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const current = m.reacciones || [];
          const next = remove
            ? current.filter((r) => !(r.profile_id === currentUserId && r.emoji === emoji))
            : current.some((r) => r.profile_id === currentUserId && r.emoji === emoji)
              ? current
              : [
                  ...current,
                  {
                    id: `optimistic-${messageId}-${emoji}-${Date.now()}`,
                    mensaje_id: messageId,
                    profile_id: currentUserId,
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
      await toggleChatReaction(messageId, currentUserId, emoji);
      if (activeGroupRef.current === group.id) await messageQueue.current?.request(messageId);
    } catch {
      if (activeGroupRef.current === group.id) applyOptimisticReaction(!hadReaction);
      setActionError(t('No se pudo guardar la reacción. Intenta de nuevo.'));
    }
  };
  const handlePin = async (message: ChatMessage) => {
    setActionError('');
    try {
      if (pins.some((pin) => pin.mensaje_id === message.id)) await unpinChatMessage(message.id);
      else await pinChatMessage(message, currentUserId);
      await messageQueue.current?.request('*');
    } catch { setActionError(t('No se pudo cambiar el mensaje fijado. Revisa tus permisos e intenta de nuevo.')); }
  };
  const handleDeleteMessage = async () => {
    if (!deleteTarget || deletingRef.current) return;
    setDeleting(true); deletingRef.current = true; setActionError('');
    try {
      await deleteChatMessage(deleteTarget);
      setReplyTo((prev) => prev?.id === deleteTarget ? null : prev);
      setDeleteTarget(null);
      await messageQueue.current?.request('*'); onGroupChanged();
    } catch { setActionError(t('No se pudo eliminar el mensaje. Revisa tus permisos e intenta de nuevo.')); }
    finally { setDeleting(false); deletingRef.current = false; }
  };
  const jumpToMessage = async (id: string) => {
    setSearchInChat(''); setIsSearching(false);
    try {
      if (!messages.some((message) => message.id === id)) {
        const target = await getChatMessage(id);
        if (!target || target.grupo_id !== group.id) { setActionError(t('El mensaje original ya no está disponible.')); return; }
        setMessages((prev) => prev.some((message) => message.id === id) ? prev : [...prev, target].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)));
      }
      requestAnimationFrame(() => {
        const element = document.getElementById(`chat-message-${id}`);
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const bubble = element?.querySelector<HTMLElement>('[data-message-bubble]');
        if (bubble) {
          bubble.getAnimations().forEach((animation) => animation.cancel());
          bubble.animate([
            { outline: '2px solid #f78c26', outlineOffset: '4px' },
            { outline: '2px solid #f78c2600', outlineOffset: '4px' },
          ], { duration: 1800, easing: 'ease-out' });
        }
      });
    } catch { setActionError(t('El mensaje original ya no está disponible.')); }
  };

  const groupInitial = group.nombre.charAt(0).toUpperCase();

  const filteredMessages = messages.filter((m) => {
    if (!searchInChat.trim()) return true;
    const q = searchInChat.toLowerCase().trim();
    const content = (m.contenido || '').toLowerCase();
    const sender = (m.profiles?.nombre || '').toLowerCase();
    return content.includes(q) || sender.includes(q);
  });

  return (
    <div className="flex flex-1 flex-col h-full min-w-0 bg-slate-50/40 relative">
      {/* 1. TailAdmin Header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 shadow-2xs z-10">
        <div
          onClick={onOpenInfo}
          className="flex items-center gap-3 min-w-0 cursor-pointer hover:opacity-90 transition-opacity"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpenInfo(); }}
          title={t("Detalles del Grupo")}
        >
          <button type="button" onClick={(e) => { e.stopPropagation(); onBack(); }} aria-label={t("Volver a los grupos")} className="lg:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><ArrowLeft size={18} /></button>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-brand-500 font-bold text-sm shrink-0 overflow-hidden border border-orange-200/80">
            {group.foto_url ? (
              <img
                src={group.foto_url}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{groupInitial}</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#343e48] truncate">
                {group.nombre}
              </h2>
              {group.solo_multimedia && (
                <span className="hidden sm:flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800 border border-amber-200">
                  <Video size={10} />
                  <span>{t("Solo Multimedia")}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 font-medium flex items-center gap-1.5 truncate">
              <Users size={11} />
              <span>{group.miembros_count || 1} {' '}{t("colaboradores")}</span>
              {group.descripcion && (
                <>
                  <span>•</span>
                  <span className="truncate">{group.descripcion}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2">
          {/* Search toggle in chat */}
          {isSearching ? (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1">
              <Search size={13} className="text-slate-400" />
              <input
                type="text"
                autoFocus
                placeholder={t("Buscar en el chat...")}
                value={searchInChat}
                onChange={(e) => setSearchInChat(e.target.value)}
                className="w-28 sm:w-44 text-xs font-medium text-[#343e48] outline-hidden bg-transparent"
              />
              <button
                type="button"
                onClick={() => {
                  setIsSearching(false);
                  setSearchInChat('');
                }}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold px-1"
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsSearching(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-brand-500 hover:bg-orange-50 transition-colors"
              title={t("Buscar mensajes")}
            >
              <Search size={16} />
            </button>
          )}

          {/* More Options / Info Drawer Button */}
          <button
            type="button"
            onClick={onOpenInfo}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-brand-500 hover:bg-orange-50 transition-colors cursor-pointer"
            title={t("Más opciones")}
            aria-label={t("Más opciones")}
          >
            <MoreVertical size={17} />
          </button>
        </div>
      </div>

      {group.archivado ? (
        <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-800 sm:px-6">
          <div className="flex items-center gap-2">
            <Archive size={14} className="shrink-0" />
            <span className="font-medium">{t("Este chat está archivado por administración.")}</span>
          </div>
          {isSystemAdmin && onToggleArchive ? (
            <button
              type="button"
              onClick={onToggleArchive}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 border border-amber-200 hover:bg-amber-100 cursor-pointer"
            >
              {t("Desarchivar chat")}
            </button>
          ) : null}
        </div>
      ) : null}
      {pins.length > 0 && <div className="border-b border-slate-200 bg-white px-4 py-2 sm:px-6">
        <button type="button" onClick={() => setShowPins(!showPins)} aria-expanded={showPins} className="flex w-full items-center gap-2 text-left text-xs text-slate-600">
          <Pin size={15} className="shrink-0 text-brand-500" /><span className="font-semibold">{t('Mensajes fijados')}</span><span className="text-slate-400">{pins.length}</span>
          <span className="min-w-0 flex-1 truncate text-slate-400">{pins[0].message?.contenido || t('Multimedia')}</span>
        </button>
        {showPins && <div className="mt-2 max-h-48 space-y-2 overflow-auto">
          {pins.map((pin) => <div key={pin.mensaje_id} className="flex items-center gap-2">
            <button type="button" onClick={() => { setShowPins(false); void jumpToMessage(pin.mensaje_id); }} className="min-w-0 flex-1"><ReplyPreview message={pin.message} currentUserId={currentUserId} /></button>
            {(pin.pinned_by === currentUserId || isGlobalAdmin || group.mi_rol === 'admin') && <button type="button" aria-label={t('Desfijar mensaje')} onClick={() => void handlePin(pin.message)} className="p-2 text-slate-500 hover:bg-slate-50"><PinOff size={16} /></button>}
          </div>)}
        </div>}
      </div>}
      {actionError && <div role="alert" className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs text-red-600"><span className="flex-1">{actionError}</span><button type="button" aria-label={t('Cerrar aviso')} onClick={() => setActionError('')}><X size={16} /></button></div>}
      {/* 2. Messages Scroll Area */}
      <div
        ref={chatContainerRef}
        className="flex-1 overflow-y-auto px-4 pt-4 pb-2 sm:px-6 sm:pt-5 sm:pb-2 space-y-2"
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-slate-400">
            <Loader2 size={24} className="animate-spin text-brand-500" />
            <span className="text-xs font-medium">{t("Cargando mensajes...")}</span>
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-brand-500 mb-3 border border-orange-200/60">
              <MessageSquare size={24} />
            </div>
            <h4 className="text-sm font-bold text-[#343e48]">
              {searchInChat
                ? t("No se encontraron mensajes")
                : t("¡Inicia la conversación!")}
            </h4>
            <p className="mt-1 text-xs text-slate-400 max-w-sm">
              {searchInChat
                ? t("Intenta buscar con otra palabra clave.")
                : t("Comparte avances, fotos de evidencia técnica o notas de coordinación.")}
            </p>
          </div>
        ) : (
          <>
            {filteredMessages.map((msg, index) => (
              <React.Fragment key={msg.id}>
              {(index === 0 || chatDayKey(filteredMessages[index - 1].created_at) !== chatDayKey(msg.created_at)) && (
                <div className="flex justify-center py-3" role="separator" aria-label={chatDayLabel(msg.created_at, language, chatNow)}>
                  <span className="rounded-lg border border-[#343e48]/15 bg-white px-3 py-1 text-xs font-medium text-[#343e48]/75">{chatDayLabel(msg.created_at, language, chatNow)}</span>
                </div>
              )}
              <ChatMessageItem
                message={msg}
                startsSenderGroup={startsSenderGroup(filteredMessages, index)}
                currentUserId={currentUserId}
                isGlobalAdmin={isGlobalAdmin || group.mi_rol === 'admin'}
                onImageClick={(url, cap) =>
                  setLightboxImage({ url, caption: cap })
                }
                onDocumentClick={setPreviewDocument}
                onToggleReaction={handleToggleReaction}
                onDeleteMessage={setDeleteTarget}
                onReply={setReplyTo}
                onPin={handlePin}
                onJumpToMessage={jumpToMessage}
                onError={() => setActionError(t('No se pudo copiar el mensaje.'))}
                pinned={pins.some((pin) => pin.mensaje_id === msg.id)}
                canUnpin={isGlobalAdmin || group.mi_rol === 'admin' || pins.some((pin) => pin.mensaje_id === msg.id && pin.pinned_by === currentUserId)}
              />
              </React.Fragment>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      <TypingIndicator names={typingNames} language={language} />

      {/* 3. Input Bar */}
      <ChatInput
        key={group.id}
        groupId={group.id}
        currentUserId={currentUserId}
        onTypingChange={notifyTyping}
        isAdmin={isGlobalAdmin || group.mi_rol === 'admin'}
        soloMultimedia={group.solo_multimedia}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        onMessageSent={() => {
          messageQueue.current?.request('*').then(() => requestAnimationFrame(() => scrollToBottom())).catch(() => setActionError(t('No se pudo actualizar el chat. Intenta de nuevo.')));
          onGroupChanged();
        }}
      />

      {deleteTarget && <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/35 p-4" onClick={(event) => { if (event.target === event.currentTarget && !deleting) setDeleteTarget(null); }}>
        <div ref={deleteDialogRef} role="dialog" aria-modal="true" aria-labelledby="delete-message-title" className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 id="delete-message-title" className="text-base font-semibold text-slate-800">{t('Eliminar mensaje')}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">{t('Se eliminará para todos los integrantes del grupo. Esta acción no se puede deshacer.')}</p>
          {actionError && <p role="alert" className="mt-3 text-xs text-red-600">{actionError}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600">{t('Cancelar')}</button>
            <button type="button" disabled={deleting} onClick={() => void handleDeleteMessage()} className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white disabled:opacity-50">{deleting ? t('Eliminando...') : t('Eliminar')}</button>
          </div>
        </div>
      </div>}
      {/* 4. Fullscreen Lightbox Modal */}
      {lightboxImage && (
        <ImageLightboxModal
          imageUrl={lightboxImage.url}
          caption={lightboxImage.caption}
          onClose={() => setLightboxImage(null)}
        />
      )}
      {/* 5. Native Document Preview Modal */}
      {previewDocument && (
        <DocumentPreviewModal
          url={previewDocument.url}
          fileName={previewDocument.fileName}
          fileSize={previewDocument.fileSize}
          mimeType={previewDocument.mimeType}
          onClose={() => setPreviewDocument(null)}
        />
      )}
    </div>
  );
};
