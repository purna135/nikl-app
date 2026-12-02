import { useCallback } from 'react';
import { useAuth } from './auth';
import { useFocusData } from './focus-data';
import { supabase } from './supabase';

/**
 * City Passport (DECISIONS.md P40): events gone to (a ticket checked in at the door), clubs, the
 * kinds of events tried (stamps) and badges. Public like the rest of a profile.
 */

export type Badge = { id: string; name: string; description: string; icon: string; earnedAt: string | null };
export type Passport = { events: number; clubs: number; categories: string[]; badges: Badge[] };

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);

/** Every badge, earned ones first. Anything that doesn't look like a badge is skipped. */
function parseBadges(value: unknown): Badge[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): Badge[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const b = item as Record<string, unknown>;
    const id = text(b.id);
    const name = text(b.name);
    if (!id || !name) return [];
    return [{ id, name, description: text(b.description) ?? '', icon: text(b.icon) ?? '🏅', earnedAt: text(b.earned_at) }];
  });
}

/** Null when there's no such person (or you two blocked each other). Throws on failure. */
async function fetchPassport(username: string): Promise<Passport | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('city_passport', { p_username: username });
  if (error) throw error;
  const row = (data ?? [])[0];
  if (!row) return null;
  return {
    events: row.events ?? 0,
    clubs: row.clubs ?? 0,
    categories: Array.isArray(row.categories) ? row.categories : [],
    badges: parseBadges(row.badges),
  };
}

/** A person's City Passport, reloaded when the screen comes back into focus. */
export function useCityPassport(username: string | null | undefined) {
  const { loading: authLoading, session } = useAuth();
  const viewer = session?.user.id ?? 'guest';
  const load = useCallback(() => fetchPassport(username ?? ''), [username]);
  const key = supabase && username && !authLoading ? `passport:${username.toLowerCase()}:${viewer}` : null;
  return useFocusData(key, load);
}
