import 'expo-sqlite/localStorage/install';
import { formatEventDay, formatEventTime, formatEventWhen } from '@nikl/utils';

/**
 * Small saved copies of server data for when the phone has no signal (tickets at the entry, the
 * door's guest list). They live in expo-sqlite's localStorage, next to the login session, and are
 * keyed by the signed-in person so someone else on the same phone never sees them.
 */

export function readSaved<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeSaved(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: the app still works online.
  }
}

export function removeSaved(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clean up.
  }
}

/** Removes every saved copy whose key starts with `prefix` and passes `keep` (default: none kept). */
export function removeSavedWhere(prefix: string, keep: (key: string) => boolean = () => false): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix) && !keep(key)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Nothing to clean up.
  }
}

/**
 * Logging out removes the saved tickets, door dates and guest lists (other people's names). Offline
 * door scans that haven't been sent are kept (they hold only ticket codes) and sync after the next login.
 */
export function clearSavedOnLogout(): void {
  removeSavedWhere('nikl:v1:', (key) => key.startsWith('nikl:v1:door-queue:'));
}

/** When a saved copy was made, in IST: "6:58 PM" today, else "Sat, 21 Nov · 6:58 PM". */
export function formatSavedAt(savedAt: string, now: Date): string {
  return formatEventDay(savedAt) === formatEventDay(now) ? formatEventTime(savedAt) : formatEventWhen(savedAt);
}
