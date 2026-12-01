import { useTranslation } from '../../context/LanguageContext';
import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useSidebar } from '../../context/SidebarContext';
import {
  getMyChatGroups,
  pinChatGroup,
  setChatGroupArchived,
  sortChatGroups,
  unpinChatGroup,
} from '../../lib/chatApi';
import type { ChatGroup } from '../../types/chat';
import { GroupList } from './GroupList';
import { ChatConversation } from './ChatConversation';
import { CreateGroupModal } from './CreateGroupModal';
import { GroupInfoDrawer } from './GroupInfoDrawer';
import { MessageSquare } from 'lucide-react';
import { useSectionResources, canSpeculate, type SectionResources } from '../../context/SectionResources';
import { prefetchConversation } from '../../lib/chatSnapshot';

export async function prefetchChat(resources: SectionResources, userId: string) {
  const groups = await resources.queries.load('chat-groups', () => getMyChatGroups(userId), false, 15_000);
  const firstActive = groups.find((g) => !g.archivado) || groups[0];
  if (firstActive) await prefetchConversation(resources, firstActive.id);
}

export const ChatView: React.FC = () => {
  const { t } = useTranslation();
  const { user, adminProfile } = useAdminAuth();
  const { targetGroupId, setTargetGroupId, chatSearchQuery, chatCreateVersion } = useSidebar();
  const currentUserId = user?.id || '';
  const resources = useSectionResources();
  const cached = resources.queries.read<ChatGroup[]>('chat-groups');
  const isGlobalAdmin =
    adminProfile?.rol === 'admin' ||
    adminProfile?.rol === 'supervisor_instalacion';
  const isSystemAdmin = adminProfile?.rol === 'admin';

  const [groups, setGroups] = useState<ChatGroup[]>(cached || []);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(() => {
    if (!cached?.length) return null;
    const firstActive = cached.find((g) => !g.archivado);
    return (firstActive || cached[0]).id;
  });
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(!cached);
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals / Drawers
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isInfoDrawerOpen, setIsInfoDrawerOpen] = useState(false);
  const createRequest = React.useRef(chatCreateVersion);

  useEffect(() => {
    if (createRequest.current === chatCreateVersion) return;
    createRequest.current = chatCreateVersion;
    if (isGlobalAdmin) setIsCreateModalOpen(true);
  }, [chatCreateVersion, isGlobalAdmin]);

  const loadGroups = useCallback(async (force = true) => {
    if (!currentUserId) return;
    try {
      setLoadError(null);
      const data = await resources.queries.load('chat-groups', () => getMyChatGroups(currentUserId), force, 15_000);
      setGroups(data);
      // Auto-select first active group if none is selected or selected group no longer exists/visible
      setSelectedGroupId((prev) => {
        if (prev) {
          const matched = data.find((g) => g.id === prev);
          if (matched && (isSystemAdmin || !matched.archivado)) return prev;
        }
        const firstActive = data.find((g) => !g.archivado);
        return firstActive ? firstActive.id : (isSystemAdmin && data.length > 0 ? data[0].id : null);
      });
    } catch (err) {
      console.error('Error loading groups in ChatView:', err);
      setLoadError(t("No se pudieron cargar los grupos. Intenta de nuevo."));
    } finally {
      setLoading(false);
      resources.markReady();
    }
  }, [currentUserId, isSystemAdmin, t, resources]);

  const handleTogglePinGroup = useCallback(async (targetGroup: ChatGroup) => {
    if (!currentUserId) return;
    const nextPinned = !targetGroup.is_pinned;
    const prevGroups = groups;
    const nextPinnedAt = nextPinned ? new Date().toISOString() : null;
    const optimistic = sortChatGroups(
      groups.map((g) =>
        g.id === targetGroup.id ? { ...g, is_pinned: nextPinned, pinned_at: nextPinnedAt } : g
      )
    );
    setGroups(optimistic);
    resources.queries.invalidate('chat-groups');
    try {
      if (nextPinned) {
        await pinChatGroup(targetGroup.id, currentUserId);
      } else {
        await unpinChatGroup(targetGroup.id, currentUserId);
      }
      void loadGroups(true);
    } catch (err) {
      console.error('Error toggling pin on chat group:', err);
      setGroups(prevGroups);
      setLoadError(t("No se pudo actualizar el estado del chat."));
    }
  }, [currentUserId, groups, loadGroups, resources.queries, t]);

  const handleToggleArchiveGroup = useCallback(async (targetGroup: ChatGroup) => {
    if (!currentUserId || !isSystemAdmin) return;
    const nextArchived = !targetGroup.archivado;
    const prevGroups = groups;
    const optimistic = groups.map((g) =>
      g.id === targetGroup.id
        ? { ...g, archivado: nextArchived, archivado_at: nextArchived ? new Date().toISOString() : null }
        : g
    );
    setGroups(optimistic);
    resources.queries.invalidate('chat-groups');
    if (selectedGroupId === targetGroup.id && nextArchived && !showArchived) {
      const nextActive = optimistic.find((g) => !g.archivado);
      setSelectedGroupId(nextActive ? nextActive.id : null);
    }
    try {
      await setChatGroupArchived(targetGroup.id, nextArchived, currentUserId);
      void loadGroups(true);
    } catch (err) {
      console.error('Error toggling archive on chat group:', err);
      setGroups(prevGroups);
      setLoadError(t("No se pudo actualizar el estado del chat."));
    }
  }, [currentUserId, groups, isSystemAdmin, loadGroups, resources.queries, selectedGroupId, showArchived, t]);

  // Si se hizo clic en una notificación para un grupo específico, seleccionarlo
  useEffect(() => {
    if (targetGroupId && groups.length > 0) {
      const target = groups.find((g) => g.id === targetGroupId);
      if (target) {
        if (target.archivado && isSystemAdmin) setShowArchived(true);
        setSelectedGroupId(targetGroupId);
        setMobileConversationOpen(true);
        setTargetGroupId(null);
      }
    }
  }, [targetGroupId, groups, isSystemAdmin, setTargetGroupId]);

  const loadGroupsRef = React.useRef(loadGroups);
  loadGroupsRef.current = loadGroups;

  useEffect(() => {
    if (currentUserId) {
      void loadGroupsRef.current(false);
      const refreshOnVisible = () => {
        if (document.visibilityState === 'visible') void loadGroupsRef.current(true);
      };
      window.addEventListener('focus', refreshOnVisible);
      document.addEventListener('visibilitychange', refreshOnVisible);

      let reloadTimer: ReturnType<typeof setTimeout> | undefined;
      const scheduleReload = (delayMs = 120) => {
        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          resources.queries.invalidate('chat-groups');
          void loadGroupsRef.current(true);
        }, delayMs);
      };
      const memberSubConfig = isGlobalAdmin
        ? { event: '*' as const, schema: 'public', table: 'chat_miembros' }
        : { event: '*' as const, schema: 'public', table: 'chat_miembros', filter: `profile_id=eq.${currentUserId}` };

      // Realtime subscription for chat_grupos, chat_miembros & chat_mensajes to auto-refresh & move active group to top
      const channelName = `chat_groups_list_sync_${currentUserId}_${Math.random().toString(36).slice(2, 8)}`;
      const channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_grupos' },
          () => scheduleReload(120)
        )
        .on(
          'postgres_changes',
          memberSubConfig,
          () => scheduleReload(120)
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_mensajes' },
          (payload) => {
            const msg = payload.new as any;
            resources.queries.invalidate('chat-groups');
            if (msg?.grupo_id) {
              setGroups((prev) =>
                sortChatGroups(
                  prev.map((g) => {
                    if (g.id !== msg.grupo_id) return g;
                    const cachedProfile =
                      g.ultimo_mensaje?.remitente_id === msg.remitente_id
                        ? g.ultimo_mensaje?.profiles
                        : undefined;
                    return {
                      ...g,
                      ultimo_mensaje: {
                        id: msg.id,
                        grupo_id: msg.grupo_id,
                        remitente_id: msg.remitente_id,
                        tipo: msg.tipo || 'texto',
                        contenido: msg.contenido || '',
                        created_at: msg.created_at || new Date().toISOString(),
                        profiles: cachedProfile,
                      } as any,
                    };
                  })
                )
              );
            }
            scheduleReload(50);
          }
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'chat_mensajes' },
          () => {
            resources.queries.invalidate('chat-groups');
            scheduleReload(120);
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && document.visibilityState === 'visible') {
            resources.queries.invalidate('chat-groups');
            void loadGroupsRef.current(true);
          }
        });

      // Fallback sync while tab is visible in case a Realtime event is delayed or dropped
      const syncInterval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          resources.queries.invalidate('chat-groups');
          void loadGroupsRef.current(true);
        }
      }, 4000);

      return () => {
        if (reloadTimer) clearTimeout(reloadTimer);
        clearInterval(syncInterval);
        window.removeEventListener('focus', refreshOnVisible);
        document.removeEventListener('visibilitychange', refreshOnVisible);
        void supabase.removeChannel(channel);
      };
    }
  }, [currentUserId, isGlobalAdmin, resources]);

  const rawSelected = groups.find((g) => g.id === selectedGroupId) || null;
  const selectedGroup = rawSelected && (!rawSelected.archivado || isSystemAdmin) ? rawSelected : null;

  return (
    <div className="operational-panel flex h-full w-full overflow-hidden">
      {/* 1. Left pane: group conversations */}
      <div className={`w-full lg:w-80 xl:w-96 shrink-0 h-full overflow-hidden flex-col lg:border-r lg:border-slate-200 ${mobileConversationOpen && selectedGroup ? 'hidden lg:flex' : 'flex'}`}>
        {loadError && <div role="alert" className="border-b border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{t(loadError)}<button type="button" onClick={() => void loadGroups()} className="ml-2 underline underline-offset-2">{t("Reintentar")}</button></div>}
        <GroupList
          groups={groups}
          selectedGroupId={selectedGroupId}
          onSelectGroup={(id) => { setSelectedGroupId(id); setMobileConversationOpen(true); }}
          onIntentGroup={id => { if (canSpeculate()) { const intent = `chat:${id}`; resources.setIntent(intent); void resources.prefetch(() => prefetchConversation(resources, id), intent); } }}
          searchQuery={chatSearchQuery}
          isGlobalAdmin={isGlobalAdmin}
          isSystemAdmin={isSystemAdmin}
          showArchived={showArchived}
          onShowArchivedChange={(next) => {
            setShowArchived(next);
            const firstMatch = groups.find((g) => Boolean(g.archivado) === next);
            if (firstMatch) setSelectedGroupId(firstMatch.id);
          }}
          onTogglePin={(g) => void handleTogglePinGroup(g)}
          onToggleArchive={isSystemAdmin ? (g) => void handleToggleArchiveGroup(g) : undefined}
          loading={loading}
        />
      </div>

      {/* 2. Right pane: active conversation */}
      <div className={`flex-1 min-w-0 h-full overflow-hidden flex-col ${mobileConversationOpen && selectedGroup ? 'flex' : 'hidden lg:flex'}`}>
        {selectedGroup ? (
          <ChatConversation
            key={selectedGroup.id}
            group={selectedGroup}
            currentUserId={currentUserId}
            currentUserName={adminProfile?.nombre || adminProfile?.full_name || user?.email?.split('@')[0] || t('Técnico')}
            isGlobalAdmin={isGlobalAdmin}
            isSystemAdmin={isSystemAdmin}
            onToggleArchive={isSystemAdmin ? () => void handleToggleArchiveGroup(selectedGroup) : undefined}
            onBack={() => setMobileConversationOpen(false)}
            onOpenInfo={() => setIsInfoDrawerOpen(true)}
            onGroupChanged={loadGroups}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-100 text-brand-500 mb-4">
              <MessageSquare size={32} />
            </div>
            <h3 className="text-base font-bold text-[#343e48]">
              {t("Chat Grupal CaboSystems")}</h3>
            <p className="mt-1.5 text-xs text-slate-500 max-w-sm leading-relaxed">
              {t("Selecciona un grupo de trabajo en la columna izquierda o crea uno nuevo para coordinar instalaciones, compartir evidencias fotográficas y videos técnicos con el equipo de campo.")}</p>
            {isGlobalAdmin && <p className="mt-4 text-xs font-semibold text-brand-700">{t('Usa “Nuevo grupo” en la barra superior para comenzar.')}</p>}
          </div>
        )}
      </div>

      {/* 3. Create Group Modal */}
      <CreateGroupModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        creatorId={currentUserId}
        onGroupCreated={(newGrp) => {
          loadGroups();
          setSelectedGroupId(newGrp.id);
          setMobileConversationOpen(true);
        }}
      />

      {/* 4. Group Info & Members Drawer */}
      <GroupInfoDrawer
        isOpen={isInfoDrawerOpen}
        onClose={() => setIsInfoDrawerOpen(false)}
        group={selectedGroup}
        currentUserId={currentUserId}
        isGlobalAdmin={isGlobalAdmin}
        isSystemAdmin={isSystemAdmin}
        onTogglePin={selectedGroup ? () => void handleTogglePinGroup(selectedGroup) : undefined}
        onToggleArchive={isSystemAdmin && selectedGroup ? () => void handleToggleArchiveGroup(selectedGroup) : undefined}
        onGroupUpdated={loadGroups}
        onGroupDeleted={() => {
          setIsInfoDrawerOpen(false);
          loadGroups();
        }}
      />
    </div>
  );
};
