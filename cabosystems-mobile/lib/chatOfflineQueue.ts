import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { sendChatMessage } from './chatApi';
import type { ChatMessage, ChatMessageType } from '@/types/database';

const BASE_DIR = `${FileSystem.documentDirectory || FileSystem.cacheDirectory || ''}`;
const CHAT_MEDIA_DIR = `${BASE_DIR}chat-media/`;
const MEDIA_PREFS_URI = `${BASE_DIR}chat-media-prefs.json`;
const OUTBOX_URI = `${BASE_DIR}chat-offline-outbox.json`;

export interface QueuedChatMessage {
  localId: string;
  grupo_id: string;
  remitente_id: string;
  tipo: ChatMessageType;
  contenido?: string;
  mediaUri?: string;
  mediaMeta?: ChatMessage['media_meta'];
  reply_to_id?: string | null;
  reply?: ChatMessage['reply'] | null;
  created_at: string;
}

let prefsCache: Record<string, boolean> | null = null;
const inFlightDownloads = new Map<string, Promise<string>>();

async function readPrefs(): Promise<Record<string, boolean>> {
  if (prefsCache) return prefsCache;
  if (Platform.OS === 'web' || !BASE_DIR) {
    prefsCache = {};
    return prefsCache;
  }
  try {
    const info = await FileSystem.getInfoAsync(MEDIA_PREFS_URI);
    if (info.exists) {
      const raw = await FileSystem.readAsStringAsync(MEDIA_PREFS_URI);
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const loaded = parsed as Record<string, boolean>;
        prefsCache = loaded;
        return loaded;
      }
    }
  } catch {}
  prefsCache = {};
  return prefsCache;
}

export async function getGroupSkipMediaSave(groupId: string): Promise<boolean> {
  if (!groupId) return false;
  const prefs = await readPrefs();
  return Boolean(prefs[groupId]);
}

export async function clearGroupCachedMedia(groupId: string): Promise<void> {
  if (Platform.OS === 'web' || !CHAT_MEDIA_DIR || !groupId) return;
  try {
    await FileSystem.deleteAsync(`${CHAT_MEDIA_DIR}${groupId}/`, { idempotent: true });
  } catch {}
}

export async function setGroupSkipMediaSave(groupId: string, skip: boolean): Promise<void> {
  if (!groupId) return;
  const prefs = await readPrefs();
  const next = { ...prefs, [groupId]: skip };
  prefsCache = next;
  if (Platform.OS !== 'web' && BASE_DIR) {
    await FileSystem.writeAsStringAsync(MEDIA_PREFS_URI, JSON.stringify(next)).catch(() => {});
  }
  if (skip) {
    await clearGroupCachedMedia(groupId);
  }
}

export async function resolveCachedChatImageUri(
  groupId: string,
  messageId: string,
  remoteUrl: string,
  skipMediaSave: boolean
): Promise<string> {
  if (skipMediaSave || Platform.OS === 'web' || !CHAT_MEDIA_DIR || !remoteUrl.startsWith('http')) {
    return remoteUrl;
  }
  const key = `${groupId}:${messageId}`;
  const existingJob = inFlightDownloads.get(key);
  if (existingJob) return existingJob;

  const job = (async () => {
    try {
      const dir = `${CHAT_MEDIA_DIR}${groupId}/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const extMatch = /\.([a-zA-Z0-9]{2,5})(?:$|\?)/.exec(remoteUrl);
      const ext = extMatch ? extMatch[1] : 'jpg';
      const localUri = `${dir}${messageId}.${ext}`;
      const info = await FileSystem.getInfoAsync(localUri);
      if (info.exists && (info.size || 0) > 100) return localUri;
      const downloaded = await FileSystem.downloadAsync(remoteUrl, localUri);
      return downloaded?.uri || remoteUrl;
    } catch {
      return remoteUrl;
    } finally {
      inFlightDownloads.delete(key);
    }
  })();

  inFlightDownloads.set(key, job);
  return job;
}

async function readAllOutbox(): Promise<QueuedChatMessage[]> {
  if (Platform.OS === 'web' || !BASE_DIR) return [];
  try {
    const info = await FileSystem.getInfoAsync(OUTBOX_URI);
    if (!info.exists) return [];
    const raw = await FileSystem.readAsStringAsync(OUTBOX_URI);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAllOutbox(items: QueuedChatMessage[]): Promise<void> {
  if (Platform.OS === 'web' || !BASE_DIR) return;
  try {
    if (items.length === 0) {
      await FileSystem.deleteAsync(OUTBOX_URI, { idempotent: true });
    } else {
      await FileSystem.writeAsStringAsync(OUTBOX_URI, JSON.stringify(items));
    }
  } catch {}
}

export async function readQueuedChatMessages(userId: string, groupId?: string): Promise<QueuedChatMessage[]> {
  const all = await readAllOutbox();
  return all.filter((m) => m.remitente_id === userId && (!groupId || m.grupo_id === groupId));
}

export async function enqueueChatMessage(item: QueuedChatMessage): Promise<void> {
  const all = await readAllOutbox();
  all.push(item);
  await writeAllOutbox(all);
}

export async function removeQueuedChatMessage(localId: string): Promise<void> {
  const all = await readAllOutbox();
  await writeAllOutbox(all.filter((m) => m.localId !== localId));
}

let flushingOutbox = false;

export async function flushQueuedChatMessages(
  userId: string,
  onSent?: (localId: string, sent: ChatMessage) => void
): Promise<number> {
  if (flushingOutbox || !userId) return 0;
  flushingOutbox = true;
  let sentCount = 0;
  try {
    const all = await readAllOutbox();
    const mine = all.filter((m) => m.remitente_id === userId);
    if (mine.length === 0) return 0;

    const sentIds = new Set<string>();
    for (const item of mine) {
      try {
        const sent = await sendChatMessage({
          grupo_id: item.grupo_id,
          remitente_id: item.remitente_id,
          tipo: item.tipo,
          contenido: item.contenido,
          mediaUri: item.mediaUri,
          mediaMeta: item.mediaMeta,
          reply_to_id: item.reply_to_id ?? undefined,
        });
        sentIds.add(item.localId);
        sentCount += 1;
        onSent?.(item.localId, sent);
      } catch {
        // Stop on network error to preserve message order
        break;
      }
    }

    if (sentIds.size > 0) {
      const remaining = (await readAllOutbox()).filter((m) => !sentIds.has(m.localId));
      await writeAllOutbox(remaining);
    }
    return sentCount;
  } finally {
    flushingOutbox = false;
  }
}

export function queuedToChatMessage(item: QueuedChatMessage): ChatMessage & { __pending?: boolean } {
  return {
    id: item.localId,
    grupo_id: item.grupo_id,
    remitente_id: item.remitente_id,
    tipo: item.tipo,
    contenido: item.contenido || '',
    media_url: item.mediaUri || null,
    media_thumbnail_url: null,
    media_meta: item.mediaMeta || null,
    reply_to_id: item.reply_to_id || null,
    reply: item.reply || null,
    created_at: item.created_at,
    reacciones: [],
    __pending: true,
  } as unknown as ChatMessage & { __pending?: boolean };
}
