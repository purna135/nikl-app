import { useSyncExternalStore } from 'react';

/**
 * Sharing an event (founder, 4 Dec 2026; D18): `openShare` opens Nikl's share sheet
 * (components/share-sheet.tsx, mounted once in the root layout) with a designed image card,
 * WhatsApp, Copy and the phone's own share menu.
 */

export type ShareEvent = {
  title: string;
  slug: string;
  eventId: string | null;
  when: string | null;
  place: string | null;
  price: string | null;
  club: string | null;
  posterUrl: string | null;
  category: string | null;
};

let current: ShareEvent | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const read = () => current;

export function openShare(event: ShareEvent): void {
  current = event;
  emit();
}

export function closeShare(): void {
  current = null;
  emit();
}

/** The event being shared, or null when the sheet is closed. */
export function useShareTarget(): ShareEvent | null {
  return useSyncExternalStore(subscribe, read, read);
}
