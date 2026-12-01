import React, { useState } from 'react';
import {
  ArrowRight,
  Camera,
  FileText,
  Layers,
  MessageSquare,
  Mic,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { useTranslation } from '../../context/LanguageContext';
import { getGroupInitials } from '../../lib/notificationPresentation';

export interface ChatToastItem {
  id: string;
  groupId: string;
  groupName: string;
  groupPhotoUrl?: string | null;
  senderName: string;
  preview: string;
  messageType?: string;
  createdAt: Date;
}

interface ChatNotificationToastProps {
  toasts: ChatToastItem[];
  onDismiss: (id: string) => void;
  onOpenChat: (groupId: string) => void;
}

function MessageTypeBadge({ messageType }: { messageType?: string }) {
  const { t } = useTranslation();
  const meta: Record<string, { label: string; icon: React.ReactNode }> = {
    imagen: { label: t('Foto'), icon: <Camera size={11} /> },
    video: { label: t('Video'), icon: <Video size={11} /> },
    audio: { label: t('Nota de voz'), icon: <Mic size={11} /> },
    documento: { label: t('Documento'), icon: <FileText size={11} /> },
    archivo: { label: t('Archivo'), icon: <FileText size={11} /> },
    sticker: { label: t('Sticker'), icon: <Sparkles size={11} /> },
    sistema: { label: t('Avance de tarea'), icon: <Layers size={11} /> },
  };
  const badge = messageType ? meta[messageType] : undefined;
  if (!badge) return null;

  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
      {badge.icon}
      <span>{badge.label}</span>
    </span>
  );
}

function GroupToastAvatar({
  groupName,
  groupPhotoUrl,
}: {
  groupName: string;
  groupPhotoUrl?: string | null;
}) {
  const [imageError, setImageError] = useState(false);
  const showImage = Boolean(groupPhotoUrl && !imageError);

  return (
    <div className="relative h-11 w-11 shrink-0 mt-0.5">
      <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-orange-200/80 bg-orange-100 text-xs font-bold text-brand-700 shadow-2xs">
        {showImage ? (
          <img
            src={groupPhotoUrl!}
            alt={groupName}
            className="h-full w-full object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <span>{getGroupInitials(groupName)}</span>
        )}
      </div>
      <span
        aria-hidden="true"
        className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-brand-500 text-white shadow-xs"
      >
        <MessageSquare size={10} strokeWidth={2.5} />
      </span>
    </div>
  );
}

export const ChatNotificationToastContainer: React.FC<ChatNotificationToastProps> = ({
  toasts,
  onDismiss,
  onOpenChat,
}) => {
  const { t } = useTranslation();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-20 left-4 md:left-[92px] z-99999 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] sm:w-full pointer-events-none select-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-start gap-3.5 rounded-2xl border border-slate-200/90 border-l-4 border-l-brand-500 bg-white/95 backdrop-blur-md p-3.5 shadow-xl shadow-slate-900/10 transition-all duration-300 animate-in slide-in-from-top-3 fade-in hover:shadow-2xl"
        >
          <GroupToastAvatar groupName={toast.groupName} groupPhotoUrl={toast.groupPhotoUrl} />

          {/* Content */}
          <div className="flex-1 min-w-0 pr-1">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="text-xs font-bold text-slate-900 truncate">
                {toast.groupName}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
                {t('ahora')}
              </span>
            </div>

            {toast.messageType && toast.messageType !== 'texto' && (
              <div className="mb-1">
                <MessageTypeBadge messageType={toast.messageType} />
              </div>
            )}

            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
              {toast.messageType !== 'sistema' && (
                <>
                  <span className="font-semibold text-slate-800">{toast.senderName}:</span>{' '}
                </>
              )}
              {toast.preview}
            </p>

            {/* Quick Action Button */}
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenChat(toast.groupId)}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-brand-500 hover:bg-orange-600 active:scale-95 text-white text-[11px] font-bold rounded-lg transition-all shadow-xs cursor-pointer"
              >
                <span>{t('Ver Chat')}</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          {/* Close Button */}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title={t('Cerrar notificación')}
            aria-label={t('Cerrar notificación')}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
};
