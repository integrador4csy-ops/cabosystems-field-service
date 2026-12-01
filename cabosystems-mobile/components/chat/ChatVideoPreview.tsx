import React, { memo, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { ChatPalette as P } from '@/constants/Theme';

// Feed cells display static posters; only opening a video allocates a decoder.
// Los mensajes antiguos (o enviados desde la web) no traen media_thumbnail_url:
// en ese caso se genera el poster una sola vez por video y se cachea en memoria,
// para que el feed muestre el primer fotograma en vez del placeholder sólido.
const localPosters = new Map<string, string>();

export const ChatVideoPreview = memo(function ChatVideoPreview({ url, thumbnailUrl }: {
  url: string; thumbnailUrl?: string | null;
}) {
  const [localPoster, setLocalPoster] = useState<string | null>(() => localPosters.get(url) ?? null);

  useEffect(() => {
    if (thumbnailUrl) return;
    const cached = localPosters.get(url);
    if (cached) {
      if (cached !== localPoster) setLocalPoster(cached);
      return;
    }
    let cancelled = false;
    // Fuera del frame inicial para no frenar el scroll del feed.
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { createChatVideoPoster } = await import('../../lib/chatVideoPoster');
          const poster = await createChatVideoPoster(url);
          localPosters.set(url, poster);
          if (!cancelled) setLocalPoster(poster);
        } catch {
          // Best-effort: se queda el placeholder sólido.
        }
      })();
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url, thumbnailUrl, localPoster]);

  const uri = thumbnailUrl || localPoster;
  return uri ? (
    <Image source={{ uri }} style={StyleSheet.absoluteFill}
      contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} />
  ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: P.slate }]} />;
});
