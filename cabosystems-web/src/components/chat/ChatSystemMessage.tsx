import React, { useEffect, useState } from 'react';
import { CheckCircle2, Play, Clock, RotateCcw, Camera, ExternalLink, CornerDownRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useTranslation } from '../../context/LanguageContext';
import type { ChatMessage } from '../../types/chat';
import { useSidebar } from '../../context/SidebarContext';

interface ChatSystemMessageProps {
  message: ChatMessage;
  timeFormatted: string;
  onImageClick?: (url: string, caption?: string | null) => void;
}

export const ChatSystemMessage: React.FC<ChatSystemMessageProps> = ({
  message,
  timeFormatted,
  onImageClick,
}) => {
  const { t, locale } = useTranslation();
  const { setTargetTaskId, setTaskSearchQuery, setActiveItem } = useSidebar();
  const meta = message.media_meta;
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);

  useEffect(() => {
    const evidencePath = meta?.evidencia_path || (message.media_url?.includes('/') ? message.media_url : null);
    if (!evidencePath) return;

    let isMounted = true;
    supabase.storage
      .from('task-evidence')
      .createSignedUrl(evidencePath, 3600)
      .then(({ data }) => {
        if (isMounted && data?.signedUrl) {
          setEvidenceUrl(data.signedUrl);
        }
      })
      .catch((err) => {
        console.error('Error fetching signed evidence url:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [meta?.evidencia_path, message.media_url]);

  // Extract task and subtask titles from meta, with fallback to parsing content
  let taskTitle = meta?.task_title;
  let subtaskTitle = meta?.subtask_title;
  let actorName = message.profiles?.nombre || message.profiles?.full_name;

  if (!taskTitle && message.contenido) {
    const subtaskMatch = message.contenido.match(/«([^»]+)»\s+en\s+«([^»]+)»/);
    if (subtaskMatch) {
      subtaskTitle = subtaskMatch[1];
      taskTitle = subtaskMatch[2];
    } else {
      const taskMatch = message.contenido.match(/cambió\s+«([^»]+)»/);
      if (taskMatch) {
        taskTitle = taskMatch[1];
      }
    }
  }

  if (!actorName && message.contenido) {
    const parts = message.contenido.split(/\s+(?:completó|reabrió|cambió|inició)\s+/);
    if (parts.length > 1) {
      actorName = parts[0].trim();
    }
  }

  // Fallback for non-task generic system messages
  if (!taskTitle && !subtaskTitle && !meta?.task_id) {
    return (
      <div id={`chat-message-${message.id}`} className="my-2 flex w-full justify-center px-4">
        <div className="rounded-full bg-slate-100 px-3.5 py-1 text-center text-xs text-slate-500">
          {message.contenido}
        </div>
      </div>
    );
  }

  const getActionBadge = () => {
    const isPhase = meta?.action === 'fase';
    const isSubtask = meta?.action === 'subtarea' || Boolean(subtaskTitle);
    if (isSubtask) {
      if (meta?.siguiente === 'false') {
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            <RotateCcw size={11.5} />
            {t('Subtarea reabierta')}
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 size={12} />
          {t('Subtarea completada')}
        </span>
      );
    }

    if (meta?.siguiente === 'completada' || meta?.estado === 'completada') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 size={12} />
          {isPhase ? (locale.startsWith('en') ? 'Phase completed' : 'Fase completada') : t('Completada')}
        </span>
      );
    }
    if (meta?.siguiente === 'en_proceso' || meta?.estado === 'en_proceso') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
          <Play size={10} className="fill-brand-600" />
          {t('En Proceso')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        <Clock size={12} />
        {t('Pendiente')}
      </span>
    );
  };

  const dateFormatted = new Date(message.created_at).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  });
  const cleanComment = meta?.comentario ? meta.comentario.replace(/^[“"']+|[”"']+$/g, '').trim() : null;

  return (
    <div id={`chat-message-${message.id}`} className="my-2.5 flex w-full justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-slate-300">
        {/* Top row: Google-style pill status & time */}
        <div className="flex items-center justify-between gap-2">
          {getActionBadge()}
          <time className="shrink-0 text-[11px] text-slate-400" dateTime={message.created_at}>
            {timeFormatted}
          </time>
        </div>

        {/* Title & Subtask */}
        <div className="mt-2 space-y-1">
          <h5 className="text-[14px] font-semibold leading-snug text-slate-900 truncate">
            {taskTitle || t('Tarea')}
          </h5>
          {subtaskTitle ? (
            <p className="flex items-start gap-1.5 text-[12.5px] font-medium text-slate-600">
              <CornerDownRight size={13} className="mt-0.5 shrink-0 text-slate-400" />
              <span className="min-w-0 truncate">{subtaskTitle}</span>
            </p>
          ) : null}
        </div>

        {/* Assignee & date stacked */}
        <div className="mt-1.5 space-y-0.5">
          <p className="truncate text-[11.5px] font-medium text-slate-600">
            {actorName || t('Colaborador')}
          </p>
          <time className="block text-[11px] text-slate-400" dateTime={message.created_at}>
            {dateFormatted}
          </time>
        </div>

        {/* Optional Comment (clean neutral surface) */}
        {cleanComment ? (
          <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[12px] leading-relaxed text-slate-700">
            {cleanComment}
          </p>
        ) : null}

        {/* Optional Evidence Photo & View task */}
        {evidenceUrl || meta?.task_id ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {evidenceUrl ? (
              <button
                type="button"
                onClick={() => onImageClick?.(evidenceUrl, taskTitle || message.contenido)}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-1.5 pr-3 text-left transition-colors hover:bg-slate-100 cursor-pointer"
              >
                <img
                  src={evidenceUrl}
                  alt={t('Evidencia')}
                  className="h-9 w-9 shrink-0 rounded-lg object-cover"
                  loading="lazy"
                />
                <span className="flex items-center gap-1.5 truncate text-xs font-semibold text-brand-600">
                  <Camera size={13} className="shrink-0" />
                  <span className="truncate">{t('Ver foto de evidencia')}</span>
                </span>
              </button>
            ) : (
              <span />
            )}

            {meta?.task_id ? (
              <button
                type="button"
                onClick={() => {
                  setTaskSearchQuery('');
                  setTargetTaskId(meta.task_id!);
                  setActiveItem('proyectos');
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-brand-600 transition-colors hover:bg-orange-50 cursor-pointer"
              >
                <span>{t('Ver tarea')}</span>
                <ExternalLink size={12} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
