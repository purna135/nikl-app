import { useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { Camera, MapView, MarkerView, setAccessToken } from '@rnmapbox/maps';
import { BBSR_CENTER } from '@nikl/utils';
import { T } from '@/components/ui';
import { roundPin } from '@/lib/event-form';
import { space, useNiklTheme } from '@/theme';
import type { PinMapProps } from './pin-map-types';

const TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
const hasToken = Boolean(TOKEN && TOKEN.startsWith('pk.'));
if (hasToken) void setAccessToken(TOKEN!);

const PIN = 26;

/** Native Mapbox map: tap where the event happens to drop the pin, tap again to move it. */
export function PinMapNative({ value, center, onPick }: PinMapProps) {
  const t = useNiklTheme();
  const dark = useColorScheme() === 'dark';
  const [failed, setFailed] = useState(!hasToken);
  // Where the map opens: the pin, else the chosen area, else the middle of Bhubaneswar.
  const [start] = useState(() => {
    const at = value ?? center;
    return at ? { centerCoordinate: [at.lng, at.lat], zoomLevel: value ? 15.5 : 14 } : { centerCoordinate: [BBSR_CENTER.lng, BBSR_CENTER.lat], zoomLevel: 11.5 };
  });

  if (failed) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.fallback, { backgroundColor: t.surface2 }]}>
        <T variant="small" style={{ textAlign: 'center' }}>
          The map isn’t available right now. You can add the pin later.
        </T>
      </View>
    );
  }

  return (
    <MapView
      style={StyleSheet.absoluteFill}
      styleURL={dark ? 'mapbox://styles/mapbox/dark-v11' : 'mapbox://styles/mapbox/streets-v12'}
      // Mapbox's terms require the logo and attribution to stay visible.
      logoEnabled
      attributionEnabled
      scaleBarEnabled={false}
      compassEnabled={false}
      pitchEnabled={false}
      rotateEnabled={false}
      onMapLoadingError={() => setFailed(true)}
      onPress={(feature) => {
        const [lng, lat] = feature.geometry.coordinates;
        if (typeof lat === 'number' && typeof lng === 'number') onPick(roundPin(lat, lng));
      }}
      accessibilityLabel="Map: tap where the event happens">
      <Camera defaultSettings={start} />
      {value && (
        <MarkerView coordinate={[value.lng, value.lat]} allowOverlap anchor={{ x: 0.5, y: 0.5 }}>
          <View style={[styles.pin, styles.noTouch, { backgroundColor: t.accent, borderColor: t.onAccent }]} accessibilityLabel="Event pin" />
        </MarkerView>
      )}
    </MapView>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  noTouch: { pointerEvents: 'none' },
  pin: { width: PIN, height: PIN, borderRadius: PIN / 2, borderWidth: 4, boxShadow: '0 2px 6px rgba(0, 0, 0, 0.3)' },
});
