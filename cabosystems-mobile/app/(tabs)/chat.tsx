import { useTranslation as useInterfaceTranslation } from '@/lib/i18n';
import { translateCurrent as translateInterface } from '@/lib/localization';
import { getLocale } from '@/lib/localization';
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { ProfileNavButton } from '@/components/ProfileNavButton';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
  Platform,
  Alert,
  ScrollView,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter, useFocusEffect } from 'expo-router';
import { afterTabPaint } from '@/lib/tabPreparation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import NetInfo from '@react-native-community/netinfo';
import {
  Search,
  Plus,
  MessageSquare,
  Video,
  Sparkles,
  Camera,
  X,
  Pin,
  PinOff,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  MapPin,
} from 'lucide-react-native';
import { Colors, Spacing, BorderRadius, Shadow } from '@/constants/Theme';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { HeaderCaboSystems, useHeaderHeight } from '@/components/HeaderCaboSystems';
import {
  getMyChatGroups,
  getCachedMyChatGroups,
  pinChatGroup,
  unpinChatGroup,
  setChatGroupArchived,
  sortChatGroups,
} from '@/lib/chatApi';
import {
  restoreChatRooms,
  getSavedChatGroups,
  subscribeChatRooms,
  loadChatRoom,
  updateSavedChatGroupMeta,
} from '@/lib/chatRoomCache';
import type { ChatGroup } from '@/types/database';

const LOGO_DARK = require('@/assets/images/Logo-CaboSystems-Field-Service-Dark.png');

function getInitials(name: string): string {
  if (!name) return 'CS';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const chatTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const chatDateFormatters = new Map<string, Intl.DateTimeFormat>();

function getChatFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let formatter = cache.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    cache.set(locale, formatter);
  }
  return formatter;
}

function formatChatTime(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const locale = getLocale();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return getChatFormatter(chatTimeFormatters, locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return translateInterface("Ayer");
  }

  return getChatFormatter(chatDateFormatters, locale, { month: 'short', day: 'numeric' }).format(date);
}

type ChatFilter = 'todos' | 'recientes' | 'evidencias' | 'archivados';

const LastMessagePreview = React.memo(function LastMessagePreview({
  group,
  userId,
}: {
  group: ChatGroup;
  userId?: string;
}) {
  const { t: tr } = useInterfaceTranslation();
  const lastMsg = group.ultimo_mensaje;
  if (!lastMsg) {
    return (
      <Text style={styles.emptyMsgText} numberOfLines={1}>{tr("Sin mensajes aún · Toca para abrir")}</Text>
    );
  }

  if (lastMsg.tipo === 'audio' || lastMsg.tipo === 'archivo') return <Text style={styles.lastMsgText} numberOfLines={1}>{lastMsg.tipo === 'audio' ? 'Audio' : lastMsg.media_meta?.fileName || lastMsg.contenido || tr("Documento")}</Text>;

  const isOwn = Boolean(userId && lastMsg.remitente_id === userId);
  const sender = isOwn
    ? (getLocale().startsWith('en') ? 'You' : 'Tú')
    : lastMsg.profiles?.nombre?.split(' ')[0] || tr("Técnico");

  if (lastMsg.tipo === 'imagen') {
    return (
      <View style={styles.mediaPreviewRow}>
        <Camera size={14} color={Colors.primary} strokeWidth={2.2} />
        <Text style={styles.mediaPreviewText} numberOfLines={1}>
          {sender}{tr(": Foto de evidencia")}</Text>
      </View>
    );
  }

  if (lastMsg.tipo === 'video') {
    return (
      <View style={styles.mediaPreviewRow}>
        <Video size={14} color={Colors.primary} strokeWidth={2.2} />
        <Text style={styles.mediaPreviewText} numberOfLines={1}>
          {sender}{tr(": Video técnico")}</Text>
      </View>
    );
  }

  if (lastMsg.tipo === 'sticker') {
    return (
      <View style={styles.mediaPreviewRow}>
        <Sparkles size={14} color={Colors.primary} strokeWidth={2.2} />
        <Text style={styles.mediaPreviewText} numberOfLines={1}>
          {sender}{tr(": Sticker")}</Text>
      </View>
    );
  }

  if (/https?:\/\/maps\.google\.com\/\?q=-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/.test(lastMsg.contenido || '')) {
    return (
      <View style={styles.mediaPreviewRow}>
        <MapPin size={14} color={Colors.primary} strokeWidth={2.2} />
        <Text style={styles.mediaPreviewText} numberOfLines={1}>
          {sender}: {getLocale().startsWith('en') ? 'Location' : 'Ubicación'}
        </Text>
      </View>
    );
  }

  return (
    <Text style={styles.lastMsgText} numberOfLines={1}>
      <Text style={styles.lastMsgSender}>{sender}: </Text>
      {lastMsg.contenido}
    </Text>
  );
});

const ChatGroupItem = React.memo(function ChatGroupItem({
  item,
  onPress,
  onLongPress,
  userId,
  isSelected = false,
}: {
  item: ChatGroup;
  onPress: (id: string) => void;
  onLongPress?: (group: ChatGroup) => void;
  userId?: string;
  isSelected?: boolean;
}) {
  const { t: tr } = useInterfaceTranslation();
  const lastMsgTime = item.ultimo_mensaje
    ? formatChatTime(item.ultimo_mensaje.created_at)
    : '';

  const initials = getInitials(item.nombre);

  const handlePressIn = useCallback(() => {
    if (userId) void loadChatRoom(userId, item.id);
  }, [userId, item.id]);

  const handlePress = useCallback(() => {
    onPress(item.id);
  }, [item.id, onPress]);

  const handleLongPress = useCallback(() => {
    onLongPress?.(item);
  }, [item, onLongPress]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('Abrir chat ') + item.nombre}
      accessibilityState={{ selected: isSelected }}
      android_ripple={{ color: 'rgba(247, 140, 38, 0.12)' }}
      style={({ pressed }) => [
        styles.groupCard,
        isSelected && styles.groupCardSelected,
        Platform.OS !== 'android' && pressed && styles.groupCardPressed,
      ]}
      onPressIn={handlePressIn}
      onPress={handlePress}
      onLongPress={handleLongPress}
    >
      {/* Avatar estilo WhatsApp con check naranja al seleccionar */}
      <View style={styles.avatarWrapper}>
        {item.foto_url ? (
          <Image
            source={{ uri: item.foto_url }}
            style={styles.avatarImage}
            contentFit="cover"
            transition={0}
            cachePolicy="memory-disk"
            recyclingKey={item.id}
          />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarInitials}>{initials}</Text>
          </View>
        )}
        {isSelected ? (
          <View style={styles.avatarCheckBadge}>
            <Check size={11} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : null}
      </View>

      {/* Detalles del Grupo (diseño WhatsApp adaptado a Cabo Systems) */}
      <View style={styles.groupInfo}>
        <View style={styles.groupHeaderRow}>
          <View style={styles.groupNameRow}>
            <Text style={styles.groupName} numberOfLines={1}>
              {item.nombre}
            </Text>
            {item.solo_multimedia ? (
              <View style={styles.multimediaBadge}>
                <Camera size={11} color={Colors.primary} strokeWidth={2.4} />
                <Text style={styles.multimediaBadgeText}>{tr("Evidencias")}</Text>
              </View>
            ) : null}
          </View>
          {!!lastMsgTime && (
            <Text style={[styles.timeText, item.is_pinned && styles.timeTextPinned]}>
              {lastMsgTime}
            </Text>
          )}
        </View>

        <View style={styles.groupFooterRow}>
          <View style={styles.lastMessageContainer}>
            <LastMessagePreview group={item} userId={userId} />
          </View>
          {item.is_pinned ? (
            <Pin size={14} color={Colors.primary} strokeWidth={2.2} style={styles.rowPinIcon} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const CHAT_SCROLL_POSITION = { disabled: true };

function sameChatGroups(prev: ChatGroup[], next: ChatGroup[]): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.nombre !== b.nombre ||
      a.foto_url !== b.foto_url ||
      Boolean(a.solo_multimedia) !== Boolean(b.solo_multimedia) ||
      Boolean(a.is_pinned) !== Boolean(b.is_pinned) ||
      (a.pinned_at || null) !== (b.pinned_at || null) ||
      Boolean(a.archivado) !== Boolean(b.archivado) ||
      a.ultimo_mensaje?.id !== b.ultimo_mensaje?.id ||
      a.ultimo_mensaje?.remitente_id !== b.ultimo_mensaje?.remitente_id ||
      a.ultimo_mensaje?.created_at !== b.ultimo_mensaje?.created_at ||
      a.ultimo_mensaje?.contenido !== b.ultimo_mensaje?.contenido ||
      a.ultimo_mensaje?.tipo !== b.ultimo_mensaje?.tipo
    ) {
      return false;
    }
  }
  return true;
}

export default function ChatTabScreen() {
  const { t: tr } = useInterfaceTranslation();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const { profile } = useAuth();
  const initialSaved = profile?.id ? getSavedChatGroups(profile.id) : [];
  const cached = (profile?.id ? getCachedMyChatGroups(profile.id) : null) ?? (initialSaved.length ? initialSaved : null);
  const [groups, setGroups] = useState<ChatGroup[]>(() => cached ?? []);
  const [loading, setLoading] = useState(() => !cached && !initialSaved.length);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('todos');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const lastFetchRef = useRef(cached ? Date.now() : 0);
  const listOwner = useRef(profile?.id ?? '');

  const applyGroups = useCallback((next: ChatGroup[]) => {
    setGroups((prev) => (sameChatGroups(prev, next) ? prev : next));
  }, []);

  const topGroupIdsKey = useMemo(
    () => groups.slice(0, 4).map((g) => g.id).join(','),
    [groups]
  );

  useEffect(() => {
    if (!profile?.id || !topGroupIdsKey) return;
    const owner = profile.id;
    for (const id of topGroupIdsKey.split(',')) {
      if (id) void loadChatRoom(owner, id);
    }
  }, [profile?.id, topGroupIdsKey]);

  useEffect(() => {
    const owner = profile?.id;
    if (listOwner.current !== (owner ?? '')) {
      listOwner.current = owner ?? '';
      const saved = owner ? getSavedChatGroups(owner) : [];
      const prepared = (owner ? getCachedMyChatGroups(owner) : null) ?? (saved.length ? saved : null);
      setGroups(prepared ?? []);
      setLoading(!prepared && !saved.length);
      lastFetchRef.current = prepared ? Date.now() : 0;
    }
    if (!owner) return;
    let active = true;
    void restoreChatRooms(owner).then(() => {
      if (!active || listOwner.current !== owner) return;
      const saved = getSavedChatGroups(owner);
      if (saved.length) {
        setGroups((previous) => (previous.length ? previous : saved));
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [profile?.id]);

  useEffect(() => {
    if (!profile?.id) return;
    const owner = profile.id;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeChatRooms(owner, () => {
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = undefined;
        if (listOwner.current !== owner) return;
        applyGroups(getSavedChatGroups(owner));
        setLoading(false);
      }, 120);
    });
    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      unsubscribe();
    };
  }, [profile?.id, applyGroups]);

  const isGlobalAdmin =
    profile?.rol === 'admin' ||
    profile?.rol === 'supervisor_instalacion' ||
    profile?.rol === 'aux_operaciones';
  const isSystemAdmin = profile?.rol === 'admin';

  const loadGroups = async () => {
    if (!profile?.id) return;
    const owner = profile.id;
    try {
      const connection = await NetInfo.fetch();
      if (listOwner.current !== owner) return;
      if (connection.isConnected === false || connection.isInternetReachable === false) {
        await restoreChatRooms(profile.id);
        applyGroups(getSavedChatGroups(profile.id));
        return;
      }
      const data = await getMyChatGroups(profile.id);
      if (listOwner.current !== owner) return;
      applyGroups(data);
      lastFetchRef.current = Date.now();
    } catch (err) {
      console.error('Error loading chat groups:', err);
    } finally {
      if (listOwner.current === owner) { setLoading(false); setRefreshing(false); }
    }
  };

  useEffect(() => {
    if (!profile?.id) return;
    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => { void loadGroups(); }, 350);
    };
    const channel = supabase
      .channel(`mobile_chat_groups_sync_${profile.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_mensajes' },
        (payload: any) => {
          const msg = payload.new as any;
          if (msg?.grupo_id) {
            setGroups((prev) =>
              sortChatGroups(
                prev.map((g) =>
                  g.id === msg.grupo_id
                    ? {
                        ...g,
                        ultimo_mensaje: {
                          id: msg.id,
                          grupo_id: msg.grupo_id,
                          remitente_id: msg.remitente_id,
                          tipo: msg.tipo || 'texto',
                          contenido: msg.contenido || '',
                          created_at: msg.created_at || new Date().toISOString(),
                        } as any,
                      }
                    : g
                )
              )
            );
          }
          scheduleReload();
        }
      )
      .subscribe();
    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      // Idle preparation may finish after this eagerly mounted tab's first render.
      const prepared = profile?.id ? getCachedMyChatGroups(profile.id, 20_000) : null;
      if (prepared) {
        applyGroups(prepared);
        setLoading(false);
        return;
      }
      if (Date.now() - lastFetchRef.current > 20000) {
        return afterTabPaint(() => { void loadGroups(); });
      }
    }, [profile?.id, applyGroups])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadGroups();
  };

  // Conteo para las cápsulas de filtro (excluyendo archivados en vistas principales)
  const stats = useMemo(() => {
    let activos = 0;
    let recientes = 0;
    let evidencias = 0;
    let archivados = 0;
    for (const g of groups) {
      if (g.archivado) {
        if (isSystemAdmin) archivados++;
        continue;
      }
      activos++;
      if (g.ultimo_mensaje) recientes++;
      if (
        g.solo_multimedia ||
        g.ultimo_mensaje?.tipo === 'imagen' ||
        g.ultimo_mensaje?.tipo === 'video'
      ) {
        evidencias++;
      }
    }
    return {
      todos: activos,
      recientes,
      evidencias,
      archivados,
    };
  }, [groups, isSystemAdmin]);

  // Lista filtrada con anclados siempre arriba
  const filteredGroups = useMemo(() => {
    const matches = groups.filter((g) => {
      if (filter === 'archivados') {
        if (!isSystemAdmin || !g.archivado) return false;
      } else if (g.archivado) {
        return false;
      }

      // 1. Filtro por buscador
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = g.nombre.toLowerCase().includes(q);
        const matchesDesc = g.descripcion && g.descripcion.toLowerCase().includes(q);
        const matchesLastMsg =
          g.ultimo_mensaje?.contenido &&
          g.ultimo_mensaje.contenido.toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesLastMsg) {
          return false;
        }
      }

      // 2. Filtro por cápsula activa
      if (filter === 'recientes') {
        return !!g.ultimo_mensaje;
      }
      if (filter === 'evidencias') {
        return (
          g.solo_multimedia ||
          g.ultimo_mensaje?.tipo === 'imagen' ||
          g.ultimo_mensaje?.tipo === 'video'
        );
      }
      return true;
    });
    return sortChatGroups([...matches]);
  }, [groups, searchQuery, filter, isSystemAdmin]);

  const handleTogglePinGroup = useCallback(async (target: ChatGroup) => {
    if (!profile?.id) return;
    const nextPinned = !target.is_pinned;
    const pinnedAt = nextPinned ? new Date().toISOString() : null;
    const optimistic = sortChatGroups(
      groups.map((g) =>
        g.id === target.id ? { ...g, is_pinned: nextPinned, pinned_at: pinnedAt } : g
      )
    );
    applyGroups(optimistic);
    updateSavedChatGroupMeta(profile.id, target.id, { is_pinned: nextPinned, pinned_at: pinnedAt });
    try {
      if (nextPinned) await pinChatGroup(target.id, profile.id);
      else await unpinChatGroup(target.id, profile.id);
    } catch {
      Alert.alert(tr("Error"), tr("No se pudo actualizar el estado del chat."));
      void loadGroups();
    }
  }, [applyGroups, groups, profile?.id, tr]);

  const handleToggleArchiveGroup = useCallback(async (target: ChatGroup) => {
    if (!profile?.id || !isSystemAdmin) return;
    const nextArchived = !target.archivado;
    const archivadoAt = nextArchived ? new Date().toISOString() : null;
    const optimistic = groups.map((g) =>
      g.id === target.id
        ? { ...g, archivado: nextArchived, archivado_at: archivadoAt, archivado_por: nextArchived ? profile.id : null }
        : g
    );
    applyGroups(optimistic);
    updateSavedChatGroupMeta(profile.id, target.id, {
      archivado: nextArchived,
      archivado_at: archivadoAt,
      archivado_por: nextArchived ? profile.id : null,
    });
    try {
      await setChatGroupArchived(target.id, nextArchived, profile.id);
    } catch {
      Alert.alert(tr("Error"), tr("No se pudo actualizar el estado del chat."));
      void loadGroups();
    }
  }, [applyGroups, groups, isSystemAdmin, profile?.id, tr]);

  const selectedSet = useMemo(() => new Set(selectedGroupIds), [selectedGroupIds]);
  const selectedGroups = useMemo(
    () => groups.filter((g) => selectedSet.has(g.id)),
    [groups, selectedSet]
  );
  const canPinSelection = useMemo(
    () => selectedGroups.some((g) => !g.archivado),
    [selectedGroups]
  );
  const shouldPinSelection = useMemo(
    () => selectedGroups.some((g) => !g.archivado && !g.is_pinned),
    [selectedGroups]
  );
  const shouldArchiveSelection = useMemo(
    () => selectedGroups.some((g) => !g.archivado),
    [selectedGroups]
  );

  const handleGroupLongPress = useCallback((target: ChatGroup) => {
    setSelectedGroupIds((prev) =>
      prev.includes(target.id) ? prev.filter((id) => id !== target.id) : [...prev, target.id]
    );
  }, []);

  const handleOpenGroup = useCallback((groupId: string) => {
    if (selectedGroupIds.length > 0) {
      setSelectedGroupIds((prev) =>
        prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
      );
      return;
    }
    if (profile?.id) {
      void loadChatRoom(profile.id, groupId);
    }
    router.push(`/chat/${groupId}` as any);
  }, [profile?.id, router, selectedGroupIds.length]);

  const handlePinSelected = useCallback(async () => {
    const targets = selectedGroups.filter((g) => !g.archivado);
    setSelectedGroupIds([]);
    for (const target of targets) {
      if (Boolean(target.is_pinned) !== shouldPinSelection) {
        await handleTogglePinGroup(target);
      }
    }
  }, [handleTogglePinGroup, selectedGroups, shouldPinSelection]);

  const handleArchiveSelected = useCallback(async () => {
    if (!isSystemAdmin) return;
    const targets = selectedGroups.filter((g) => Boolean(g.archivado) !== shouldArchiveSelection);
    setSelectedGroupIds([]);
    for (const target of targets) {
      await handleToggleArchiveGroup(target);
    }
  }, [handleToggleArchiveGroup, isSystemAdmin, selectedGroups, shouldArchiveSelection]);

  const renderGroupItem = useCallback(
    ({ item }: { item: ChatGroup }) => (
      <ChatGroupItem
        item={item}
        onPress={handleOpenGroup}
        onLongPress={handleGroupLongPress}
        userId={profile?.id}
        isSelected={selectedSet.has(item.id)}
      />
    ),
    [handleGroupLongPress, handleOpenGroup, profile?.id, selectedSet]
  );

  const filterPillWidth = Math.max(96, (Math.min(width, 960) - Spacing.md * 2 - 16) / 3);

  const listHeaderElement = useMemo(() => (
    <View style={styles.listHeaderContainer}>
      {/* Buscador TailAdmin con Botón Limpiar */}
      <View style={styles.searchContainer}>
        <Search size={17} color={Colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          accessibilityLabel={tr("Buscar canal, proyecto o mensaje")}
          placeholder={tr("Buscar canal, proyecto o mensaje...")}
          placeholderTextColor={Colors.textDisabled}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          autoCorrect={false}
        />
        {searchQuery.length > 0 && (
          <Pressable
            onPress={() => setSearchQuery('')}
            hitSlop={8}
            style={styles.clearSearchBtn}
          >
            <X size={17} color={Colors.textSecondary} />
          </Pressable>
        )}
      </View>

      {/* Cápsulas de Filtro (mismo tamaño para todos; deslizable si hay más de 3) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterPillsScroll}
        contentContainerStyle={styles.filterPillsContainer}
      >
        <Pressable
          style={({ pressed }) => [
            styles.filterPill,
            { width: filterPillWidth },
            filter === 'todos' && styles.filterPillActive,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => setFilter('todos')}
        >
          <Text
            style={[
              styles.filterPillText,
              filter === 'todos' && styles.filterPillTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >{tr("Todos")}{groups.length > 0 || !loading ? ` (${stats.todos})` : ''}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.filterPill,
            { width: filterPillWidth },
            filter === 'recientes' && styles.filterPillActive,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => setFilter('recientes')}
        >
          <Text
            style={[
              styles.filterPillText,
              filter === 'recientes' && styles.filterPillTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >{tr("Recientes")}{groups.length > 0 || !loading ? ` (${stats.recientes})` : ''}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.filterPill,
            { width: filterPillWidth },
            filter === 'evidencias' && styles.filterPillActive,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => setFilter('evidencias')}
        >
          <Text
            style={[
              styles.filterPillText,
              filter === 'evidencias' && styles.filterPillTextActive,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >{tr("Evidencias")}{groups.length > 0 || !loading ? ` (${stats.evidencias})` : ''}
          </Text>
        </Pressable>

        {isSystemAdmin && (stats.archivados > 0 || filter === 'archivados') ? (
          <Pressable
            style={({ pressed }) => [
              styles.filterPill,
              { width: filterPillWidth },
              filter === 'archivados' && styles.filterPillActive,
              pressed && { opacity: 0.8 },
            ]}
            onPress={() => setFilter('archivados')}
          >
            <Text
              style={[
                styles.filterPillText,
                filter === 'archivados' && styles.filterPillTextActive,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >{tr("Archivados")}{` (${stats.archivados})`}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  ), [searchQuery, filter, groups.length, loading, stats.todos, stats.recientes, stats.evidencias, stats.archivados, isSystemAdmin, tr, filterPillWidth]);

  const emptyStateElement = useMemo(() => {
    if (loading && groups.length === 0) {
      return <View style={{ paddingVertical: 48 }} />;
    }
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconBox}>
          {filter === 'archivados' ? (
            <Archive size={30} color={Colors.primary} strokeWidth={2.2} />
          ) : (
            <MessageSquare size={30} color={Colors.primary} strokeWidth={2.2} />
          )}
        </View>
        <Text style={styles.emptyTitle}>
          {searchQuery
            ? tr("Sin canales encontrados")
            : filter === 'archivados'
            ? tr("Sin chats archivados")
            : tr("Sin grupos activos")}
        </Text>
        <Text style={styles.emptySubtitle}>
          {searchQuery
            ? tr("No hay canales que coincidan con \"{value0}\". Intenta con otro término.", { value0: searchQuery })
            : filter === 'archivados'
            ? tr("Los grupos archivados por administradores aparecerán aquí.")
            : filter !== 'todos'
            ? tr("No hay conversaciones activas en esta sección. Cambia de filtro para ver otros grupos.")
            : isGlobalAdmin
            ? tr("Crea un nuevo canal de cuadrilla para coordinar las labores y enviar reportes técnicos.")
            : tr("Tu supervisor te asignará a los canales correspondientes a tus proyectos.")}
        </Text>
        {searchQuery || filter !== 'todos' ? (
          <Pressable
            style={({ pressed }) => [styles.resetFilterBtn, pressed && { opacity: 0.85 }]}
            onPress={() => {
              setSearchQuery('');
              setFilter('todos');
            }}
          >
            <Text style={styles.resetFilterBtnText}>{tr("Ver todos los canales")}</Text>
          </Pressable>
        ) : isGlobalAdmin ? (
          <Pressable
            style={({ pressed }) => [styles.emptyActionBtn, pressed && { opacity: 0.85 }]}
            onPress={() => router.push('/chat/new-group' as any)}
          >
            <Plus size={15} color="#FFFFFF" strokeWidth={2.6} />
            <Text style={styles.emptyActionText}>{tr("Crear Primer Canal")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }, [loading, groups.length, searchQuery, filter, isGlobalAdmin, tr, router]);

  const listContentStyle = useMemo(
    () => ({ paddingHorizontal: 0, paddingBottom: 110, paddingTop: headerHeight }),
    [headerHeight]
  );

  return (
    <View style={styles.container}>
      {/* Barra contextual estilo WhatsApp cuando hay chats seleccionados; de lo contrario HeaderCaboSystems */}
      {selectedGroupIds.length > 0 ? (
        <View style={[styles.selectionBar, { height: headerHeight, paddingTop: insets.top }]}>
          <View style={styles.selectionBarLeft}>
            <Pressable
              onPress={() => setSelectedGroupIds([])}
              style={({ pressed }) => [styles.selectionIconBtn, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={tr("Cancelar")}
              hitSlop={8}
            >
              <ArrowLeft size={22} color={Colors.brandSlate} strokeWidth={2.2} />
            </Pressable>
            <Text style={styles.selectionCount}>{selectedGroupIds.length}</Text>
          </View>

          <View style={styles.selectionBarRight}>
            {canPinSelection ? (
              <Pressable
                onPress={() => void handlePinSelected()}
                style={({ pressed }) => [styles.selectionIconBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={shouldPinSelection ? tr("Anclar chat") : tr("Desanclar chat")}
                hitSlop={8}
              >
                {shouldPinSelection ? (
                  <Pin size={21} color={Colors.brandSlate} strokeWidth={2.2} />
                ) : (
                  <PinOff size={21} color={Colors.brandSlate} strokeWidth={2.2} />
                )}
              </Pressable>
            ) : null}
            {isSystemAdmin ? (
              <Pressable
                onPress={() => void handleArchiveSelected()}
                style={({ pressed }) => [styles.selectionIconBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={shouldArchiveSelection ? tr("Archivar chat") : tr("Desarchivar chat")}
                hitSlop={8}
              >
                {shouldArchiveSelection ? (
                  <Archive size={21} color={Colors.brandSlate} strokeWidth={2.2} />
                ) : (
                  <ArchiveRestore size={21} color={Colors.brandSlate} strokeWidth={2.2} />
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <HeaderCaboSystems
          seamless
          showProjectSelector={false}
          rightAccessory={
            isGlobalAdmin ? (
              <Pressable
                style={({ pressed }) => [styles.newGroupBtn, pressed && { opacity: 0.85 }]}
                onPress={() => router.push('/chat/new-group' as any)}
                accessibilityRole="button"
                accessibilityLabel={tr("Crear nuevo chat")}
                hitSlop={8}
              >
                <Plus size={20} color="#FFFFFF" strokeWidth={2.6} />
              </Pressable>
            ) : undefined
          }
        />
      )}

      {/* Lista de Grupos */}
      <View style={styles.listWrapper}>
        <FlashList
          data={filteredGroups}
          keyExtractor={(item) => item.id}
          renderItem={renderGroupItem}
          maintainVisibleContentPosition={CHAT_SCROLL_POSITION}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={listHeaderElement}
          ListEmptyComponent={emptyStateElement}
          contentContainerStyle={listContentStyle}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[Colors.primary]}
              tintColor={Colors.primary}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: '#FFFFFF',
  },
  headerWrapper: {
    backgroundColor: '#FFFFFF', zIndex: 10,
  },
  safeArea: {
    backgroundColor: '#FFFFFF',
  },
  navContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 10,
    paddingRight: Spacing.md,
    height: 72,
    minHeight: 72,
  },
  navContainerTablet: {
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xl,
    height: 78,
    minHeight: 78,
  },
  logoGroup: {
    flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'flex-start',
    transform: [{ translateY: -3 }],
  },
  logo: {
    width: '100%', maxWidth: 220, height: 54,
  },
  logoTablet: {
    maxWidth: 250,
    height: 60,
  },
  newGroupBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: 22,
  },
  listWrapper: {
    flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center',
  },
  listHeaderContainer: {
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    paddingHorizontal: Spacing.md,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    borderRadius: 999,
    height: 44,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: '#0F172A',
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  filterPillsScroll: {
    marginBottom: 10,
  },
  filterPillsContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  filterPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  filterPillActive: {
    backgroundColor: Colors.primary,
  },
  filterPillText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  selectionBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 25,
    backgroundColor: '#F1F5F9',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  selectionBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  selectionBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectionIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCount: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 19,
    color: Colors.brandSlate,
  },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 74,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  groupCardPressed: {
    backgroundColor: '#F8FAFC',
  },
  groupCardSelected: {
    backgroundColor: '#FFF7ED',
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitials: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
    color: '#EA580C',
  },
  avatarCheckBadge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupInfo: {
    flex: 1,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  groupNameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 8,
  },
  groupName: {
    flexShrink: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15.5,
    lineHeight: 21,
    color: '#0F172A',
  },
  timeText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  timeTextPinned: {
    color: Colors.primary,
    fontFamily: 'Outfit_600SemiBold',
  },
  groupFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 1,
  },
  rowPinIcon: {
    flexShrink: 0,
  },
  multimediaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  multimediaBadgeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    color: '#EA580C',
  },
  lastMessageContainer: {
    flex: 1,
    minWidth: 0,
  },
  lastMsgText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13.5,
    lineHeight: 19,
    color: '#64748B',
  },
  lastMsgSender: {
    fontFamily: 'Outfit_600SemiBold',
    color: Colors.text,
  },
  emptyMsgText: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    lineHeight: 19,
    color: Colors.brandSlate,
  },
  mediaPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mediaPreviewText: {
    flexShrink: 1, fontFamily: 'Outfit_400Regular', fontSize: 14, lineHeight: 20, color: Colors.brandSlate,
  },
  arrowContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 2,
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 13.5,
    color: Colors.textSecondary,
  },
  emptyContainer: {
    paddingVertical: 48, alignItems: 'center', paddingHorizontal: Spacing.lg, marginTop: Spacing.sm,
  },
  emptyIconBox: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 16.5,
    color: Colors.text,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
    maxWidth: 290,
  },
  resetFilterBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.borderBrand,
  },
  resetFilterBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    color: Colors.primary,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: BorderRadius.md,
    gap: 6,
  },
  emptyActionText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    color: '#FFFFFF',
  },
});
