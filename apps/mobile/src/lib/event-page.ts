import { useCallback } from 'react';
import { useAuth } from './auth';
import { fetchComments, type Comment } from './comments';
import { useFocusData } from './focus-data';
import { supabase } from './supabase';

/**
 * The extras on an event's page (D13): the host club's followers and whether you follow it, which
 * of your friends are going, and the latest comments. Each part fails quietly (the page still works).
 */

export type HostClub = { followers: number; following: boolean };

/** The host club's follower count and whether you follow it. */
export function useHostClub(clubId: string | null | undefined) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(async (): Promise<HostClub> => {
    if (!supabase || !clubId) return { followers: 0, following: false };
    const [count, mine] = await Promise.all([
      supabase.rpc('follower_count', { p_target_type: 'club', p_target_id: clubId }),
      userId
        ? supabase.from('follows').select('target_id').eq('follower_id', userId).eq('target_type', 'club').eq('target_id', clubId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (count.error) throw count.error;
    return { followers: count.data ?? 0, following: Boolean(mine.data) };
  }, [clubId, userId]);
  return useFocusData(supabase && clubId ? `host-club:${userId ?? 'guest'}:${clubId}` : null, load);
}

export type FriendGoing = { user_id: string; name: string; username: string; avatar_url: string | null };

/** Up to 3 friends going (newest bookings first) and how many in all. Logged-in people only. */
export function useFriendsGoing(eventId: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(async (): Promise<{ friends: FriendGoing[]; total: number }> => {
    if (!supabase) return { friends: [], total: 0 };
    const { data, error } = await supabase.rpc('friends_going', { p_event_id: eventId });
    if (error) throw error;
    const rows = (data ?? []) as (FriendGoing & { total: number })[];
    return { friends: rows, total: rows[0]?.total ?? 0 };
  }, [eventId]);
  return useFocusData(supabase && userId ? `friends-going:${userId}:${eventId}` : null, load);
}

/** The newest two comments (not replies) on an event, for a preview on its page. */
export function useCommentPreview(eventId: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(async (): Promise<Comment[]> => {
    const all = await fetchComments({ kind: 'event', id: eventId });
    return all.filter((c) => !c.hidden && !c.parent_id).slice(-2);
  }, [eventId]);
  return useFocusData(supabase ? `event-comments:${userId ?? 'guest'}:${eventId}` : null, load);
}
