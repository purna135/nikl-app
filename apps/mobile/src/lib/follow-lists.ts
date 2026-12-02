import type { NiklClient } from '@nikl/supabase';
import { supabase } from './supabase';

/**
 * Followers and following lists (public, like Instagram: DECISIONS.md P19). The database leaves out
 * people who blocked each other and clubs that aren't live.
 */

/** Rows per page; more load while scrolling. */
export const FOLLOW_PAGE = 30;

export type FollowListKind = 'followers' | 'following';

/** Whose list: a person by username, or a club by handle (clubs only have followers). */
export type FollowListTarget = { type: 'user' | 'club'; handle: string };

/** The person or club the list belongs to. */
export type FollowListOwner = { type: 'user' | 'club'; id: string; name: string; handle: string; isMe: boolean };

/** One person or club in a list, with whether you follow them. */
export type FollowRow =
  | { type: 'user'; id: string; name: string; handle: string; avatarUrl: string | null; iFollow: boolean; isMe: boolean }
  | { type: 'club'; id: string; name: string; handle: string; avatarUrl: string | null; category: string; iFollow: boolean; isMe: false };

/** `owner` is null when there's no such person or club (or you can't see them). */
export type FollowListPage = { owner: FollowListOwner | null; rows: FollowRow[] };

async function findOwner(client: NiklClient, target: FollowListTarget): Promise<FollowListOwner | null> {
  if (target.type === 'club') {
    const { data, error } = await client.from('clubs').select('id, name, handle').eq('handle', target.handle).maybeSingle();
    if (error) throw error;
    return data ? { type: 'club', id: data.id, name: data.name, handle: data.handle, isMe: false } : null;
  }
  const { data, error } = await client.rpc('user_profile', { p_username: target.handle });
  if (error) throw error;
  const person = (data ?? [])[0];
  // Someone you blocked: their lists stay hidden like the rest of their profile.
  if (!person || person.blocked_by_me) return null;
  return { type: 'user', id: person.user_id, name: person.name ?? person.username, handle: person.username, isMe: person.is_me };
}

/** One page of a list, newest follows first. Throws on failure. */
export async function fetchFollowPage(owner: FollowListOwner, kind: FollowListKind, offset: number): Promise<FollowRow[]> {
  if (!supabase) return [];
  if (kind === 'followers') {
    const { data, error } = await supabase.rpc('follower_list', {
      p_target_type: owner.type,
      p_target_id: owner.id,
      p_limit: FOLLOW_PAGE,
      p_offset: offset,
    });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      type: 'user',
      id: r.user_id,
      name: r.name ?? r.username,
      handle: r.username,
      avatarUrl: r.avatar_url ?? null,
      iFollow: r.i_follow,
      isMe: r.is_me,
    }));
  }
  const { data, error } = await supabase.rpc('following_list', { p_user_id: owner.id, p_limit: FOLLOW_PAGE, p_offset: offset });
  if (error) throw error;
  return (data ?? []).map(
    (r): FollowRow =>
      r.target_type === 'club'
        ? {
            type: 'club',
            id: r.target_id,
            name: r.name ?? r.handle,
            handle: r.handle,
            avatarUrl: r.avatar_url ?? null,
            category: r.category ?? 'other',
            iFollow: r.i_follow,
            isMe: false,
          }
        : {
            type: 'user',
            id: r.target_id,
            name: r.name ?? r.handle,
            handle: r.handle,
            avatarUrl: r.avatar_url ?? null,
            iFollow: r.i_follow,
            isMe: r.is_me,
          },
  );
}

/** Who the list belongs to, and its first page. Throws on failure (for useFocusData). */
export async function fetchFollowList(target: FollowListTarget, kind: FollowListKind): Promise<FollowListPage> {
  if (!supabase) return { owner: null, rows: [] };
  const owner = await findOwner(supabase, target);
  if (!owner || (owner.type === 'club' && kind === 'following')) return { owner, rows: [] };
  return { owner, rows: await fetchFollowPage(owner, kind, 0) };
}
