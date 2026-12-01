import React, { useEffect, useState, useRef, useCallback } from 'react';
import { MessageSquare, Send, Trash2, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import type { FaseComentario } from '../../types/projects';
import { getFaseComments, addFaseComment, deleteFaseComment } from '../../lib/projectsApi';
import { supabase } from '../../lib/supabase';
import { useTranslation } from '../../context/LanguageContext';
import { formatRelativeTime } from '../../lib/timeAgo';

interface FaseCommentsSectionProps {
  faseId: string;
  faseTitle: string;
  currentUser: { id?: string; email?: string; user_metadata?: Record<string, any> } | null;
  adminProfile?: { nombre?: string | null; apellidos?: string | null; avatar_url?: string | null } | null;
  isAdmin: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  onCommentCountChange?: (count: number) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (!parts.length || !parts[0]) return 'CS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const FaseCommentsSection: React.FC<FaseCommentsSectionProps> = ({
  faseId,
  currentUser,
  adminProfile,
  isAdmin,
  isOpen,
  onToggleOpen,
  onCommentCountChange,
}) => {
  const { t, language } = useTranslation();
  const [comments, setComments] = useState<FaseComentario[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [localExpanded, setLocalExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isExpanded = isOpen !== undefined ? isOpen : localExpanded;
  const toggleExpanded = () => {
    if (onToggleOpen) {
      onToggleOpen();
    } else {
      setLocalExpanded((prev) => !prev);
    }
  };

  // Author name & avatar resolution
  const authorName =
    [adminProfile?.nombre, adminProfile?.apellidos].filter(Boolean).join(' ').trim() ||
    currentUser?.user_metadata?.full_name ||
    currentUser?.user_metadata?.name ||
    currentUser?.email?.split('@')[0] ||
    'Usuario';

  const authorAvatar =
    adminProfile?.avatar_url || currentUser?.user_metadata?.avatar_url || null;

  // Load comments and subscribe only when expanded to avoid N channels + N queries per villa
  const loadComments = useCallback(async () => {
    try {
      const data = await getFaseComments(faseId);
      setComments(data);
      onCommentCountChange?.(data.length);
    } catch (err) {
      console.error('Error loading comments for fase', faseId, err);
    } finally {
      setLoading(false);
    }
  }, [faseId, onCommentCountChange]);

  useEffect(() => {
    if (!isExpanded) return;
    setLoading(true);
    void loadComments();

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void loadComments(); }, 300);
    };

    // Realtime subscription for instant discussion updates
    const channel = supabase
      .channel(`fase_comments:${faseId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'fase_comentarios',
          filter: `fase_id=eq.${faseId}`,
        },
        scheduleReload
      )
      .subscribe();

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void supabase.removeChannel(channel);
    };
  }, [faseId, isExpanded, loadComments]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    try {
      const created = await addFaseComment(faseId, trimmed, authorName, authorAvatar);
      setComments((prev) => [...prev, created]);
      setText('');
      setIsFocused(false);
      onCommentCountChange?.(comments.length + 1);
    } catch (err) {
      console.error('Error posting comment:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!window.confirm(t('¿Eliminar este comentario?'))) return;
    try {
      await deleteFaseComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onCommentCountChange?.(Math.max(0, comments.length - 1));
    } catch (err) {
      console.error('Error deleting comment:', err);
    }
  };

  if (!isExpanded) {
    return (
      <div className="border-t border-slate-200/60 bg-slate-50/40 rounded-b-2xl overflow-hidden">
        <button
          type="button"
          onClick={toggleExpanded}
          className="w-full flex items-center justify-between px-3.5 py-2 text-slate-600 hover:bg-slate-100/70 transition-colors cursor-pointer group rounded-b-2xl"
        >
          <div className="flex items-center gap-2">
            <MessageSquare
              size={13}
              className="text-slate-400 group-hover:text-brand-500 transition-colors"
            />
            <span className="text-xs font-medium text-slate-700">
              {t('Comentarios')}
            </span>
            <span className="px-1.5 py-0.2 rounded-full bg-slate-200/80 text-[10.5px] font-bold text-slate-600 tabular-nums">
              {comments.length}
            </span>
          </div>

          <ChevronDown size={14} className="text-slate-400 group-hover:text-slate-600" />
        </button>
      </div>
    );
  }

  return (
    <div className="fase-comments-section border-t border-slate-200/80 bg-white/95 px-3.5 py-3 rounded-b-2xl transition-all">
      {/* Header / Tabs style (Jira-inspired, clean CaboSystems) */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
            <MessageSquare size={13} className="text-brand-500" />
            <span>{t('Actividad y comentarios')}</span>
            <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-slate-200/90 text-[10.5px] font-bold text-slate-600 tabular-nums">
              {comments.length}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleExpanded}
          className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 font-medium px-2 py-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
          title={t('Contraer')}
        >
          <span>{t('Contraer')}</span>
          <ChevronUp size={13} />
        </button>
      </div>

      {/* Comments List */}
      {loading ? (
        <div className="flex items-center justify-center py-4 text-xs text-slate-400 gap-2">
          <Loader2 size={14} className="animate-spin text-brand-500" />
          <span>Cargando comentarios...</span>
        </div>
      ) : comments.length === 0 ? (
        <div className="py-2.5 px-3 rounded-xl bg-slate-50/60 border border-dashed border-slate-200 text-center mb-3">
          <p className="text-xs text-slate-400">
            {t('No hay comentarios aún en esta fase.')}
          </p>
        </div>
      ) : (
        <div className="space-y-3 mb-3.5">
          {comments.map((comment) => {
            const canDelete = isAdmin || comment.usuario_id === currentUser?.id;
            const initials = getInitials(comment.autor_nombre);

            return (
              <div
                key={comment.id}
                className="fase-comment-item group relative flex items-start gap-2.5 p-2 rounded-xl bg-slate-50/50 hover:bg-slate-50 border border-slate-100 transition-colors"
              >
                {/* Author Avatar / Initials */}
                {comment.autor_avatar_url ? (
                  <img
                    src={comment.autor_avatar_url}
                    alt={comment.autor_nombre}
                    className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0 shadow-2xs">
                    {initials}
                  </div>
                )}

                {/* Comment Body */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-800">
                        {comment.autor_nombre}
                      </span>
                      <span className="text-[10.5px] text-slate-400 font-normal">
                        {formatRelativeTime(comment.created_at, language as 'es' | 'en')}
                      </span>
                    </div>

                    {/* Delete action */}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(comment.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 rounded transition-all cursor-pointer"
                        title={t('¿Eliminar este comentario?')}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed mt-1 whitespace-pre-wrap break-words">
                    {comment.comentario}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Comment Composer */}
      <form onSubmit={handleSubmit} className="flex items-start gap-2.5">
        {/* Current User Avatar */}
        {authorAvatar ? (
          <img
            src={authorAvatar}
            alt={authorName}
            className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200 mt-1"
          />
        ) : (
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-slate-600 to-slate-800 text-white flex items-center justify-center text-[10px] font-bold shrink-0 mt-1">
            {getInitials(authorName)}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="relative">
            <textarea
              ref={textareaRef}
              rows={isFocused || text.length > 0 ? 3 : 1}
              value={text}
              disabled={submitting}
              onFocus={() => setIsFocused(true)}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={t('Escribe un comentario en esta fase...')}
              className="w-full text-xs rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10 transition-all resize-none"
            />
          </div>

          {(isFocused || text.length > 0) && (
            <div className="flex items-center justify-between mt-2 pt-1">
              <span className="text-[10px] text-slate-400">
                Presiona <kbd className="px-1 py-0.5 rounded bg-slate-100 font-sans">Ctrl+Enter</kbd> para enviar
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setText('');
                    setIsFocused(false);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {t('Cancelar')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !text.trim()}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Send size={12} />
                  )}
                  <span>{t('Comentar')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
