import React from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';

export function LocationPreviewMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  return (
    <View style={styles.container} pointerEvents="none">
      <MapView
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        liteMode
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        initialRegion={{
          latitude,
          longitude,
          latitudeDelta: 0.004,
          longitudeDelta: 0.004,
        }}
      >
        <Marker coordinate={{ latitude, longitude }} />
      </MapView>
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
  map: {
    width: '100%',
    height: '100%',
  },
});
