import type { ComponentType } from 'react';
import { nativeMapAvailable } from '@/components/events-map';
import type { PinMapProps } from './pin-map-types';

export type { PinMapProps } from './pin-map-types';

/** True in Nikl's own builds; false in Expo Go, which can't run Mapbox (same check as Explore). */
export const pinMapAvailable = nativeMapAvailable;

/**
 * The map for dropping an event's pin, or null when the native map isn't in this build.
 * Loaded lazily because importing @rnmapbox/maps without its native code throws at startup.
 */
export const PinMap: ComponentType<PinMapProps> | null = nativeMapAvailable
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- must not load in Expo Go
    (require('./pin-map-native') as typeof import('./pin-map-native')).PinMapNative
  : null;
