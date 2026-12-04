import { useCallback, useState } from 'react';
import { useAuth } from './auth';
import type { CommentTarget } from './comments';
import { useFocusData } from './focus-data';
import { adjustCount, useSocial } from './social';
import { supabase } from './supabase';

/**
 * Events are posts too (DECISIONS.md P51): likes and comments on events, for Home's cards and the
 * event screen. Likes go through the shared tap store (`useSocial`), so a like on Home shows on the
 * event screen straight away; comment counts follow the comments sheet.
 */

export type Engagement = { likes: number; liked: boolean; comments: number };

const NONE: Engagement = { likes: 0, liked: false, comments: 0 };

/** The database looks at up to 300 events at a time, so longer lists are asked for in parts. */
const BATCH = 300;

async function fetchEngagement(ids: string[]): Promise<Record<string, Engagement>> {
  if (!supabase || ids.length === 0) return {};
  const client = supabase;
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += BATCH) parts.push(ids.slice(i, i + BATCH));
  const results = await Promise.all(parts.map((part) => client.rpc('event_engagement', { p_event_ids: part })));
  const byId: Record<string, Engagement> = {};
  results.forEach(({ data, error }) => {
    if (error) throw error;
    (data ?? []).forEach((row) => {
      byId[row.event_id] = { likes: row.likes, liked: row.liked, comments: row.comments };
    });
  });
  return byId;
}

/** A short, stable name for a list of ids (the data key changes when the list does). */
function idsKey(ids: string[]): string {
  let hash = 5381;
  const joined = ids.join(',');
  // djb2: enough to tell lists apart, short enough for a key
  for (let i = 0; i < joined.length; i++) hash = ((hash << 5) + hash + joined.charCodeAt(i)) | 0;
  return `${ids.length}:${(hash >>> 0).toString(36)}`;
}

/** What each event card needs to show and do for likes and comments. */
export type EventEngagementView = {
  liked: boolean;
  likes: number;
  comments: number;
  toggleLike: () => void;
};

/**
 * Likes and comments for a list of events, reloaded when the screen comes into focus. `view(id)`
 * gives a card its numbers with this phone's taps taken into account; `setCommentCount` takes the
 * new count from the comments sheet.
 */
export function useEventEngagement(eventIds: string[]) {
  const { session } = useAuth();
  const social = useSocial();
  const userId = session?.user.id ?? null;
  const ids = [...new Set(eventIds)];
  const idsText = ids.join(',');
  const key = ids.length > 0 && supabase ? `event-engagement:${userId ?? 'guest'}:${idsKey(ids)}` : null;
  // The joined text, not the array (rebuilt each render), says when the list really changed.
  const load = useCallback(() => fetchEngagement(idsText ? idsText.split(',') : []), [idsText]);
  const result = useFocusData(key, load);
  const [commentCounts, setCommentCounts] = useState<Record<string, { count: number; at: number }>>({});
  // When the list changes (a refresh brought new events), keep showing the last numbers for this
  // person while the new ones load, instead of flashing every count to 0.
  const [last, setLast] = useState<{ userId: string | null; data: Record<string, Engagement>; fetchedAt: number | null } | null>(null);
  if (result.data && result.data !== last?.data) setLast({ userId, data: result.data, fetchedAt: result.fetchedAt });
  const kept = last && last.userId === userId ? last : null;
  const data = result.data ?? kept?.data ?? null;
  const fetchedAt = result.data ? result.fetchedAt : (kept?.fetchedAt ?? null);

  const view = (eventId: string): EventEngagementView => {
    const loaded = data?.[eventId] ?? NONE;
    const liked = social.isEventLiked(eventId, loaded.liked, fetchedAt);
    const fresh = commentCounts[eventId];
    return {
      liked,
      likes: adjustCount(loaded.likes, loaded.liked, liked),
      comments: fresh && (fetchedAt === null || fresh.at > fetchedAt) ? fresh.count : loaded.comments,
      toggleLike: () => social.setEventLike(eventId, !liked),
    };
  };

  const setCommentCount = (target: CommentTarget, count: number) => {
    if (target.kind !== 'event') return;
    setCommentCounts((prev) => ({ ...prev, [target.id]: { count, at: Date.now() } }));
  };

  return { view, setCommentCount, refresh: result.refresh };
}
