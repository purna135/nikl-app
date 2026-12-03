import type { ComponentType } from 'react';
import type { PinMapProps } from './pin-map-types';

export type { PinMapProps } from './pin-map-types';

/** The mobile app's web build has no map; organizers use the website's own pin picker there. */
export const pinMapAvailable = false;
export const PinMap: ComponentType<PinMapProps> | null = null;
