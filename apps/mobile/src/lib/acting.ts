import { useCallback, useSyncExternalStore } from 'react';
import { useAuth } from './auth';
import { invalidate, useFocusData } from './focus-data';
import { fetchMyClubs, type MyClub } from './organizer';
import { readSaved, removeSaved, writeSaved } from './offline';
import { supabase } from './supabase';

/**
 * Who you're using the app as (DECISIONS.md P47): yourself, or one of the clubs you organize,
 * like switching accounts on Instagram. One login; the choice is remembered on this phone per
 * person ("nikl:v1:acting:<user id>", cleared on logout with the other saved data).
 */

export type ActingAs = { kind: 'me' } | { kind: 'club'; clubId: string };

const ME: ActingAs = { kind: 'me' };
const key = (userId: string) => `nikl:v1:acting:${userId}`;

const listeners = new Set<() => void>();
const cache = new Map<string, ActingAs>();
/** When each person last switched (ms): a club list loaded before that may not include a new club yet. */
const switchedAt = new Map<string, number>();

function read(userId: string | null): ActingAs {
  if (!userId) return ME;
  const hit = cache.get(userId);
  if (hit) return hit;
  const saved = readSaved<{ clubId?: string }>(key(userId));
  const value: ActingAs = saved?.clubId ? { kind: 'club', clubId: saved.clubId } : ME;
  cache.set(userId, value);
  return value;
}

/** Forgets every choice kept in memory (on logout; the saved copies are removed with the other saved data). */
export function resetActing(): void {
  cache.clear();
  switchedAt.clear();
  listeners.forEach((l) => l());
}

// Logging out forgets the choice (listening here, not in auth.tsx, keeps the two files from importing each other).
supabase?.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') resetActing();
});

/** Switch to yourself or to one of your clubs. */
export function setActingAs(userId: string, next: ActingAs): void {
  cache.set(userId, next);
  switchedAt.set(userId, Date.now());
  // A club created a moment ago isn't in the loaded list yet: load the list again.
  invalidate('my-clubs:');
  if (next.kind === 'club') writeSaved(key(userId), { clubId: next.clubId });
  else removeSaved(key(userId));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The account you're acting as, and your clubs. A saved club you're no longer an organizer of
 * (removed, or the club was deleted) falls back to yourself once your clubs have loaded.
 */
export function useActingAs() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const acting = useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => ME,
  );
  const load = useCallback(() => fetchMyClubs(), []);
  const clubs = useFocusData(userId ? `my-clubs:${userId}` : null, load);
  const list: MyClub[] = clubs.data ?? [];
  const club = acting.kind === 'club' ? (list.find((c) => c.id === acting.clubId) ?? null) : null;
  // Only a list loaded after the last switch can say the club isn't yours any more.
  const loadedAfterSwitch = clubs.fetchedAt !== null && clubs.fetchedAt >= (userId ? (switchedAt.get(userId) ?? 0) : 0);
  const stale = acting.kind === 'club' && clubs.data !== null && !club && loadedAfterSwitch && !clubs.failed;
  const waiting = acting.kind === 'club' && !club && !stale && !clubs.failed;
  return {
    userId,
    /** 'club' only when that club is one of yours (and loaded). */
    acting: stale ? ME : acting,
    club: stale ? null : club,
    clubs: list,
    /** True while your clubs load, or while a just-chosen club isn't in the list yet. */
    clubsLoading: clubs.loading || waiting,
    refreshClubs: clubs.refresh,
    switchTo: (next: ActingAs) => {
      if (userId) setActingAs(userId, next);
    },
  };
}
