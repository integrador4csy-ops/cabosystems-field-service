import { useTranslation } from '../../context/LanguageContext';
import React from 'react';
import {
  Users,
  Video,
  Camera,
  Sparkles,
  MessageSquare,
  Pin,
  PinOff,
  Archive,
  ArchiveRestore,
  ChevronDown,
  MapPin,
} from 'lucide-react';
import type { ChatGroup } from '../../types/chat';

interface GroupListProps {
  groups: ChatGroup[];
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string) => void;
  searchQuery: string;
  isGlobalAdmin: boolean;
  isSystemAdmin: boolean;
  showArchived: boolean;
  onShowArchivedChange: (show: boolean) => void;
  onTogglePin: (group: ChatGroup) => void;
  onToggleArchive?: (group: ChatGroup) => void;
  loading: boolean;
  onIntentGroup?: (groupId: string) => void;
}

export const GroupList: React.FC<GroupListProps> = ({
  groups,
  selectedGroupId,
  onSelectGroup,
  searchQuery,
  isGlobalAdmin,
  isSystemAdmin,
  showArchived,
  onShowArchivedChange,
  onTogglePin,
  onToggleArchive,
  loading,
  onIntentGroup,
}) => {
  const intentTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(intentTimer.current), []);
  const { t, locale, language } = useTranslation();
  const [openMenuGroupId, setOpenMenuGroupId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!openMenuGroupId) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-chat-group-menu]')) {
        setOpenMenuGroupId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuGroupId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuGroupId]);

  const activeGroups = groups.filter((g) => !g.archivado);
  const archivedGroups = isSystemAdmin ? groups.filter((g) => Boolean(g.archivado)) : [];
  const sourceGroups = isSystemAdmin && showArchived ? archivedGroups : activeGroups;

  const filteredGroups = sourceGroups.filter((g) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      g.nombre.toLowerCase().includes(q) ||
      (g.descripcion && g.descripcion.toLowerCase().includes(q))
    );
  });

  const renderLastMessagePreview = (group: ChatGroup) => {
    const lastMsg = group.ultimo_mensaje;
    if (!lastMsg) {
      return (
        <span className="text-slate-400 italic">
          {t("Sin mensajes aún · ¡Inicia el chat!")}</span>
      );
    }

    if (lastMsg.tipo === 'audio' || lastMsg.tipo === 'archivo') return <span className="truncate">{lastMsg.tipo === 'audio' ? t('Nota de voz') : lastMsg.media_meta?.fileName || lastMsg.contenido || t('Documento')}</span>;
    const sender = lastMsg.profiles?.nombre?.split(' ')[0] || t("Técnico");

    if (lastMsg.tipo === 'imagen') {
      return (
        <span className="flex items-center gap-1 text-brand-500 font-semibold">
          <Camera size={11} />
          <span>{sender}{t(": Foto de evidencia")}</span>
        </span>
      );
    }

    if (lastMsg.tipo === 'video') {
      return (
        <span className="flex items-center gap-1 text-brand-500 font-semibold">
          <Video size={11} />
          <span>{sender}{t(": Video técnico")}</span>
        </span>
      );
    }

    if (lastMsg.tipo === 'sticker') {
      return (
        <span className="flex items-center gap-1 text-brand-500 font-semibold">
          <Sparkles size={11} />
          <span>{sender}{t(": Sticker")}</span>
        </span>
      );
    }

    if (/https?:\/\/maps\.google\.com\/\?q=-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/.test(lastMsg.contenido || '')) {
      return (
        <span className="flex items-center gap-1 text-brand-500 font-semibold">
          <MapPin size={11} />
          <span>{sender}: {language === 'en' ? 'Location' : 'Ubicación'}</span>
        </span>
      );
    }

    return (
      <span className="truncate">
        <span className="font-semibold text-slate-600">{sender}: </span>
        <span>{lastMsg.contenido}</span>
      </span>
    );
  };

  return (
    <div className="flex flex-col h-full w-full bg-white select-none">
      {/* 1. List context */}
      <div className="border-b border-slate-200 px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#343e48]">
              {t("Grupos de Trabajo")}</h2>
            <p className="text-[11px] text-slate-400 font-medium">
              {activeGroups.length} {activeGroups.length === 1 ? t("grupo activo") : t("grupos activos")}
            </p>
          </div>

          <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold tabular-nums text-slate-600">{sourceGroups.length}</span>
        </div>

        {isSystemAdmin && (archivedGroups.length > 0 || showArchived) ? (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => onShowArchivedChange(false)}
              className={`rounded-md py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                !showArchived ? 'bg-white text-[#343e48] shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {t("Activos")} ({activeGroups.length})
            </button>
            <button
              type="button"
              onClick={() => onShowArchivedChange(true)}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                showArchived ? 'bg-white text-[#343e48] shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Archive size={11} />
              <span>{t("Archivados")} ({archivedGroups.length})</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* 2. Groups list */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">
            {t("Cargando grupos...")}</div>
        ) : filteredGroups.length === 0 ? (
          <div className="p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 mb-2">
              {showArchived ? <Archive size={20} /> : <MessageSquare size={20} />}
            </div>
            <p className="text-xs font-bold text-[#343e48]">
              {searchQuery ? t("Sin resultados") : showArchived ? t("Sin chats archivados") : t("Sin grupos creados")}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 max-w-xs mx-auto">
              {searchQuery
                ? t("Intenta con otro término de búsqueda.")
                : showArchived
                ? t("Los grupos archivados por administradores aparecerán aquí.")
                : isGlobalAdmin
                ? t('Usa “Nuevo grupo” en la barra superior para comenzar.')
                : t("Tu supervisor te asignará a los grupos correspondientes.")}
            </p>
          </div>
        ) : (
          filteredGroups.map((group) => {
            const isSelected = selectedGroupId === group.id;
            const groupInitial = group.nombre.charAt(0).toUpperCase();
            const lastMsgTime = group.ultimo_mensaje
              ? new Date(group.ultimo_mensaje.created_at).toLocaleTimeString(locale, {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';

            const isMenuOpen = openMenuGroupId === group.id;
            const canPin = !group.archivado;
            const canArchive = Boolean(isSystemAdmin && onToggleArchive);
            const hasMenuActions = canPin || canArchive;

            return (
              <div
                key={group.id}
                role="button" tabIndex={0} aria-label={t("Abrir grupo {value0}", { value0: group.nombre })}
                onPointerEnter={event => { if (event.pointerType !== 'touch') { clearTimeout(intentTimer.current); intentTimer.current = setTimeout(() => onIntentGroup?.(group.id), 120); } }}
                onPointerLeave={() => clearTimeout(intentTimer.current)}
                onFocus={() => onIntentGroup?.(group.id)}
                onTouchStart={() => onIntentGroup?.(group.id)}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectGroup(group.id); } }}
                onClick={() => onSelectGroup(group.id)}
                className={`group relative flex items-start gap-3 p-3.5 cursor-pointer transition-all ${
                  isMenuOpen ? 'z-20' : ''
                } ${
                  isSelected
                    ? 'bg-orange-50/70 border-l-2 border-l-[#f78c26]'
                    : 'hover:bg-slate-50 border-l-2 border-l-transparent'
                }`}
              >
                {/* Group Avatar */}
                <div className="relative shrink-0 mt-0.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-brand-500 font-bold text-xs overflow-hidden border border-orange-200/60 shadow-2xs">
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
                </div>

                {/* Info Container */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {group.is_pinned ? (
                        <Pin size={11} className="shrink-0 text-[#f78c26]" aria-hidden="true" />
                      ) : null}
                      <h3
                        className={`text-xs font-bold truncate ${
                          isSelected ? 'text-brand-500' : 'text-[#343e48]'
                        }`}
                      >
                        {group.nombre}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {lastMsgTime && (
                        <span className="text-[10px] text-slate-400 font-medium">
                          {lastMsgTime}
                        </span>
                      )}
                      {hasMenuActions ? (
                        <div className="relative" data-chat-group-menu>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuGroupId((prev) => (prev === group.id ? null : group.id));
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            title={t("Más opciones")}
                            aria-label={t("Más opciones")}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                              isMenuOpen
                                ? 'bg-orange-50 text-[#f78c26]'
                                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <ChevronDown size={14} />
                          </button>
                          {isMenuOpen ? (
                            <div
                              role="menu"
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg z-30"
                            >
                              {canPin ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuGroupId(null);
                                    onTogglePin(group);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-orange-50 hover:text-[#f78c26] transition-colors cursor-pointer"
                                >
                                  {group.is_pinned ? <PinOff size={13} /> : <Pin size={13} />}
                                  <span>{group.is_pinned ? t("Desanclar chat") : t("Anclar chat")}</span>
                                </button>
                              ) : null}
                              {canArchive ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuGroupId(null);
                                    onToggleArchive?.(group);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                                >
                                  {group.archivado ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                                  <span>{group.archivado ? t("Desarchivar chat") : t("Archivar chat")}</span>
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Badges row */}
                  <div className="flex items-center gap-1.5 mb-1">
                    {group.solo_multimedia && (
                      <span className="flex items-center gap-0.5 rounded-sm bg-amber-50 px-1.5 py-0.2 text-[9.5px] font-bold text-amber-700 border border-amber-200/80">
                        <Video size={9} />
                        <span>{t("Multimedia")}</span>
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 font-medium flex items-center gap-0.5">
                      <Users size={10} />
                      <span>{group.miembros_count || 1}</span>
                    </span>
                  </div>

                  {/* Last Message Preview */}
                  <div className="text-[11px] text-slate-500 truncate">
                    {renderLastMessagePreview(group)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
