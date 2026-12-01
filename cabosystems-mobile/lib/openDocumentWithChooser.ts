import { Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function inferDocumentMimeType(fileName?: string | null, url?: string | null, explicitMime?: string | null): string | null {
  if (explicitMime && explicitMime !== 'application/octet-stream') {
    return explicitMime;
  }
  const source = (fileName || url || '').split('?')[0].split('#')[0];
  const dotIdx = source.lastIndexOf('.');
  if (dotIdx === -1) return explicitMime || null;
  const ext = source.slice(dotIdx + 1).toLowerCase();
  return EXTENSION_MIME_MAP[ext] || explicitMime || null;
}

export function isDocumentFile(fileName?: string | null, url?: string | null, mimeType?: string | null): boolean {
  const mime = inferDocumentMimeType(fileName, url, mimeType);
  if (!mime) return false;
  return (
    mime === 'application/pdf' ||
    mime.includes('word') ||
    mime.includes('excel') ||
    mime.includes('spreadsheet') ||
    mime.includes('powerpoint') ||
    mime.includes('presentation') ||
    mime === 'text/csv'
  );
}

/**
 * Downloads a remote document (PDF, Word, Excel, etc.) to local cache on Android
 * and launches ACTION_VIEW with a content:// URI + MIME type so Android shows
 * the native "Abrir con" ("Open with") app chooser.
 */
export async function openDocumentWithChooser(options: {
  url: string;
  fileName?: string | null;
  mimeType?: string | null;
}): Promise<void> {
  const { url, fileName, mimeType } = options;
  const resolvedMime = inferDocumentMimeType(fileName, url, mimeType);

  if (Platform.OS === 'android' && resolvedMime) {
    try {
      const baseDir = `${FileSystem.cacheDirectory}docs/`;
      const dirInfo = await FileSystem.getInfoAsync(baseDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(baseDir, { intermediates: true });
      }

      const rawName = (fileName || url.split('?')[0].split('/').pop() || 'documento').replace(/[^a-zA-Z0-9._-]/g, '_');
      const localUri = `${baseDir}${Date.now()}-${rawName}`;
      const download = await FileSystem.downloadAsync(url, localUri);

      if (download.status >= 200 && download.status < 300) {
        const contentUri = await FileSystem.getContentUriAsync(download.uri);
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: resolvedMime,
        });
        return;
      }
    } catch (err) {
      console.warn('IntentLauncher document open failed, falling back to Linking:', err);
    }
  }

  await Linking.openURL(url);
}
