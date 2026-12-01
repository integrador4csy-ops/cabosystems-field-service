import type { Translator } from './uiTranslations';

const NOTIFICATION_EMOJI_RE = /[📷🎥🔔💬🎨📎🎤📄]/gu;

/** Remove legacy emoji prefixes from notification titles and message bodies. */
export function stripNotificationEmojis(text: string): string {
  return text.replace(NOTIFICATION_EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
}

/** Build a clean, emoji-free preview string for a chat message notification. */
export function formatChatMessagePreview(
  messageType: string | null | undefined,
  content: string | null | undefined,
  t: Translator,
): string {
  const cleanContent = stripNotificationEmojis(content || '');
  switch (messageType) {
    case 'imagen':
      return cleanContent ? `${t('Foto')} · ${cleanContent}` : t('Foto');
    case 'video':
      return cleanContent ? `${t('Video')} · ${cleanContent}` : t('Video');
    case 'audio':
      return cleanContent ? `${t('Nota de voz')} · ${cleanContent}` : t('Nota de voz');
    case 'documento':
    case 'archivo':
      return cleanContent ? `${t('Documento')} · ${cleanContent}` : t('Documento');
    case 'sticker':
      return t('Sticker');
    case 'sistema':
      return cleanContent || t('Avance de tarea');
    default:
      return cleanContent || t('Nuevo mensaje');
  }
}

/** Return 1-2 uppercase initials for a group avatar fallback. */
export function getGroupInitials(name?: string | null): string {
  const words = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
