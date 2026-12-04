import { useCallback, useEffect, useState } from 'react';
import { categoryById } from '@nikl/utils';
import { useAuth } from './auth';
import { useFocusData } from './focus-data';
import { supabase } from './supabase';

/**
 * Finding people (DECISIONS.md P53): search by name or @username, and people you may know.
 * Logged-in people only; anyone who switched off "Let people find me" and blocked people never
 * show up (the database checks).
 */

export type FoundPerson = {
  user_id: string;
  name: string;
  username: string;
  avatar_url: string | null;
  area: string | null;
  i_follow: boolean;
  follows_me: boolean;
  /** Why they're shown: "Follows you", "Followed by Riya + 2", "Went to …", "Also into Music", "Patia". */
  reason: string | null;
};

/** The database says "Also into music" (a category id); show the category's name. */
function readableReason(reason: string | null): string | null {
  const m = reason ? /^Also into (\S+)$/.exec(reason) : null;
  if (!m) return reason;
  const c = categoryById(m[1]);
  return c ? `Also into ${c.name}` : 'Similar interests';
}

/** Searches start from two characters, once typing pauses for this long. */
const SEARCH_DELAY_MS = 300;

/** People matching `query` (after a short pause while typing). */
export function usePeopleSearch(query: string) {
  const { session } = useAuth();
  const signedIn = Boolean(session);
  const q = query.trim().replace(/^@/, '');
  const [state, setState] = useState<{ q: string; rows: FoundPerson[]; failed: boolean; fetchedAt: number } | null>(null);

  useEffect(() => {
    if (!supabase || !signedIn || q.length < 2) return;
    let active = true;
    const client = supabase;
    const timer = setTimeout(() => {
      const fetchedAt = Date.now();
      client.rpc('search_people', { p_query: q, p_limit: 30 }).then(
        ({ data, error }) => {
          if (!active) return;
          const rows = (data ?? []).map((p) => {
            const reason = p.follows_me ? 'Follows you' : p.mutuals > 0 ? `${p.mutuals} ${p.mutuals === 1 ? 'friend follows' : 'friends follow'}` : p.area;
            return { ...p, reason } as FoundPerson;
          });
          setState({ q, rows, failed: Boolean(error), fetchedAt });
        },
        () => {
          if (active) setState({ q, rows: [], failed: true, fetchedAt });
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, signedIn]);

  const current = state && state.q === q ? state : null;
  return {
    /** True while a search for the current text hasn't come back yet. */
    searching: q.length >= 2 && signedIn && current === null,
    rows: current?.rows ?? [],
    failed: current?.failed ?? false,
    fetchedAt: current?.fetchedAt ?? null,
    tooShort: q.length < 2,
  };
}

async function fetchSuggestions(): Promise<FoundPerson[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('suggested_people', { p_limit: 30 });
  if (error) throw error;
  return (data ?? []).map((p) => ({ ...p, i_follow: false, reason: readableReason(p.reason) }) as FoundPerson);
}

/** People you may know, reloaded when the screen comes into focus. */
export function usePeopleSuggestions() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchSuggestions(), []);
  return useFocusData(supabase && userId ? `people-suggested:${userId}` : null, load);
}
