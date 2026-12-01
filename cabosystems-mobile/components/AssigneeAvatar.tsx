import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

export function AssigneeAvatar({
  name,
  avatarUrl,
  size = 20,
}: {
  name?: string | null;
  avatarUrl?: string | null;
  size?: number;
}) {
  if (!name && !avatarUrl) return null;

  const initials = (name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';

  const radius = size / 2;

  if (avatarUrl) {
    return (
      <Image
        source={{ uri: avatarUrl }}
        style={[
          styles.avatarImage,
          { width: size, height: size, borderRadius: radius },
        ]}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityLabel={name || undefined}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatarFallback,
        { width: size, height: size, borderRadius: radius },
      ]}
      accessibilityLabel={name || undefined}
    >
      <Text style={[styles.avatarInitials, { fontSize: Math.max(8, Math.round(size * 0.44)) }]}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarImage: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9',
    flexShrink: 0,
  },
  avatarFallback: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarInitials: {
    fontFamily: 'Outfit_700Bold',
    color: '#EA580C',
    includeFontPadding: false,
  },
});
