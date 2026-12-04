import type { ComponentType } from 'react';
import { NativeModules } from 'react-native';
import { EventsMapWebView } from './events-map-webview';
import type { EventsMapProps } from './events-map-types';

export type { EventsMapProps, MapPoint } from './events-map-types';

/**
 * True in Nikl's own builds (development, preview, store), false in Expo Go, which can't run
 * Mapbox's native code. Explore then uses the lighter WebView map instead.
 */
export const nativeMapAvailable = NativeModules.RNMBXModule != null;

const TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? '';
/** Both maps need Mapbox's public token (`pk.`, never a secret `sk.` one). */
export const mapTokenAvailable = /^pk\.[\w.-]+$/.test(TOKEN);

function WebViewMap(props: EventsMapProps) {
  return <EventsMapWebView {...props} token={TOKEN} />;
}

/**
 * The Explore map (DECISIONS.md D4): the native Mapbox map in Nikl's own builds, Mapbox GL JS in a
 * WebView in Expo Go, or null without a Mapbox token (Explore then shows the list with a note).
 * The native map is loaded lazily because importing @rnmapbox/maps without its native code throws at startup.
 */
export const EventsMap: ComponentType<EventsMapProps> | null = !mapTokenAvailable
  ? null
  : nativeMapAvailable
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- must not load in Expo Go
      (require('./events-map-native') as typeof import('./events-map-native')).EventsMapNative
    : WebViewMap;
