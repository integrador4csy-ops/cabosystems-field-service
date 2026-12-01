import { supabase } from './supabase';
import type {
  ChatGroup,
  ChatMember,
  ChatMessage,
  ChatMessageType,
  ChatPin,
} from '../types/chat';
import type { Profile } from '../types/fleet';

/**
 * Sube un archivo multimedia (imagen o video) desde la web al bucket de Supabase Storage
 */
export async function uploadChatMedia(
  file: File | Blob,
  folder: 'messages' | 'groups' | 'stickers' = 'messages',
  customFileName?: string
): Promise<string> {
  try {
    if (file.size > 50 * 1024 * 1024) throw new Error('El archivo supera 50 MB.');
    const ext = customFileName
      ? customFileName.split('.').pop()?.toLowerCase() || 'jpg'
      : (file instanceof File && file.name.split('.').pop()?.toLowerCase()) || 'jpg';
    
    const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;

    const { data, error } = await supabase.storage
      .from('chat-media')
      .upload(fileName, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });

    if (error) throw error;

    const { data: publicUrlData } = supabase.storage
      .from('chat-media')
      .getPublicUrl(data.path);

    return publicUrlData.publicUrl;
  } catch (error) {
    console.error('Error uploading chat media:', error);
    throw error;
  }
}

/**
 * Obtener todos los grupos en los que participa el usuario
 */
export async function getMyChatGroups(userId: string): Promise<ChatGroup[]> {
  try {
    // The caller already has the signed-in user. Every query remains protected by RLS.
    const effectiveUserId = userId;

    if (!effectiveUserId) return [];

    // 1. Obtener perfil para verificar si es Super Admin (rol === 'admin'), membresías del usuario y grupos donde sea creador
    const [profileRes, memRes, createdRes] = await Promise.all([
      supabase.from('profiles').select('rol').eq('id', effectiveUserId).maybeSingle(),
      supabase
        .from('chat_miembros')
        .select('grupo_id, rol')
        .eq('profile_id', effectiveUserId),
      supabase
        .from('chat_grupos')
        .select('id')
        .eq('creado_por', effectiveUserId),
    ]);

    if (memRes.error) throw memRes.error;
    if (createdRes.error) throw createdRes.error;
    const isSuperAdmin = profileRes.data?.rol === 'admin';
    const memberships = memRes.data || [];
    const createdGroups = createdRes.data || [];

    const roleMap = new Map<string, string>();
    for (const m of memberships) {
      roleMap.set(m.grupo_id, m.rol);
    }
    for (const c of createdGroups) {
      if (!roleMap.has(c.id)) {
        roleMap.set(c.id, 'admin');
      }
    }

    const allGroupIds = Array.from(
      new Set([...memberships.map((m) => m.grupo_id), ...createdGroups.map((g) => g.id)])
    );

    // Si no es Super Admin y no tiene grupos, retornar vacío
    if (!isSuperAdmin && allGroupIds.length === 0) return [];

    // 2. Obtener los grupos (Super Admin ve todos sin restricción de IDs)
    type EmbeddedChatGroupRow = ChatGroup & {
      member_totals: Array<{ count?: number }>;
      latest_messages: ChatMessage[];
      my_pins?: Array<{ pinned_at?: string | null }>;
    };
    let query = supabase
      .from('chat_grupos')
      .select('*, proyecto:proyectos(id, desarrollo, villa), member_totals:chat_miembros(count), latest_messages:chat_mensajes(*, profiles(nombre, avatar_url, rol)), my_pins:chat_pinned_groups(pinned_at)');

    if (!isSuperAdmin) {
      query = query.in('id', allGroupIds);
    }

    const { data: groups, error: grpError } = await query
      .order('created_at', { referencedTable: 'latest_messages', ascending: false })
      .order('id', { referencedTable: 'latest_messages', ascending: false })
      .limit(1, { referencedTable: 'latest_messages' })
      .order('created_at', { ascending: false });

    if (grpError) throw grpError;
    if (!groups) return [];

    // Embedded counts and a per-group message limit keep this at four requests.
    // Each relation still uses the signed-in user's existing RLS policies.
    const enhancedGroups: ChatGroup[] = (groups as unknown as EmbeddedChatGroupRow[]).map(({ member_totals, latest_messages, my_pins, ...g }) => {
      const pinnedAt = my_pins?.[0]?.pinned_at || null;
      return {
        ...g,
        archivado: Boolean(g.archivado),
        is_pinned: Boolean(pinnedAt),
        pinned_at: pinnedAt,
        miembros_count: member_totals[0]?.count ?? 0,
        ultimo_mensaje: (latest_messages[0] as unknown as ChatMessage) || null,
        mi_rol: (roleMap.get(g.id) || (isSuperAdmin || g.creado_por === effectiveUserId ? 'admin' : 'miembro')) as ChatGroup['mi_rol'],
      };
    });

    return sortChatGroups(enhancedGroups);
  } catch (error) {
    console.error('Error fetching chat groups:', error);
    throw error;
  }
}

/**
 * Obtener detalles de un grupo específico
 */
export async function getChatGroupDetails(
  groupId: string,
  userId: string
): Promise<ChatGroup | null> {
  const { data: authData } = await supabase.auth.getUser();
  const effectiveUserId = authData?.user?.id || userId;

  const { data: group, error: grpError } = await supabase
    .from('chat_grupos')
    .select('*, proyecto:proyectos(id, desarrollo, villa)')
    .eq('id', groupId)
    .single();

  if (grpError || !group) return null;

  const [{ data: member }, { data: profile }, { data: pinRow }] = await Promise.all([
    supabase
      .from('chat_miembros')
      .select('rol')
      .eq('grupo_id', groupId)
      .eq('profile_id', effectiveUserId)
      .maybeSingle(),
    supabase
      .from('profiles')
      .select('rol')
      .eq('id', effectiveUserId)
      .maybeSingle(),
    supabase
      .from('chat_pinned_groups')
      .select('pinned_at')
      .eq('grupo_id', groupId)
      .eq('profile_id', effectiveUserId)
      .maybeSingle(),
  ]);

  const isSuperAdmin = profile?.rol === 'admin';

  const { count } = await supabase
    .from('chat_miembros')
    .select('*', { count: 'exact', head: true })
    .eq('grupo_id', groupId);

  return {
    ...group,
    archivado: Boolean(group.archivado),
    is_pinned: Boolean(pinRow?.pinned_at),
    pinned_at: pinRow?.pinned_at ?? null,
    miembros_count: count ?? 1,
    mi_rol: (member?.rol || (isSuperAdmin || group.creado_por === effectiveUserId ? 'admin' : 'miembro')) as any,
  };
}

/**
 * Obtener miembros de un grupo con su perfil completo
 */
export async function getGroupMembers(groupId: string): Promise<ChatMember[]> {
  const { data, error } = await supabase
    .from('chat_miembros')
    .select('*, profiles(*)')
    .eq('grupo_id', groupId)
    .order('rol', { ascending: true });

  if (error) throw error;
  return (data ?? []) as ChatMember[];
}

/**
 * Obtener todos los archivos adjuntos y multimedia de un grupo
 */
export async function getGroupAttachments(groupId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_mensajes')
    .select('*, profiles(*)')
    .eq('grupo_id', groupId)
    .not('media_url', 'is', null)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as ChatMessage[];
}

/**
 * Obtener mensajes de un grupo con perfiles y reacciones
 */
export async function getGroupMessages(
  groupId: string,
  limit = 80
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_mensajes')
    .select('*, profiles(*), reacciones:chat_reacciones(*, profiles(nombre, avatar_url))')
    .eq('grupo_id', groupId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return hydrateChatReplies(((data ?? []) as unknown as ChatMessage[]).reverse());
}

// Fetch quoted parents together, including originals outside the current message window.
// Avoid relying on PostgREST's self-referencing composite relationship inference.
async function hydrateChatReplies(messages: ChatMessage[]): Promise<ChatMessage[]> {
  const parentIds = [...new Set(messages.flatMap((message) => message.reply_to_id ? [message.reply_to_id] : []))];
  if (!parentIds.length) return messages;
  const { data, error } = await supabase.from('chat_mensajes').select('*, profiles(*)').in('id', parentIds);
  if (error) throw error;
  const parents = new Map(((data ?? []) as ChatMessage[]).map((message) => [message.id, message]));
  return messages.map((message) => ({ ...message, reply: message.reply_to_id ? parents.get(message.reply_to_id) ?? null : null }));
}

export async function getChatMessage(id: string): Promise<ChatMessage | null> {
  const { data, error } = await supabase.from('chat_mensajes')
    .select('*, profiles(*), reacciones:chat_reacciones(*, profiles(nombre, avatar_url))')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? (await hydrateChatReplies([data as unknown as ChatMessage]))[0] : null;
}

export async function getChatPins(groupId: string): Promise<ChatPin[]> {
  const { data, error } = await supabase.from('chat_pins')
    .select('*')
    .eq('grupo_id', groupId).order('created_at', { ascending: false });
  if (error) throw error;
  if (!data?.length) return [];
  const { data: messages, error: messageError } = await supabase.from('chat_mensajes').select('*, profiles(*)').in('id', data.map((pin) => pin.mensaje_id));
  if (messageError) throw messageError;
  const byId = new Map(((messages ?? []) as ChatMessage[]).map((message) => [message.id, message]));
  return data.flatMap((pin) => { const message = byId.get(pin.mensaje_id); return message ? [{ ...pin, message } as ChatPin] : []; });
}

export async function pinChatMessage(message: ChatMessage, userId: string): Promise<void> {
  const { error } = await supabase.from('chat_pins').insert({ mensaje_id: message.id, grupo_id: message.grupo_id, pinned_by: userId });
  if (error && error.code !== '23505') throw error;
}

export async function unpinChatMessage(messageId: string): Promise<void> {
  const { data, error } = await supabase.from('chat_pins').delete().eq('mensaje_id', messageId).select('mensaje_id');
  if (error) throw error;
  if (!data?.length) throw new Error('No permission to unpin this message.');
}

/**
 * Crear un nuevo grupo (Admins & Supervisores)
 */
export async function createChatGroup(params: {
  nombre: string;
  descripcion?: string;
  fotoFile?: File | null;
  solo_multimedia: boolean;
  proyecto_id?: string | null;
  creatorId: string;
  memberIds: string[];
}): Promise<ChatGroup> {
  const { data: authData } = await supabase.auth.getUser();
  const effectiveCreatorId = authData?.user?.id || params.creatorId;

  let foto_url: string | null = null;
  if (params.fotoFile) {
    foto_url = await uploadChatMedia(params.fotoFile, 'groups');
  }

  // 1. Insertar grupo
  const { data: group, error: grpError } = await supabase
    .from('chat_grupos')
    .insert({
      nombre: params.nombre.trim(),
      descripcion: params.descripcion?.trim() || null,
      foto_url,
      creado_por: effectiveCreatorId,
      solo_multimedia: params.solo_multimedia,
      proyecto_id: params.proyecto_id || null,
    })
    .select('*, proyecto:proyectos(id, desarrollo, villa)')
    .single();

  if (grpError) throw grpError;

  // 2. Insertar miembros (Creador como admin, los demás como miembros)
  const allMembers = [
    { grupo_id: group.id, profile_id: effectiveCreatorId, rol: 'admin' },
    ...params.memberIds
      .filter((id) => id !== effectiveCreatorId)
      .map((id) => ({ grupo_id: group.id, profile_id: id, rol: 'miembro' })),
  ];

  const { error: memError } = await supabase
    .from('chat_miembros')
    .insert(allMembers);

  if (memError) throw memError;

  return {
    ...group,
    mi_rol: 'admin',
    miembros_count: allMembers.length,
  };
}

/**
 * Actualizar configuración de un grupo
 */
export async function updateChatGroup(
  groupId: string,
  updates: {
    nombre?: string;
    descripcion?: string;
    fotoFile?: File | null;
    solo_multimedia?: boolean;
    proyecto_id?: string | null;
  }
): Promise<void> {
  const payload: any = {};
  if (updates.nombre !== undefined) payload.nombre = updates.nombre.trim();
  if (updates.descripcion !== undefined) payload.descripcion = updates.descripcion.trim();
  if (updates.solo_multimedia !== undefined) payload.solo_multimedia = updates.solo_multimedia;
  if (updates.proyecto_id !== undefined) payload.proyecto_id = updates.proyecto_id || null;

  if (updates.fotoFile) {
    payload.foto_url = await uploadChatMedia(updates.fotoFile, 'groups');
  }

  const { error } = await supabase
    .from('chat_grupos')
    .update(payload)
    .eq('id', groupId);

  if (error) throw error;
}

/**
 * Agregar integrantes al grupo
 */
export async function addChatGroupMembers(
  groupId: string,
  profileIds: string[]
): Promise<void> {
  const records = profileIds.map((id) => ({
    grupo_id: groupId,
    profile_id: id,
    rol: 'miembro',
  }));

  const { error } = await supabase
    .from('chat_miembros')
    .insert(records);

  if (error) throw error;
}

/**
 * Expulsar integrante del grupo
 */
export async function removeChatGroupMember(
  groupId: string,
  profileId: string
): Promise<void> {
  const { error } = await supabase
    .from('chat_miembros')
    .delete()
    .eq('grupo_id', groupId)
    .eq('profile_id', profileId);

  if (error) throw error;
}

/**
 * Eliminar grupo por completo
 */
export async function deleteChatGroup(groupId: string): Promise<void> {
  const { error } = await supabase
    .from('chat_grupos')
    .delete()
    .eq('id', groupId);

  if (error) throw error;
}

/**
 * Enviar un mensaje (Texto, Imagen o Video)
 */
export async function sendChatMessage(params: {
  grupo_id: string;
  remitente_id: string;
  tipo: ChatMessageType;
  contenido?: string | null;
  mediaFile?: File | Blob | null;
  mediaMeta?: ChatMessage['media_meta'];
  reply_to_id?: string | null;
}): Promise<ChatMessage> {
  let media_url: string | null = null;

  if (params.mediaFile && ['imagen', 'video', 'archivo', 'audio'].includes(params.tipo)) {
    media_url = await uploadChatMedia(params.mediaFile, 'messages');
  }

  const { data, error } = await supabase
    .from('chat_mensajes')
    .insert({
      grupo_id: params.grupo_id,
      remitente_id: params.remitente_id,
      tipo: params.tipo,
      contenido: params.contenido || null,
      media_url,
      media_meta: params.mediaMeta || null,
      reply_to_id: params.reply_to_id || null,
    })
    .select('*, profiles(*)')
    .single();

  if (error) throw error;

  // Disparar notificación push a los dispositivos móviles del grupo
  supabase.functions
    .invoke('chat-push-notifications', {
      body: {
        record: {
          id: data.id,
          grupo_id: params.grupo_id,
          remitente_id: params.remitente_id,
          tipo: params.tipo,
          contenido: params.contenido || null,
        },
      },
    })
    .catch((err) => {
      console.warn('Push notification dispatch error from web:', err);
    });

  return data as ChatMessage;
}

/**
 * Eliminar mensaje individual (Admin o Remitente)
 */
export async function deleteChatMessage(messageId: string): Promise<void> {
  const { data, error } = await supabase
    .from('chat_mensajes')
    .delete()
    .eq('id', messageId).select('id');

  if (error) throw error;
  if (!data?.length) throw new Error('No permission to delete this message.');
}

/**
 * Reaccionar con emoji a un mensaje
 */
export async function toggleChatReaction(
  mensaje_id: string,
  profile_id: string,
  emoji: string
): Promise<void> {
  const { data: existing, error: readError } = await supabase
    .from('chat_reacciones')
    .select('id')
    .eq('mensaje_id', mensaje_id)
    .eq('profile_id', profile_id)
    .eq('emoji', emoji)
    .maybeSingle();

  if (readError) throw readError;
  const { error } = existing
    ? await supabase.from('chat_reacciones').delete().eq('id', existing.id)
    : await supabase.from('chat_reacciones').insert({
      mensaje_id,
      profile_id,
      emoji,
    });
  if (error) throw error;
}

/**
 * Obtener todos los perfiles de colaboradores disponibles
 */
export async function getAllProfilesForInvite(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('activo', true)
    .order('nombre', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Profile[];
}

export interface ChatGroupTaskActivityItem {
  id: number;
  request_id: string;
  actor_name: string;
  tarea_id: string;
  tarea_titulo: string;
  subtarea_id: string | null;
  subtarea_titulo: string | null;
  accion: 'estado' | 'subtarea';
  anterior: string | null;
  siguiente: string;
  estado_registrado: string;
  comentario: string | null;
  evidencia_path: string | null;
  evidence_url?: string | null;
  captured_at: string;
  accepted_at: string;
}

export function sortChatGroups(groups: ChatGroup[]): ChatGroup[] {
  return [...groups].sort((a, b) => {
    const pinnedDiff = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
    if (pinnedDiff !== 0) return pinnedDiff;
    if (a.is_pinned && b.is_pinned) {
      const pinTimeA = Date.parse(a.pinned_at || '') || 0;
      const pinTimeB = Date.parse(b.pinned_at || '') || 0;
      if (pinTimeB !== pinTimeA) return pinTimeB - pinTimeA;
    }
    const timeA = Date.parse(a.ultimo_mensaje?.created_at || a.created_at || '') || 0;
    const timeB = Date.parse(b.ultimo_mensaje?.created_at || b.created_at || '') || 0;
    return timeB - timeA || a.id.localeCompare(b.id);
  });
}

export async function pinChatGroup(groupId: string, userId: string): Promise<string> {
  const pinnedAt = new Date().toISOString();
  const { error } = await supabase
    .from('chat_pinned_groups')
    .upsert(
      { grupo_id: groupId, profile_id: userId, pinned_at: pinnedAt },
      { onConflict: 'grupo_id,profile_id' }
    );
  if (error) throw error;
  return pinnedAt;
}

export async function unpinChatGroup(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('chat_pinned_groups')
    .delete()
    .eq('grupo_id', groupId)
    .eq('profile_id', userId);
  if (error) throw error;
}

export async function setChatGroupArchived(
  groupId: string,
  archived: boolean,
  actorId?: string
): Promise<void> {
  const { error } = await supabase
    .from('chat_grupos')
    .update({
      archivado: archived,
      archivado_at: archived ? new Date().toISOString() : null,
      archivado_por: archived ? actorId || null : null,
    })
    .eq('id', groupId);
  if (error) throw error;
}

/**
 * Obtener avances y tareas realizadas de la villa vinculada al grupo
 */
export async function getChatGroupTaskActivity(
  groupId: string,
  limit = 20,
  offset = 0
): Promise<ChatGroupTaskActivityItem[]> {
  const { data, error } = await supabase.rpc('get_chat_group_task_activity', {
    p_group_id: groupId,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    console.error('Error fetching chat group task activity:', error);
    throw error;
  }

  const items = (data || []) as ChatGroupTaskActivityItem[];
  return Promise.all(
    items.map(async (item) => {
      if (!item.evidencia_path) return { ...item, evidence_url: null };
      try {
        const signed = await supabase.storage
          .from('task-evidence')
          .createSignedUrl(item.evidencia_path, 3600);
        return {
          ...item,
          evidence_url: signed.error ? null : signed.data.signedUrl,
        };
      } catch {
        return { ...item, evidence_url: null };
      }
    })
  );
}
