import { useCallback, useEffect, useRef, useState } from 'react';
import type { Database } from '@nikl/supabase';
import { useAuth } from './auth';
import type { Nullable } from './explore';
import { supabase } from './supabase';

type DirectoryRow = Database['public']['Functions']['club_directory']['Returns'][number];

/** One approved club in Explore's Clubs list. The type generator calls these columns non-null, but they can be empty. */
export type DirectoryClub = Nullable<DirectoryRow, 'kind' | 'area' | 'bio' | 'logo_url'>;

/** Clubs per page. */
export const CLUB_PAGE = 20;
const LOAD_ERROR = 'Couldn’t load clubs. Check your internet connection and try again.';

/** One page of approved clubs, most followed first. Throws on failure. */
export async function fetchClubDirectory(query: string, category: string | null, offset: number): Promise<DirectoryClub[]> {
  if (!supabase) return [];
  const q = query.trim();
  const { data, error } = await supabase.rpc('club_directory', {
    ...(q ? { p_query: q } : {}),
    ...(category ? { p_category: category } : {}),
    p_limit: CLUB_PAGE,
    p_offset: offset,
  });
  if (error) throw error;
  return (data ?? []) as DirectoryClub[];
}

type State = {
  /** What the rows are for; a change of search, category or person starts again from the first page. */
  key: string;
  rows: DirectoryClub[];
  /** When the first page was requested (ms), for lining up follow taps made since. */
  fetchedAt: number | null;
  error: string | null;
  /** Loading more failed (the rows already shown stay). */
  moreError: boolean;
  hasMore: boolean;
};

const EMPTY: State = { key: '', rows: [], fetchedAt: null, error: null, moreError: false, hasMore: false };

/** The first page for `key`, as a state update. A failed reload keeps the clubs already on screen. */
async function firstPage(query: string, category: string | null, key: string): Promise<(prev: State) => State> {
  const fetchedAt = Date.now();
  try {
    const rows = await fetchClubDirectory(query, category, 0);
    return () => ({ key, rows, fetchedAt, error: null, moreError: false, hasMore: rows.length === CLUB_PAGE });
  } catch {
    return (prev) => (prev.key === key && prev.rows.length > 0 ? { ...prev, error: LOAD_ERROR } : { ...EMPTY, key, fetchedAt, error: LOAD_ERROR });
  }
}

/**
 * Explore's club directory: search and a category filter, loaded a page at a time.
 * The search should already be settled (debounced) by the screen. "Following" depends on who is
 * logged in, so the list reloads when that changes.
 */
export function useClubDirectory(query: string, category: string | null) {
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? '';
  const key = `${userId}|${category ?? ''}|${query.trim().toLowerCase()}`;
  const connected = supabase !== null;

  const [state, setState] = useState<State>(EMPTY);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Only the newest request may update the list (typing fast sends several).
  const latest = useRef(0);

  /** Loads the first page; only the newest request's answer is used. */
  const loadFirst = useCallback(() => {
    const mine = ++latest.current;
    return firstPage(query, category, key).then((next) => {
      if (mine === latest.current) setState(next);
    });
  }, [key, query, category]);

  useEffect(() => {
    if (!connected || authLoading) return;
    void loadFirst();
  }, [connected, authLoading, loadFirst]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void loadFirst().then(() => setRefreshing(false));
  }, [loadFirst]);

  const loadMore = useCallback(async () => {
    if (loadingMore || state.key !== key || !state.hasMore) return;
    const mine = latest.current;
    setLoadingMore(true);
    try {
      const more = await fetchClubDirectory(query, category, state.rows.length);
      if (mine !== latest.current) return;
      setState((prev) => {
        // Follower counts can change between pages and move a club: never show it twice.
        const seen = new Set(prev.rows.map((c) => c.club_id));
        return { ...prev, rows: [...prev.rows, ...more.filter((c) => !seen.has(c.club_id))], moreError: false, hasMore: more.length === CLUB_PAGE };
      });
    } catch {
      if (mine === latest.current) setState((prev) => ({ ...prev, moreError: true }));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, state.key, state.hasMore, state.rows.length, key, query, category]);

  const current = state.key === key;

  return {
    /** False when this build has no Supabase keys. */
    connected,
    /** Nothing has loaded yet. */
    loading: connected && state.key === '',
    /** A new search or category is loading; the last list stays on screen meanwhile. */
    searching: connected && state.key !== '' && !current,
    refreshing,
    loadingMore,
    rows: state.rows,
    fetchedAt: state.fetchedAt,
    error: current ? state.error : null,
    moreError: current && state.moreError,
    hasMore: current && state.hasMore,
    refresh,
    loadMore,
  };
}
