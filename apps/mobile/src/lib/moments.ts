import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Share } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { Database } from '@nikl/supabase';
import { useAuth } from './auth';
import type { Nullable } from './explore';
import { showFlash } from './flash';
import { OFFLINE } from './social';
import { supabase } from './supabase';

/**
 * Moments (DECISIONS.md P49): everything people and clubs post, photo posts and short videos, newest
 * first, one full screen at a time. Videos live with a video service (Cloudflare Stream) behind the
 * `moments` Edge Function; until the founder switches it on, starting one answers "off" with a calm
 * message.
 */

type FeedRow = Database['public']['Functions']['moments_feed']['Returns'][number];

/**
 * One item on the Moments page. Photo items are posts (their likes and delete are the post's); video
 * items are Moments. Photo items can have no photos (a club post that is only a caption or an event).
 * The event fields are empty when nothing is linked; `starts_at` is empty once the event is over.
 */
export type MomentItem = Omit<
  Nullable<
    FeedRow,
    | 'author_name'
    | 'author_handle'
    | 'author_avatar_url'
    | 'caption'
    | 'media_paths'
    | 'playback_url'
    | 'thumbnail_url'
    | 'duration_seconds'
    | 'event_id'
    | 'event_slug'
    | 'event_title'
    | 'poster_url'
    | 'starts_at'
    | 'area'
    | 'min_price_paise'
    | 'is_free'
  >,
  'kind' | 'author_type'
> & { kind: 'photo' | 'video'; author_type: 'club' | 'user' };

const PAGE = 12;

type Page = { rows: MomentItem[]; /** The server sent a full page, so there may be more. */ full: boolean };

/** One page of the feed, older than `before` (an ISO time). Throws on failure. */
async function fetchPage(before: string | null): Promise<Page> {
  if (!supabase) return { rows: [], full: false };
  const { data, error } = await supabase.rpc('moments_feed', { p_limit: PAGE, ...(before ? { p_before: before } : {}) });
  if (error) throw error;
  const all = (data ?? []) as MomentItem[];
  return {
    // "No more pages" goes by what the server sent, before leaving out videos that can't play.
    full: all.length >= PAGE,
    rows: all.filter((row) => row.kind === 'photo' || (row.kind === 'video' && Boolean(row.playback_url))),
  };
}

/** One Moment (video or photo post) by its id, however old; null when it isn't available. Throws on failure. */
export async function fetchMomentItem(id: string): Promise<MomentItem | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('moments_feed', { p_limit: 1, p_item_id: id });
  if (error) throw error;
  const row = ((data ?? []) as MomentItem[])[0];
  return row && (row.kind === 'photo' || Boolean(row.playback_url)) ? row : null;
}

const rowKey = (r: MomentItem) => `${r.kind}:${r.item_id}`;

/**
 * Just after `iso` (to the millisecond above), so the next page also includes anything posted at
 * the very same moment as the last item shown; those already shown are left out by id.
 */
function justAfter(iso: string): string {
  return new Date(new Date(iso).getTime() + 1).toISOString();
}

// ---------------------------------------------------------------------------------------------
// Reloading: the page keeps its place while you scroll. It loads again on pull-to-refresh, for
// another person, and when something changed (you posted or deleted a Moment).
// ---------------------------------------------------------------------------------------------

let staleAt = 0;

/** The Moments page reloads the next time it comes into focus. */
export function markMomentsStale() {
  staleAt = Date.now();
}

type State = {
  key: string;
  rows: MomentItem[];
  fetchedAt: number;
  done: boolean;
  failed: boolean;
  /** Loading an older page failed: it isn't tried again by itself (pull down, or tap to retry). */
  moreFailed: boolean;
};

/** Moments, newest first, with paging back in time. */
export function useMoments() {
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const key = supabase && !authLoading ? `moments:${userId ?? 'guest'}` : null;
  const [state, setState] = useState<State | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef<State | null>(null);
  const keyRef = useRef<string | null>(key);
  const busyMore = useRef(false);
  useEffect(() => {
    latest.current = state;
    keyRef.current = key;
  }, [state, key]);

  const loadFirst = useCallback(async (forKey: string) => {
    const fetchedAt = Date.now();
    try {
      const page = await fetchPage(null);
      setState({ key: forKey, rows: page.rows, fetchedAt, done: !page.full, failed: false, moreFailed: false });
    } catch {
      setState((prev) =>
        prev && prev.key === forKey ? { ...prev, failed: true } : { key: forKey, rows: [], fetchedAt, done: true, failed: true, moreFailed: false },
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (key === null) return;
      const last = latest.current;
      if (last && last.key === key && !last.failed && staleAt < last.fetchedAt) return;
      void loadFirst(key);
    }, [key, loadFirst]),
  );

  const refresh = useCallback(async () => {
    if (key === null) return;
    setRefreshing(true);
    await loadFirst(key);
    setRefreshing(false);
  }, [key, loadFirst]);

  /**
   * Loads the next older page. Stable (reads everything from refs), so screens can call it from an
   * effect. After a failure it does nothing until `retry` is passed or the list reloads.
   */
  const loadMore = useCallback(async (retry = false) => {
    const current = latest.current;
    if (!current || current.key !== keyRef.current || current.done || busyMore.current) return;
    if (current.moreFailed && !retry) return;
    const last = current.rows[current.rows.length - 1];
    if (!last) return;
    busyMore.current = true;
    setLoadingMore(true);
    let added: MomentItem[] = [];
    let done = false;
    let failed = false;
    try {
      const seen = new Set(current.rows.map(rowKey));
      let page = await fetchPage(justAfter(last.created_at));
      added = page.rows.filter((r) => !seen.has(rowKey(r)));
      // A whole page sharing one time (very unlikely): step past it instead of asking again.
      if (added.length === 0 && page.full) {
        page = await fetchPage(last.created_at);
        added = page.rows.filter((r) => !seen.has(rowKey(r)));
      }
      done = !page.full || added.length === 0;
    } catch {
      failed = true;
    }
    setState((prev) => {
      if (!prev || prev.key !== current.key || prev.fetchedAt !== current.fetchedAt) return prev;
      if (failed) return { ...prev, moreFailed: true };
      return { ...prev, rows: [...prev.rows, ...added], done, moreFailed: false };
    });
    busyMore.current = false;
    setLoadingMore(false);
  }, []);

  const current = state && state.key === key ? state : null;
  return {
    connected: supabase !== null,
    loading: (supabase !== null && authLoading) || (key !== null && current === null),
    refreshing,
    loadingMore,
    rows: current?.rows ?? [],
    failed: current?.failed ?? false,
    /** Nothing older to load. */
    done: current?.done ?? true,
    /** The last try at loading older Moments failed. */
    moreFailed: current?.moreFailed ?? false,
    fetchedAt: current?.fetchedAt ?? null,
    refresh,
    loadMore,
  };
}

// ---------------------------------------------------------------------------------------------
// Moments deleted on this phone disappear straight away.
// ---------------------------------------------------------------------------------------------

let deleted: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getDeleted = () => deleted;

export function useDeletedMoments(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, getDeleted, getDeleted);
}

// ---------------------------------------------------------------------------------------------
// The `moments` Edge Function: start, upload, check, delete.
// ---------------------------------------------------------------------------------------------

const GENERIC = 'Something went wrong on our side. Please try again in a minute.';

type Reply = { momentId?: string; uploadUrl?: string; status?: string; deleted?: boolean; error?: string; message?: string } | null;

/** Calls the function; a problem comes back as a message written for people. */
async function call(body: Record<string, unknown>): Promise<{ data: Reply; problem: { code: string; message: string } | null }> {
  if (!supabase) return { data: null, problem: { code: 'offline', message: OFFLINE } };
  try {
    const { data, error } = await supabase.functions.invoke<Reply>('moments', { body });
    if (error) {
      // An error status: the body still explains it. (Checked by name, like account.ts.)
      const response: unknown = (error as { context?: unknown }).context;
      if (error.name === 'FunctionsHttpError' && response instanceof Response) {
        const reply = (await response.json().catch(() => null)) as Reply;
        return { data: null, problem: { code: reply?.error ?? 'server', message: reply?.message || GENERIC } };
      }
      return { data: null, problem: { code: 'offline', message: OFFLINE } };
    }
    if (data?.error) return { data, problem: { code: data.error, message: data.message || GENERIC } };
    return { data, problem: null };
  } catch {
    return { data: null, problem: { code: 'offline', message: OFFLINE } };
  }
}

export type StartResult = { ok: true; momentId: string; uploadUrl: string } | { ok: false; off: boolean; message: string };

/** Starts a Moment as yourself (clubId null) or as one of your clubs, and gets an upload address. */
export async function startMoment(input: { clubId: string | null; eventId: string | null; caption: string }): Promise<StartResult> {
  const { data, problem } = await call({ action: 'start', clubId: input.clubId, eventId: input.eventId, caption: input.caption.trim() || null });
  if (problem) return { ok: false, off: problem.code === 'off', message: problem.message };
  if (!data?.momentId || !data.uploadUrl) return { ok: false, off: false, message: GENERIC };
  return { ok: true, momentId: data.momentId, uploadUrl: data.uploadUrl };
}

export type VideoFile = { uri: string; name: string; type: string };

/**
 * Sends the video straight to the video service (multipart field "file"), reporting progress from
 * 0 to 1. `result` says how it ended: done, failed, stalled (no progress for 45 seconds) or
 * cancelled (`cancel()`, e.g. the person tapped Cancel or left the screen).
 */
export type UploadOutcome = 'done' | 'failed' | 'stalled' | 'cancelled';

/** If no bytes go out for this long, the upload is given up (a dead connection never ends by itself). */
const STALL_MS = 45_000;

export function uploadVideo(
  uploadUrl: string,
  file: VideoFile,
  onProgress: (share: number) => void,
): { result: Promise<UploadOutcome>; cancel: () => void } {
  const xhr = new XMLHttpRequest();
  let settled = false;
  let finish: (outcome: UploadOutcome) => void = () => {};
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  const result = new Promise<UploadOutcome>((resolve) => {
    finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (watchdog) clearTimeout(watchdog);
      resolve(outcome);
    };
  });
  const stalled = () => {
    xhr.abort();
    finish('stalled');
  };
  const arm = () => {
    if (watchdog) clearTimeout(watchdog);
    watchdog = setTimeout(stalled, STALL_MS);
  };

  const form = new FormData();
  // React Native sends a { uri, name, type } part as the file itself.
  form.append('file', file as unknown as Blob);
  xhr.open('POST', uploadUrl);
  xhr.upload.onprogress = (e) => {
    arm();
    if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
  };
  xhr.onload = () => finish(xhr.status >= 200 && xhr.status < 300 ? 'done' : 'failed');
  xhr.onerror = () => finish('failed');
  xhr.onabort = () => finish('cancelled');
  arm();
  xhr.send(form);

  return {
    result,
    cancel: () => {
      if (settled) return;
      xhr.abort();
      finish('cancelled');
    },
  };
}

/** Where an upload stands: 'uploading', 'processing', 'ready' or 'failed' (null when it couldn't ask). */
export async function checkMoment(momentId: string): Promise<string | null> {
  const { data, problem } = await call({ action: 'check', momentId });
  return problem ? null : (data?.status ?? null);
}

const PENDING_CHECK_MS = 60_000;
const lastPendingCheck = new Map<string, number>();

/**
 * For your own Moments still uploading or being prepared (e.g. on your profile): asks the video
 * service about each, at most once a minute per Moment, so a video that finished after the
 * 2-minute watcher still goes live. Resolves true when any of them is now ready or failed.
 */
export async function checkPendingMoments(momentIds: string[]): Promise<boolean> {
  const now = Date.now();
  const due = momentIds.filter((id) => now - (lastPendingCheck.get(id) ?? 0) >= PENDING_CHECK_MS);
  due.forEach((id) => lastPendingCheck.set(id, now));
  const statuses = await Promise.all(due.map((id) => checkMoment(id)));
  const changed = statuses.some((s) => s === 'ready' || s === 'failed');
  if (statuses.some((s) => s === 'ready')) markMomentsStale();
  return changed;
}

const CHECK_EVERY_MS = 4000;
const CHECK_FOR_MS = 2 * 60_000;
const watching = new Set<string>();

/**
 * After an upload, asks every few seconds (for up to 2 minutes) whether the video is ready, and
 * says so at the top of whatever screen is open. If it takes longer it still appears once ready.
 */
export function watchMoment(momentId: string) {
  if (watching.has(momentId)) return;
  watching.add(momentId);
  const until = Date.now() + CHECK_FOR_MS;
  const tick = async () => {
    const status = await checkMoment(momentId);
    if (status === 'ready') {
      watching.delete(momentId);
      markMomentsStale();
      showFlash('Your Moment is live. Find it in Moments.');
      return;
    }
    if (status === 'failed') {
      watching.delete(momentId);
      showFlash('Your video couldn’t be prepared. Try posting it again, or pick a different clip.');
      return;
    }
    if (Date.now() < until) setTimeout(tick, CHECK_EVERY_MS);
    else watching.delete(momentId);
  };
  setTimeout(tick, CHECK_EVERY_MS);
}

/** Deletes one of your (or your club's) Moments. Null when it worked, or a message to show. */
export async function deleteMoment(momentId: string): Promise<string | null> {
  const { data, problem } = await call({ action: 'delete', momentId });
  if (problem) return problem.message;
  if (data?.deleted !== true) return GENERIC;
  deleted = new Set([...deleted, momentId]);
  listeners.forEach((l) => l());
  markMomentsStale();
  return null;
}

/** Shares a Moment without an event: just a line of text (Nikl has no public Moment pages yet). */
export function shareMomentText(handle: string, caption: string | null) {
  const text = caption?.trim() ? `@${handle} on Nikl: “${caption.trim()}”` : `See @${handle}’s Moment on Nikl`;
  Share.share({ message: text }).catch(() => {});
}
