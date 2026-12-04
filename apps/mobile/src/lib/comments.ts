import { useCallback } from 'react';
import type { Database } from '@nikl/supabase';
import type { Nullable } from './explore';
import { useFocusData } from './focus-data';
import { friendlyMessage, OFFLINE } from './social';
import { supabase } from './supabase';

/**
 * Comments on posts, Moments and events (DECISIONS.md P48, P51). They go live straight away; three reports hide
 * one until a Nikl admin looks. The database writes its problems for people ("Log in to comment.",
 * "Keep comments under 1,000 characters.", "You’re doing that a lot…"), so those are shown as they are.
 */

type CommentRow = Database['public']['Functions']['comments_for']['Returns'][number];

/** One comment, oldest first. `hidden` is your own comment that reports have hidden for now. */
export type Comment = Nullable<CommentRow, 'avatar_url' | 'name' | 'username' | 'parent_id'>;

/** What the comments are on. */
export type CommentTarget = { kind: 'post' | 'moment' | 'event'; id: string };

/** The database allows 1,000 characters. */
export const COMMENT_MAX = 1000;

/**
 * The generated types call the post and Moment ids required strings, but exactly one id is sent
 * and the others are SQL null.
 */
const NONE = null as unknown as string;

function ids(target: CommentTarget) {
  if (target.kind === 'event') return { p_post_id: NONE, p_moment_id: NONE, p_event_id: target.id };
  return target.kind === 'post' ? { p_post_id: target.id, p_moment_id: NONE } : { p_post_id: NONE, p_moment_id: target.id };
}

/** The comments on a post, Moment or event (up to 200, oldest first). Throws when they can't load. */
export async function fetchComments(target: CommentTarget): Promise<Comment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('comments_for', ids(target));
  if (error) throw error;
  return (data ?? []) as Comment[];
}

/** Adds a comment, or a reply to one (`parentId`, P52). Returns null when it worked, or a message to show. */
export async function addComment(target: CommentTarget, body: string, parentId?: string | null): Promise<string | null> {
  if (!supabase) return OFFLINE;
  try {
    const { error } = await supabase.rpc('add_comment', { ...ids(target), p_body: body.trim(), ...(parentId ? { p_parent_id: parentId } : {}) });
    return error ? friendlyMessage(error) : null;
  } catch {
    return OFFLINE;
  }
}

/** Deletes a comment (your own, or any on your post, Moment or club's event). Null when it worked. */
export async function deleteComment(commentId: string): Promise<string | null> {
  if (!supabase) return OFFLINE;
  try {
    const { error } = await supabase.rpc('delete_comment', { p_comment_id: commentId });
    return error ? friendlyMessage(error) : null;
  } catch {
    return OFFLINE;
  }
}

/** How many comments each post has (posts without comments are left out). Throws on failure. */
export async function fetchCommentCounts(postIds: string[]): Promise<Record<string, number>> {
  if (!supabase || postIds.length === 0) return {};
  const { data, error } = await supabase.rpc('comment_counts', { p_post_ids: postIds });
  if (error) throw error;
  const counts: Record<string, number> = {};
  (data ?? []).forEach((row) => {
    counts[row.post_id] = row.comments;
  });
  return counts;
}

/** A post's comment count, reloaded when its screen comes into focus. */
export function usePostCommentCount(postId: string | undefined) {
  const load = useCallback(async () => (await fetchCommentCounts(postId ? [postId] : []))[postId ?? ''] ?? 0, [postId]);
  return useFocusData(supabase && postId ? `post-comments:${postId}` : null, load);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** "now", "5m", "2h", "3d", "2w", then "12 Mar": how long ago a comment was written. */
export function shortAgo(date: string, now: number): string {
  const ms = now - new Date(date).getTime();
  if (ms < MINUTE) return 'now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
  if (ms < WEEK) return `${Math.floor(ms / DAY)}d`;
  if (ms < 5 * WEEK) return `${Math.floor(ms / WEEK)}w`;
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(new Date(date));
}

/** "1 comment", "12 comments". */
export const commentsLabel = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'comment' : 'comments'}`;

/**
 * Comments in reading order: each comment followed by its replies (oldest first). A reply whose
 * comment isn't shown (hidden, or by someone blocked) is left out with it.
 */
export function threaded(comments: Comment[]): { comment: Comment; reply: boolean }[] {
  const shown = new Set(comments.map((c) => c.comment_id));
  const replies = new Map<string, Comment[]>();
  comments.forEach((c) => {
    if (c.parent_id && shown.has(c.parent_id)) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
  });
  const out: { comment: Comment; reply: boolean }[] = [];
  comments.forEach((c) => {
    if (c.parent_id) return;
    out.push({ comment: c, reply: false });
    (replies.get(c.comment_id) ?? []).forEach((r) => out.push({ comment: r, reply: true }));
  });
  return out;
}
