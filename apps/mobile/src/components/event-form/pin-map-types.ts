import type { Pin } from '@/lib/event-form';

export type PinMapProps = {
  /** The pin, if one is dropped. */
  value: Pin | null;
  /** Where to look first when there's no pin yet (the chosen area). */
  center: Pin | null;
  /** The map was tapped here. */
  onPick: (pin: Pin) => void;
};
