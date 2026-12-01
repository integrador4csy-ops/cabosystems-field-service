import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { MapPin } from 'lucide-react-native';

export function LocationPreviewMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  if (Platform.OS === 'web') {
    const src = `https://maps.google.com/maps?q=${encodeURIComponent(`${latitude},${longitude}`)}&z=16&output=embed`;
    return (
      <View style={styles.container}>
        <iframe
          title="Google Maps"
          src={src}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none' }}
        />
      </View>
    );
  }
  return (
    <View style={[styles.container, styles.fallback]}>
      <View style={styles.pinBadge}>
        <MapPin size={20} color="#FFFFFF" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 120,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
  },
  pinBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
