import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import {
  Bell,
  Check,
  CheckCheck,
  ClipboardCheck,
  ListChecks,
  MessageCircle,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTranslation } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { BorderRadius, Colors, Shadow, Spacing } from '@/constants/Theme';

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

const NOTIFICATION_EMOJI_RE = /[📷🎥🔔💬🎨📎🎤📄]/gu;

function stripEmojis(text: string): string {
  return text.replace(NOTIFICATION_EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
}

function getGroupInitials(name?: string | null): string {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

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

function getKindMeta(kind: AppNotification['kind'], english: boolean) {
  switch (kind) {
    case 'chat_message':
      return {
        label: english ? 'Group chat' : 'Chat grupal',
        badgeBg: '#FFF7ED',
        badgeText: '#C2410C',
        iconBg: '#FFEDD5',
        iconColor: Colors.primary,
        Icon: MessageCircle,
      };
    case 'field_check':
      return {
        label: english ? 'Field check' : 'Registro',
        badgeBg: '#ECFDF5',
        badgeText: '#047857',
        iconBg: '#D1FAE5',
        iconColor: '#059669',
        Icon: ClipboardCheck,
      };
    case 'warranty_update':
      return {
        label: english ? 'Warranty' : 'Garantía',
        badgeBg: '#FFFBEB',
        badgeText: '#B45309',
        iconBg: '#FEF3C7',
        iconColor: '#D97706',
        Icon: ShieldCheck,
      };
    case 'system':
      return {
        label: english ? 'System' : 'Sistema',
        badgeBg: '#F1F5F9',
        badgeText: '#475569',
        iconBg: '#E2E8F0',
        iconColor: '#475569',
        Icon: Bell,
      };
    default:
      return {
        label: english ? 'Task' : 'Tarea',
        badgeBg: '#EFF6FF',
        badgeText: '#1D4ED8',
        iconBg: '#DBEAFE',
        iconColor: '#2563EB',
        Icon: ListChecks,
      };
  }
}

let cachedNotificationItems: AppNotification[] = [];
let cachedGroupMeta: Record<string, GroupMeta> = {};
type NotificationListener = (payload: {
  items: AppNotification[];
  groups: Record<string, GroupMeta>;
}) => void;
const notificationListeners = new Set<NotificationListener>();
let activeUserId: string | null = null;
let activeChannel: any = null;
let isFetching = false;

async function fetchNotifications(userId: string) {
  if (!userId || isFetching) return;
  isFetching = true;
  try {
    const { data, error } = await (supabase as any)
      .from('app_notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(35);
    if (!error && data) {
      const rows = data as AppNotification[];
      cachedNotificationItems = rows;

      const missingGroupIds = Array.from(
        new Set(
          rows
            .filter((entry) => entry.kind === 'chat_message' && entry.target_id)
            .map((entry) => entry.target_id as string)
            .filter((id) => !cachedGroupMeta[id]),
        ),
      );
      if (missingGroupIds.length > 0) {
        const { data: groupRows } = await (supabase as any)
          .from('chat_grupos')
          .select('id, nombre, foto_url')
          .in('id', missingGroupIds);
        if (groupRows) {
          const map: Record<string, GroupMeta> = { ...cachedGroupMeta };
          for (const g of groupRows as GroupMeta[]) map[g.id] = g;
          cachedGroupMeta = map;
        }
      }

      for (const listener of notificationListeners) {
        listener({ items: cachedNotificationItems, groups: cachedGroupMeta });
      }
    }
  } catch (e) {
    console.warn('Error fetching notifications:', e);
  } finally {
    isFetching = false;
  }
}

function subscribeToNotifications(userId: string, listener: NotificationListener) {
  notificationListeners.add(listener);
  if (cachedNotificationItems.length > 0) {
    listener({ items: cachedNotificationItems, groups: cachedGroupMeta });
  }

  if (activeUserId !== userId) {
    if (activeChannel) {
      void (supabase as any).removeChannel(activeChannel);
      activeChannel = null;
    }
    activeUserId = userId;
    void fetchNotifications(userId);
    activeChannel = (supabase as any)
      .channel(`mobile-notifications-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_notifications', filter: `user_id=eq.${userId}` },
        () => {
          void fetchNotifications(userId);
        },
      )
      .subscribe();
  }

  return () => {
    notificationListeners.delete(listener);
    if (notificationListeners.size === 0 && activeChannel) {
      void (supabase as any).removeChannel(activeChannel);
      activeChannel = null;
      activeUserId = null;
    }
  };
}

function MobileNotificationAvatar({
  item,
  groupMeta,
  english,
}: {
  item: AppNotification;
  groupMeta?: GroupMeta;
  english: boolean;
}) {
  const [imageError, setImageError] = useState(false);
  const kindMeta = getKindMeta(item.kind, english);
  const Icon = kindMeta.Icon;

  if (item.kind === 'chat_message') {
    const groupTitle = groupMeta?.nombre || stripEmojis(item.title);
    const showPhoto = Boolean(groupMeta?.foto_url && !imageError);

    return (
      <View style={styles.avatarWrap}>
        {showPhoto ? (
          <Image
            source={{ uri: groupMeta!.foto_url! }}
            style={styles.groupImage}
            contentFit="cover"
            transition={0}
            cachePolicy="memory-disk"
            recyclingKey={groupMeta?.id}
            onError={() => setImageError(true)}
          />
        ) : (
          <View style={styles.groupMonogram}>
            <Text style={styles.groupMonogramText}>{getGroupInitials(groupTitle)}</Text>
          </View>
        )}
        <View style={styles.cornerBadge}>
          <MessageCircle size={10} color="#FFFFFF" strokeWidth={2.5} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.itemIcon, { backgroundColor: kindMeta.iconBg }]}>
      <Icon size={19} color={kindMeta.iconColor} />
    </View>
  );
}

export const NotificationCenter = React.memo(function NotificationCenter() {
  const { profile } = useAuth();
  const { t, language } = useTranslation();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<AppNotification[]>(() => cachedNotificationItems);
  const [groupsById, setGroupsById] = useState<Record<string, GroupMeta>>(() => cachedGroupMeta);
  const client = supabase as any;
  const english = language === 'en';

  useEffect(() => {
    if (!profile?.id) return;
    return subscribeToNotifications(profile.id, ({ items: nextItems, groups }) => {
      setItems(nextItems);
      setGroupsById(groups);
    });
  }, [profile?.id]);

  const unread = useMemo(() => items.filter((item) => !item.read_at).length, [items]);
  const visibleItems = useMemo(
    () => (filter === 'unread' ? items.filter((item) => !item.read_at) : items),
    [items, filter],
  );

  const markAllRead = useCallback(async () => {
    if (!profile?.id || unread === 0) return;
    const readAt = new Date().toISOString();
    const updated = cachedNotificationItems.map((item) =>
      item.read_at ? item : { ...item, read_at: readAt },
    );
    cachedNotificationItems = updated;
    for (const listener of notificationListeners) {
      listener({ items: updated, groups: cachedGroupMeta });
    }
    await client
      .from('app_notifications')
      .update({ read_at: readAt })
      .eq('user_id', profile.id)
      .is('read_at', null);
  }, [profile?.id, unread, client]);

  const openItem = useCallback(
    async (item: AppNotification) => {
      setVisible(false);
      if (!item.read_at) {
        const readAt = new Date().toISOString();
        const updated = cachedNotificationItems.map((entry) =>
          entry.id === item.id ? { ...entry, read_at: readAt } : entry,
        );
        cachedNotificationItems = updated;
        for (const listener of notificationListeners) {
          listener({ items: updated, groups: cachedGroupMeta });
        }
        void client.from('app_notifications').update({ read_at: readAt }).eq('id', item.id);
      }
      if (item.target === 'checks') router.push('/(tabs)/checks' as any);
      else if (item.target === 'chat') {
        if (item.target_id) router.push(`/chat/${item.target_id}` as any);
        else router.push('/(tabs)/chat' as any);
      } else router.push('/(tabs)' as any);
    },
    [router, client],
  );

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Notificaciones')}
        accessibilityState={{ expanded: visible }}
        onPress={() => setVisible(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Bell size={21} color={Colors.brandSlate} strokeWidth={2.2} />
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <Pressable style={styles.backdrop} onPress={() => setVisible(false)}>
          <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderTop}>
                <View style={styles.sheetTitleRow}>
                  <Text style={styles.title}>{t('Notificaciones')}</Text>
                  <View style={[styles.countPill, unread > 0 ? styles.countPillActive : styles.countPillIdle]}>
                    <Text
                      style={[
                        styles.countPillText,
                        unread > 0 ? styles.countPillTextActive : styles.countPillTextIdle,
                      ]}
                    >
                      {unread > 0
                        ? english
                          ? `${unread} unread`
                          : `${unread} sin leer`
                        : english
                        ? 'Up to date'
                        : 'Al día'}
                    </Text>
                  </View>
                </View>

                <View style={styles.headerActions}>
                  {unread > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={english ? 'Mark all as read' : 'Marcar todas como leídas'}
                      onPress={markAllRead}
                      style={styles.iconButton}
                    >
                      <CheckCheck size={19} color={Colors.primary} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Cerrar')}
                    onPress={() => setVisible(false)}
                    style={styles.iconButton}
                  >
                    <X size={20} color={Colors.textSecondary} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.filterRow}>
                <Pressable
                  onPress={() => setFilter('all')}
                  style={[styles.filterPill, filter === 'all' && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, filter === 'all' && styles.filterPillTextActive]}>
                    {english ? `All (${items.length})` : `Todas (${items.length})`}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setFilter('unread')}
                  style={[styles.filterPill, filter === 'unread' && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, filter === 'unread' && styles.filterPillTextActive]}>
                    {english ? `Unread (${unread})` : `No leídas (${unread})`}
                  </Text>
                </Pressable>
              </View>
            </View>

            <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {loading && items.length === 0 ? <ActivityIndicator style={styles.loader} color={Colors.primary} /> : null}
              {!loading && visibleItems.length === 0 ? (
                <View style={styles.empty}>
                  <Bell size={28} color={Colors.textSecondary} />
                  <Text style={styles.emptyTitle}>
                    {filter === 'unread'
                      ? english
                        ? 'No unread notifications'
                        : 'No hay notificaciones sin leer'
                      : english
                      ? 'You are up to date'
                      : 'Estás al día'}
                  </Text>
                  <Text style={styles.emptyText}>
                    {english
                      ? 'New assignments, field checks, warranties and group chats will appear here.'
                      : 'Aquí aparecerán nuevas asignaciones, registros, garantías y mensajes de grupo.'}
                  </Text>
                </View>
              ) : null}
              {visibleItems.map((item) => {
                const kindMeta = getKindMeta(item.kind, english);
                const groupMeta =
                  item.kind === 'chat_message' && item.target_id ? groupsById[item.target_id] : undefined;
                const cleanTitle = stripEmojis(item.title);
                const cleanBody = stripEmojis(item.body);

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => openItem(item)}
                    style={({ pressed }) => [
                      styles.item,
                      !item.read_at && styles.itemUnread,
                      pressed && styles.pressed,
                    ]}
                  >
                    <MobileNotificationAvatar item={item} groupMeta={groupMeta} english={english} />
                    <View style={styles.itemBody}>
                      <View style={styles.itemMetaRow}>
                        <View style={[styles.kindChip, { backgroundColor: kindMeta.badgeBg }]}>
                          <Text style={[styles.kindChipText, { color: kindMeta.badgeText }]}>
                            {kindMeta.label}
                          </Text>
                        </View>
                        <View style={styles.timeRow}>
                          <Text style={styles.time}>{relativeTime(item.created_at, english)}</Text>
                          {!item.read_at ? (
                            <View style={styles.unreadDot} />
                          ) : (
                            <Check size={13} color={Colors.textSecondary} />
                          )}
                        </View>
                      </View>

                      <Text numberOfLines={1} style={styles.itemTitle}>
                        {cleanTitle}
                      </Text>
                      <Text numberOfLines={2} style={styles.itemText}>
                        {cleanBody}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
});

const styles = StyleSheet.create({
  trigger: { width: 44, height: 44, flexShrink: 0, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F6F7F8', position: 'relative' },
  pressed: { opacity: 0.68 },
  badge: { position: 'absolute', top: 3, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: Colors.primary, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontFamily: 'Outfit_700Bold', fontSize: 9 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(16,24,40,0.42)' },
  sheet: { maxHeight: '82%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden', ...Shadow.lg },
  sheetHeader: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: '#F8FAFC' },
  sheetHeaderTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  title: { fontFamily: 'Outfit_700Bold', fontSize: 19, color: Colors.text },
  countPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  countPillActive: { backgroundColor: '#FFEDD5' },
  countPillIdle: { backgroundColor: '#E2E8F0' },
  countPillText: { fontFamily: 'Outfit_600SemiBold', fontSize: 11 },
  countPillTextActive: { color: '#C2410C' },
  countPillTextIdle: { color: '#475569' },
  filterRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  filterPillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterPillText: { fontFamily: 'Outfit_600SemiBold', fontSize: 12, color: '#475569' },
  filterPillTextActive: { color: '#FFFFFF' },
  headerActions: { flexDirection: 'row', gap: 6 },
  iconButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  list: { flexGrow: 0, backgroundColor: '#F8FAFC' },
  listContent: { padding: Spacing.md, paddingBottom: 34 },
  loader: { marginVertical: 44 },
  item: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: BorderRadius.lg, marginBottom: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  itemUnread: { backgroundColor: '#FFFFFF', borderColor: '#FED7AA', borderLeftWidth: 4, borderLeftColor: Colors.primary },
  avatarWrap: { width: 44, height: 44, position: 'relative' },
  groupImage: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF7ED' },
  groupMonogram: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#FFEDD5', borderWidth: 1, borderColor: '#FED7AA', alignItems: 'center', justifyContent: 'center' },
  groupMonogramText: { fontFamily: 'Outfit_700Bold', fontSize: 13, color: '#C2410C' },
  cornerBadge: { position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: Colors.primary, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  itemIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1, minWidth: 0 },
  itemMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 },
  kindChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  kindChipText: { fontFamily: 'Outfit_600SemiBold', fontSize: 10 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  itemTitle: { fontFamily: 'Outfit_600SemiBold', fontSize: 14, color: Colors.text },
  itemText: { marginTop: 2, fontFamily: 'Outfit_400Regular', fontSize: 12.5, lineHeight: 17, color: Colors.textSecondary },
  time: { fontFamily: 'Outfit_500Medium', fontSize: 11, color: Colors.textSecondary },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primary },
  empty: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 48 },
  emptyTitle: { marginTop: 12, fontFamily: 'Outfit_600SemiBold', fontSize: 16, color: Colors.text },
  emptyText: { marginTop: 5, fontFamily: 'Outfit_400Regular', fontSize: 13, lineHeight: 19, textAlign: 'center', color: Colors.textSecondary },
});
