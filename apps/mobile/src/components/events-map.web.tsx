import type { ComponentType } from 'react';
import type { EventsMapProps } from './events-map-types';

export type { EventsMapProps, MapPoint } from './events-map-types';

/** The mobile app's web build shows the list only; the website (apps/web) has its own map. */
export const nativeMapAvailable = false;
/** No map here, but not because a token is missing: Explore shows no "map unavailable" note on web. */
export const mapTokenAvailable = true;
export const EventsMap: ComponentType<EventsMapProps> | null = null;
