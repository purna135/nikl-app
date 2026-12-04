import { useCallback } from 'react';
import type { Database } from '@nikl/supabase';
import { useAuth } from './auth';
import type { ExploreEvent, Nullable } from './explore';
import { useFocusData } from './focus-data';
import { fetchStoryGroups, setStoryGroups, type StoryGroup } from './stories';
import { supabase } from './supabase';

type SuggestedRow = Database['public']['Functions']['suggested_clubs']['Returns'][number];

/**
 * Home (founder, 4 Dec 2026): stories at the top, then events and workshops coming up, from the
 * clubs you follow first. Posts and videos live on the Moments page.
 *
 * The events themselves are the shared Explore list (`useExploreEvents`); this loads what Home adds
 * around them: stories, who you follow, club suggestions and your own bubble.
 */

/** A club in "Clubs you might like". */
export type SuggestedClub = Nullable<SuggestedRow, 'kind' | 'area' | 'logo_url'>;

export type FollowedClub = { club_id: string; handle: string };

/** The signed-in person, for the "Your plans" bubble. */
export type Me = { id: string; name: string | null; username: string | null; avatar_url: string | null };

export type HomeData = {
  stories: StoryGroup[];
  suggestions: SuggestedClub[];
  me: Me | null;
  /** The live clubs you follow, with their handles (the events list names clubs by handle). */
  followedClubs: FollowedClub[];
};

async function fetchMe(userId: string | null): Promise<Me | null> {
  if (!supabase || !userId) return null;
  const { data } = await supabase.from('profiles').select('id, name, username, avatar_url').eq('id', userId).maybeSingle();
  return data ?? { id: userId, name: null, username: null, avatar_url: null };
}

async function fetchFollowedClubs(userId: string | null): Promise<FollowedClub[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase.rpc('my_followed_clubs');
  if (error) return [];
  return data ?? [];
}

/**
 * Everything here is extra around the events, so a part that fails quietly falls back to nothing
 * (the events still show).
 */
async function fetchHome(userId: string | null): Promise<HomeData> {
  if (!supabase) return { stories: [], suggestions: [], me: null, followedClubs: [] };
  const client = supabase;
  const [stories, suggestions, me, followedClubs] = await Promise.all([
    fetchStoryGroups(client).catch(() => [] as StoryGroup[]),
    client.rpc('suggested_clubs', { p_limit: 8 }).then(
      ({ data }) => (data ?? []) as SuggestedClub[],
      () => [],
    ),
    fetchMe(userId).catch(() => null),
    fetchFollowedClubs(userId).catch(() => []),
  ]);
  setStoryGroups(stories);
  return { stories, suggestions, me, followedClubs };
}

/** Home: live stories, who you follow and club suggestions for whoever is signed in. */
export function useHomeFeed() {
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  // Wait for the saved session, so the first load already has this person's follows.
  const load = useCallback(() => fetchHome(userId), [userId]);
  const result = useFocusData(supabase && !authLoading ? `home:${userId ?? 'guest'}` : null, load);
  return { ...result, loading: result.loading || (supabase !== null && authLoading), connected: supabase !== null, signedIn: userId !== null };
}

// ---------------------------------------------------------------------------------------------
// Quick filters and ordering for Home's events.
// ---------------------------------------------------------------------------------------------

export type HomeFilter = 'all' | 'today' | 'weekend' | 'free';

export const HOME_FILTERS: { id: HomeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'weekend', label: 'This weekend' },
  { id: 'free', label: 'Free' },
];

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Days since 1970 on the Bhubaneswar calendar, and the weekday (0 = Sunday). */
function istDay(ms: number): { day: number; weekday: number } {
  const local = ms + IST_OFFSET_MS;
  const day = Math.floor(local / DAY_MS);
  return { day, weekday: new Date(day * DAY_MS).getUTCDay() };
}

/** Does the event fall on the chosen filter, as seen at `now`? */
export function matchesFilter(e: ExploreEvent, filter: HomeFilter, now: number): boolean {
  if (filter === 'all') return true;
  if (filter === 'free') return e.is_free;
  const today = istDay(now);
  const day = istDay(new Date(e.starts_at).getTime()).day;
  if (filter === 'today') return day === today.day;
  // This weekend: the coming Saturday and Sunday (or what's left of it).
  const saturday = today.weekday === 0 ? today.day - 1 : today.day + (6 - today.weekday);
  return day >= Math.max(today.day, saturday) && day <= saturday + 1;
}

/**
 * Handles of the clubs you follow right now: what Home loaded, with follows and unfollows tapped on
 * this phone since (from Home's suggestions or anywhere else) taken into account.
 */
export function followedHandles(
  loaded: FollowedClub[],
  suggestions: SuggestedClub[],
  isFollowing: (clubId: string, loaded: boolean, fetchedAt: number | null) => boolean,
  fetchedAt: number | null,
): Set<string> {
  const handles = new Set<string>();
  loaded.forEach((c) => {
    if (isFollowing(c.club_id, true, fetchedAt)) handles.add(c.handle);
  });
  suggestions.forEach((c) => {
    if (isFollowing(c.club_id, false, fetchedAt)) handles.add(c.handle);
  });
  return handles;
}

/** Events from the clubs you follow, then everything else; each soonest first (as loaded). */
export function splitByFollowing(events: ExploreEvent[], followedClubs: ReadonlySet<string>): { following: ExploreEvent[]; rest: ExploreEvent[] } {
  const following: ExploreEvent[] = [];
  const rest: ExploreEvent[] = [];
  events.forEach((e) => (followedClubs.has(e.club_handle) ? following : rest).push(e));
  return { following, rest };
}
