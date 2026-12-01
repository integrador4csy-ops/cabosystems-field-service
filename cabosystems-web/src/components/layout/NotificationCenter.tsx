import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ClipboardCheck,
  ListChecks,
  MessageCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSidebar } from '../../context/SidebarContext';
import { useTranslation } from '../../context/LanguageContext';
import { getGroupInitials, stripNotificationEmojis } from '../../lib/notificationPresentation';

type AppNotification = {
  id: string;
  kind: 'task_assigned' | 'field_check' | 'chat_message' | 'warranty_update' | 'system';
  title: string;
  body: string;
  target: string | null;
  target_id: string | null;
  read_at: string | null;
  created_at: string;
};

type GroupMeta = {
  id: string;
  nombre: string;
  foto_url: string | null;
};

const notificationClient = supabase as any;
let notificationChannelSequence = 0;

function relativeTime(value: string, english: boolean) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return english ? 'Now' : 'Ahora';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return english ? `${minutes}m ago` : `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return english ? `${hours}h ago` : `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return english ? `${days}d ago` : `Hace ${days} d`;
}

async function fetchNotificationsAndMissingGroups(
  userId: string,
  cachedGroups: Record<string, GroupMeta>,
): Promise<{ rows: AppNotification[]; newGroups: Record<string, GroupMeta> } | null> {
  const { data, error } = await notificationClient
    .from('app_notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(35);

  if (error) return null;
  const rows = (data || []) as AppNotification[];

  const missingGroupIds = Array.from(
    new Set(
      rows
        .filter((entry) => entry.kind === 'chat_message' && entry.target_id && !cachedGroups[entry.target_id])
        .map((entry) => entry.target_id as string),
    ),
  );

  if (missingGroupIds.length === 0) {
    return { rows, newGroups: {} };
  }

  const { data: groupRows } = await notificationClient
    .from('chat_grupos')
    .select('id, nombre, foto_url')
    .in('id', missingGroupIds);

  const newGroups: Record<string, GroupMeta> = {};
  if (groupRows) {
    for (const g of groupRows as GroupMeta[]) {
      newGroups[g.id] = g;
    }
  }
  return { rows, newGroups };
}

function getKindMeta(kind: AppNotification['kind'], english: boolean) {
  switch (kind) {
    case 'chat_message':
      return {
        label: english ? 'Group chat' : 'Chat grupal',
        badgeClass: 'bg-orange-50 text-brand-700 border-orange-200/80',
        iconBoxClass: 'bg-orange-100 text-brand-600 border-orange-200',
        Icon: MessageCircle,
      };
    case 'field_check':
      return {
        label: english ? 'Field check' : 'Registro',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        iconBoxClass: 'bg-emerald-50 text-emerald-600 border-emerald-200',
        Icon: ClipboardCheck,
      };
    case 'warranty_update':
      return {
        label: english ? 'Warranty' : 'Garantía',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
        iconBoxClass: 'bg-amber-50 text-amber-600 border-amber-200',
        Icon: ShieldCheck,
      };
    case 'system':
      return {
        label: english ? 'System' : 'Sistema',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        iconBoxClass: 'bg-slate-100 text-slate-600 border-slate-200',
        Icon: Bell,
      };
    default:
      return {
        label: english ? 'Task' : 'Tarea',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/80',
        iconBoxClass: 'bg-blue-50 text-blue-600 border-blue-200',
        Icon: ListChecks,
      };
  }
}

function NotificationAvatar({
  item,
  groupMeta,
  english,
}: {
  item: AppNotification;
  groupMeta?: GroupMeta;
  english: boolean;
}) {
  const [imageError, setImageError] = useState(false);
  const { iconBoxClass, Icon } = getKindMeta(item.kind, english);

  if (item.kind === 'chat_message') {
    const groupTitle = groupMeta?.nombre || stripNotificationEmojis(item.title);
    const showGroupPhoto = Boolean(groupMeta?.foto_url && !imageError);

    return (
      <span className="relative h-11 w-11 shrink-0">
        <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-orange-200/80 bg-orange-100 text-xs font-bold text-brand-700 shadow-2xs">
          {showGroupPhoto ? (
            <img
              src={groupMeta!.foto_url!}
              alt={groupTitle}
              className="h-full w-full object-cover"
              onError={() => setImageError(true)}
            />
          ) : (
            <span>{getGroupInitials(groupTitle)}</span>
          )}
        </span>
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 border-white bg-brand-500 text-white shadow-xs"
        >
          <MessageCircle size={9} strokeWidth={2.5} />
        </span>
      </span>
    );
  }

  return (
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${iconBoxClass}`}>
      <Icon size={19} strokeWidth={2.1} />
    </span>
  );
}

export function NotificationCenter() {
  const { user } = useAdminAuth();
  const userId = user?.id;
  const { setActiveItem, setTargetGroupId } = useSidebar();
  const { language, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [groupsById, setGroupsById] = useState<Record<string, GroupMeta>>({});
  const groupsCacheRef = useRef<Record<string, GroupMeta>>({});
  const rootRef = useRef<HTMLDivElement>(null);

  const loading = Boolean(userId && loadedUserId !== userId);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const syncNotifications = async () => {
      const result = await fetchNotificationsAndMissingGroups(userId, groupsCacheRef.current);
      if (!active) return;
      if (result) {
        setItems(result.rows);
        if (Object.keys(result.newGroups).length > 0) {
          const merged = { ...groupsCacheRef.current, ...result.newGroups };
          groupsCacheRef.current = merged;
          setGroupsById(merged);
        }
      }
      setLoadedUserId(userId);
    };

    void syncNotifications();
    const channel = notificationClient
      .channel(`web-notifications-${userId}-${++notificationChannelSequence}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_notifications', filter: `user_id=eq.${userId}` },
        () => { void syncNotifications(); },
      )
      .subscribe();

    return () => {
      active = false;
      void notificationClient.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const unread = useMemo(() => items.filter((item) => !item.read_at).length, [items]);
  const visibleItems = useMemo(
    () => (filter === 'unread' ? items.filter((item) => !item.read_at) : items),
    [items, filter],
  );

  const markAllRead = useCallback(async () => {
    if (!userId || unread === 0) return;
    const readAt = new Date().toISOString();
    setItems((current) => current.map((item) => (item.read_at ? item : { ...item, read_at: readAt })));
    await notificationClient
      .from('app_notifications')
      .update({ read_at: readAt })
      .eq('user_id', userId)
      .is('read_at', null);
  }, [userId, unread]);

  const openItem = (item: AppNotification) => {
    setOpen(false);
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, read_at: readAt } : entry)),
      );
      void notificationClient.from('app_notifications').update({ read_at: readAt }).eq('id', item.id);
    }
    if (item.target === 'chat') {
      if (item.target_id) setTargetGroupId(item.target_id);
      setActiveItem('chat');
    } else if (item.target === 'tasks') {
      setActiveItem('proyectos');
    } else if (item.target === 'warranties') {
      setActiveItem('garantias');
    } else if (item.target === 'checks') {
      setActiveItem('radar');
    }
  };

  const english = language === 'en';
  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={t('Notificaciones')}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/25 cursor-pointer ${
          open ? 'bg-orange-50 text-brand-600' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
        }`}
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-brand-500 px-0.5 text-[9px] font-bold leading-none text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-12 z-[120] flex max-h-[min(640px,calc(100vh-88px))] w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/12"
          role="dialog"
          aria-label={t('Notificaciones')}
        >
          {/* Header */}
          <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-bold text-slate-900">{t('Notificaciones')}</h2>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    unread > 0
                      ? 'bg-orange-100 text-brand-700'
                      : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {unread > 0
                    ? english
                      ? `${unread} unread`
                      : `${unread} sin leer`
                    : english
                    ? 'Up to date'
                    : 'Al día'}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    title={english ? 'Mark all as read' : 'Marcar todas como leídas'}
                    aria-label={english ? 'Mark all as read' : 'Marcar todas como leídas'}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-600 hover:bg-orange-50 transition-colors cursor-pointer"
                  >
                    <CheckCheck size={15} />
                    <span className="hidden sm:inline">{english ? 'Mark all' : 'Marcar leídas'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('Cerrar')}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Filter tabs */}
            <div className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  filter === 'all'
                    ? 'bg-brand-500 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {english ? `All (${items.length})` : `Todas (${items.length})`}
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  filter === 'unread'
                    ? 'bg-brand-500 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {english ? `Unread (${unread})` : `No leídas (${unread})`}
              </button>
            </div>
          </div>

          {/* List */}
          <div className="overflow-y-auto p-2.5 space-y-1.5 bg-slate-50/35">
            {loading && items.length === 0 && (
              <div className="py-12 text-center text-sm text-slate-500">{t('Cargando...')}</div>
            )}

            {!loading && visibleItems.length === 0 && (
              <div className="px-6 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Bell size={24} />
                </span>
                <p className="mt-3 font-semibold text-slate-800">
                  {filter === 'unread'
                    ? english
                      ? 'No unread notifications'
                      : 'No hay notificaciones sin leer'
                    : english
                    ? 'You are up to date'
                    : 'Estás al día'}
                </p>
                <p className="mx-auto mt-1 max-w-64 text-xs leading-5 text-slate-500">
                  {english
                    ? 'New assignments, field checks, warranties and group chats will appear here.'
                    : 'Aquí aparecerán nuevas asignaciones, registros, garantías y mensajes de grupo.'}
                </p>
              </div>
            )}

            {visibleItems.map((item) => {
              const kindMeta = getKindMeta(item.kind, english);
              const groupMeta = item.kind === 'chat_message' && item.target_id
                ? groupsById[item.target_id]
                : undefined;
              const cleanTitle = stripNotificationEmojis(item.title);
              const cleanBody = stripNotificationEmojis(item.body);

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => openItem(item)}
                  className={`group flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    item.read_at
                      ? 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/80'
                      : 'border-orange-200/90 border-l-4 border-l-brand-500 bg-white shadow-2xs hover:bg-orange-50/40'
                  }`}
                >
                  <NotificationAvatar item={item} groupMeta={groupMeta} english={english} />

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.2 text-[10px] font-semibold ${kindMeta.badgeClass}`}
                      >
                        {kindMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-medium text-slate-400">
                        <span>{relativeTime(item.created_at, english)}</span>
                        {item.read_at ? (
                          <Check size={13} className="text-slate-300" aria-hidden="true" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-brand-500" aria-hidden="true" />
                        )}
                      </span>
                    </span>

                    <span className="mt-1 block truncate text-sm font-semibold text-slate-900 group-hover:text-brand-600 transition-colors">
                      {cleanTitle}
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-slate-600">
                      {cleanBody}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
