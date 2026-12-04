import { useCallback, useSyncExternalStore } from 'react';
import { Platform, Share } from 'react-native';
import { router } from 'expo-router';
import type { NiklClient } from '@nikl/supabase';
import { track } from './analytics';
import { useAuth } from './auth';
import { useFocusData } from './focus-data';
import { openShare } from './share';
import { supabase } from './supabase';
import { showDialog } from './dialog';

/**
 * Follow (clubs and people), like (posts, Moments and events) and save. Taps show straight away (optimistic), then the database function is
 * called with the state the person wants; on failure the tap is undone and a short message shown.
 *
 * Every screen loads its own data (follows, likes, saves as they were at `fetchedAt`). This module
 * remembers the taps made on this phone, so every screen shows the same state: a tap counts until
 * a load that started after the database confirmed it has come back (which already includes it).
 */

type Kind = 'follow' | 'followUser' | 'like' | 'momentLike' | 'eventLike' | 'save';
type Entry = {
  /** The latest tap, still being sent. */
  pending?: { on: boolean; seq: number };
  /** The latest state the database confirmed, and when. */
  confirmed?: { on: boolean; seq: number; at: number };
};
type Taps = Record<Kind, ReadonlyMap<string, Entry>>;

const NO_TAPS: Taps = { follow: new Map(), followUser: new Map(), like: new Map(), momentLike: new Map(), eventLike: new Map(), save: new Map() };
let taps = NO_TAPS;
let seq = 0;
/** Goes up when another person logs in (or out), so late answers for the last person are ignored. */
let generation = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function update(kind: Kind, id: string, change: (entry: Entry) => Entry) {
  const next = new Map(taps[kind]);
  next.set(id, change(next.get(id) ?? {}));
  taps = { ...taps, [kind]: next };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getTaps = () => taps;

// Forget the last person's taps when someone else logs in, or on log out.
let lastUserId: string | null | undefined;
supabase?.auth.onAuthStateChange((_event, session) => {
  const userId = session?.user.id ?? null;
  if (lastUserId !== undefined && userId !== lastUserId) {
    generation += 1;
    taps = NO_TAPS;
    emit();
  }
  lastUserId = userId;
});

function resolve(entry: Entry | undefined, loaded: boolean, fetchedAt: number | null): boolean {
  if (entry?.pending) return entry.pending.on;
  if (entry?.confirmed && (fetchedAt === null || entry.confirmed.at > fetchedAt)) return entry.confirmed.on;
  return loaded;
}

function send(client: NiklClient, kind: Kind, id: string, on: boolean) {
  if (kind === 'follow') return client.rpc('set_follow_club', { p_club_id: id, p_on: on });
  if (kind === 'followUser') return client.rpc('set_follow_user', { p_user_id: id, p_on: on });
  if (kind === 'like') return client.rpc('set_like', { p_post_id: id, p_on: on });
  if (kind === 'momentLike') return client.rpc('set_moment_like', { p_moment_id: id, p_on: on });
  if (kind === 'eventLike') return client.rpc('set_event_like', { p_event_id: id, p_on: on });
  return client.rpc('set_save', { p_event_id: id, p_on: on });
}

const FAILED_TITLE: Record<Kind, { on: string; off: string }> = {
  follow: { on: 'Couldn’t follow this club', off: 'Couldn’t unfollow this club' },
  followUser: { on: 'Couldn’t follow this person', off: 'Couldn’t unfollow this person' },
  like: { on: 'Couldn’t like this post', off: 'Couldn’t remove your like' },
  momentLike: { on: 'Couldn’t like this Moment', off: 'Couldn’t remove your like' },
  eventLike: { on: 'Couldn’t like this event', off: 'Couldn’t remove your like' },
  save: { on: 'Couldn’t save this event', off: 'Couldn’t remove this from Saved' },
};
export const OFFLINE = 'Check your internet connection and try again.';

/**
 * The database functions raise short, plain messages ("Log in to …", "That post isn't available.",
 * and P0001 "You’re doing that a lot…" from the rate limits).
 */
export function friendlyMessage(error: { code?: string; message?: string }): string {
  const message = error.message ?? '';
  const ours = error.code === '22023' || error.code === '54000' || error.code === 'P0001' || (error.code === '42501' && message.startsWith('Log in'));
  return ours && message ? message : OFFLINE;
}

/** Anonymous analytics for a follow or save that went through (only ids of public clubs and events). */
function trackTap(kind: Kind, id: string) {
  if (kind === 'save') track('event_saved', { event_id: id });
  else if (kind === 'follow') track('club_followed', { club_id: id });
  else if (kind === 'followUser') track('person_followed');
}

async function run(client: NiklClient, kind: Kind, id: string, on: boolean) {
  const mySeq = ++seq;
  const myGeneration = generation;
  update(kind, id, (entry) => ({ ...entry, pending: { on, seq: mySeq } }));

  let problem: string | null = null;
  try {
    const { error } = await send(client, kind, id, on);
    if (error) problem = friendlyMessage(error);
  } catch {
    problem = OFFLINE;
  }
  if (myGeneration !== generation) return;

  const latest = taps[kind].get(id)?.pending?.seq === mySeq;
  if (problem === null && on) trackTap(kind, id);
  if (problem === null) {
    update(kind, id, (entry) => ({
      pending: latest ? undefined : entry.pending,
      confirmed: entry.confirmed && entry.confirmed.seq > mySeq ? entry.confirmed : { on, seq: mySeq, at: Date.now() },
    }));
  } else if (latest) {
    // Undo the tap: show the last confirmed state, or what the screen loaded.
    update(kind, id, (entry) => ({ ...entry, pending: undefined }));
    showDialog(on ? FAILED_TITLE[kind].on : FAILED_TITLE[kind].off, problem);
  }
}

/** A count (likes, followers) with this phone's own tap taken into account. */
export function adjustCount(loadedCount: number, loadedOn: boolean, nowOn: boolean): number {
  return Math.max(0, loadedCount + (nowOn ? 1 : 0) - (loadedOn ? 1 : 0));
}

/**
 * Current follow/like/save state for what a screen loaded, and the actions to change it.
 * Pass the value the screen loaded and its `fetchedAt` (ms). Without a session, actions open login.
 */
export function useSocial() {
  const current = useSyncExternalStore(subscribe, getTaps, getTaps);
  const { loading, session } = useAuth();
  const signedIn = Boolean(session);

  const act = useCallback(
    (kind: Kind, id: string, on: boolean) => {
      // While the saved session is still being read, we don't know yet whether to ask for a login.
      if (!supabase || loading) return;
      if (!signedIn) {
        router.push('/login');
        return;
      }
      void run(supabase, kind, id, on);
    },
    [loading, signedIn],
  );

  return {
    isFollowing: (clubId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.follow.get(clubId), loaded, fetchedAt),
    isFollowingUser: (userId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.followUser.get(userId), loaded, fetchedAt),
    isLiked: (postId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.like.get(postId), loaded, fetchedAt),
    isMomentLiked: (momentId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.momentLike.get(momentId), loaded, fetchedAt),
    isEventLiked: (eventId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.eventLike.get(eventId), loaded, fetchedAt),
    isSaved: (eventId: string, loaded: boolean, fetchedAt: number | null) => resolve(current.save.get(eventId), loaded, fetchedAt),
    setFollow: (clubId: string, on: boolean) => act('follow', clubId, on),
    setFollowUser: (userId: string, on: boolean) => act('followUser', userId, on),
    setLike: (postId: string, on: boolean) => act('like', postId, on),
    setMomentLike: (momentId: string, on: boolean) => act('momentLike', momentId, on),
    setEventLike: (eventId: string, on: boolean) => act('eventLike', eventId, on),
    setSave: (eventId: string, on: boolean) => act('save', eventId, on),
  };
}

/**
 * Blocking someone removes follows both ways in the database. Forget any follow tap for them, so
 * screens loaded before the block don't keep showing "Following".
 */
export function forgetFollowUser(userId: string) {
  update('followUser', userId, () => ({ confirmed: { on: false, seq: ++seq, at: Date.now() } }));
}

async function fetchSavedIds(client: NiklClient | null, userId: string | null): Promise<Set<string>> {
  if (!client || !userId) return new Set();
  const { data, error } = await client.from('saves').select('event_id').eq('user_id', userId);
  if (error) throw error;
  return new Set(data.map((s) => s.event_id));
}

/** Ids of the events the signed-in person saved, reloaded whenever the screen comes into focus. */
export function useSavedEventIds() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchSavedIds(supabase, userId), [userId]);
  return useFocusData(supabase && userId ? `saves:${userId}` : null, load);
}

/** "<user id>/<uuid>.jpg": the only shape of post photo path the database accepts (DECISIONS.md S13). */
const POST_PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;

/**
 * Public URL of a post photo. Photos are stored as paths in the public "post-media" bucket; anything
 * else (such as a full link to another site) is ignored, so a post can only show Nikl's own photos.
 */
export function postPhotoUrl(path: string | null | undefined): string | null {
  if (!path || !POST_PHOTO_PATH.test(path)) return null;
  return supabase?.storage.from('post-media').getPublicUrl(path).data.publicUrl ?? null;
}

/**
 * A person's profile photo. Only photos in Nikl's own storage are shown (a "post-media" path, or its
 * public link), never a link to another site, for the same reason as post photos (S13).
 */
export function personPhotoUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const fromPath = postPhotoUrl(value);
  if (fromPath) return fromPath;
  const base = supabase?.storage.from('post-media').getPublicUrl('').data.publicUrl;
  if (!base) return null;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return value.startsWith(prefix) && POST_PHOTO_PATH.test(value.slice(prefix.length)) ? value : null;
}

/**
 * Nikl's public website, e.g. https://nikl.app. Empty until the domain is bought and the site is live
 * (NEXT_STEPS 2.5): until then sharing sends text only, never a link to a domain Nikl doesn't own.
 */
const PUBLIC_SITE = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '');

export const eventLink = (slug: string): string | null => (/^https:\/\//.test(PUBLIC_SITE) ? `${PUBLIC_SITE}/e/${slug}` : null);

/**
 * What a shared event says besides its name; each line is left out when it's empty. The poster and
 * category draw the image card in the share sheet.
 */
export type ShareDetails = {
  when?: string | null;
  place?: string | null;
  price?: string | null;
  club?: string | null;
  posterUrl?: string | null;
  category?: string | null;
};

/** The event's name, when, where, price and club, one per line. */
function shareLines(title: string, details: ShareDetails): string {
  const priceAndClub = [details.price, details.club ? `by ${details.club}` : null].filter(Boolean).join(' · ');
  return [title, details.when, details.place, priceAndClub].filter((line): line is string => Boolean(line && line.trim())).join('\n');
}

/** The text sent when sharing an event: its details, then the link. */
export function shareText(title: string, details: ShareDetails, url: string | null): string {
  // Until Nikl's website is live there's no link to send (never a link to a domain Nikl doesn't own).
  return `${shareLines(title, details)}\n\n${url ?? 'On Nikl, the app for events in Bhubaneswar.'}`;
}

/** Opens Nikl's share sheet for an event (D18): an image card, WhatsApp, Copy and More. */
export function shareEvent(title: string, slug: string, eventId?: string | null, details: ShareDetails = {}) {
  openShare({
    title,
    slug,
    eventId: eventId ?? null,
    when: details.when ?? null,
    place: details.place ?? null,
    price: details.price ?? null,
    club: details.club ?? null,
    posterUrl: details.posterUrl ?? null,
    category: details.category ?? null,
  });
}

/** The phone's own share menu with the event's details (and its web link once the site is live): "More" in the share sheet. */
export function shareEventNatively(title: string, slug: string, eventId?: string | null, details: ShareDetails = {}) {
  const url = eventLink(slug);
  // iOS shows the link as a rich preview next to the details; Android sends one text message.
  const content = url && Platform.OS === 'ios' ? { url, message: shareLines(title, details) } : { title, message: shareText(title, details, url) };
  Share.share(content).then(
    (result) => {
      // Android always reports "shared"; iPhone also tells us when the sheet was closed.
      if (eventId && result.action === Share.sharedAction) track('link_shared', { event_id: eventId, via: 'more', with_link: url !== null });
    },
    () => {},
  );
}
