import { randomUUID } from 'expo-crypto';
import type { Database } from '@nikl/supabase';
import { resetExploreCache } from './explore';
import { invalidate } from './focus-data';
import { compressPhoto, type PickedPhoto } from './media';
import { supabase } from './supabase';
import { WEB_URL } from './web';

/**
 * Running a club from the app (DECISIONS.md P47): the same database functions the website's
 * organizer dashboard uses. Every organizer of a club can do all of this (P45); the database checks.
 *
 * Every function throws an `OrganizerError` with a message ready to show.
 */

type Fns = Database['public']['Functions'];

export class OrganizerError extends Error {}

const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';
const GENERIC = 'Something went wrong. Please try again in a minute.';
const NOT_CONNECTED = 'This copy of the app isn’t linked to Nikl’s server yet.';

/** Database messages written for people (same rule as the website's dbErrorMessage). */
export function organizerMessage(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return GENERIC;
  const message = error.message ?? '';
  // No reply from the server at all (supabase-js reports a failed fetch without a code).
  if (!error.code && /network|fetch|failed to|timed? ?out|abort/i.test(message)) return OFFLINE;
  if (error.code === '23505' && /duplicate key/i.test(message)) return 'That’s already taken. Try another one.';
  if (error.code === '42501' && /permission denied/i.test(message)) return 'Only the club’s organizers can do that.';
  if (['P0001', 'P0002', '22023', '23505', '42501'].includes(error.code ?? '') && message) return message;
  if (error.code === '23514') return 'Some details aren’t valid. Check them and try again.';
  return GENERIC;
}

function client() {
  if (!supabase) throw new OrganizerError(NOT_CONNECTED);
  return supabase;
}

function fail(error: { code?: string; message?: string } | null | undefined): never {
  throw new OrganizerError(organizerMessage(error));
}

/** After a change, the app's own screens reload, and the website's cached pages are told to refresh. */
function changed(...keys: string[]) {
  invalidate('my-clubs:', 'club-home:', 'org-event:', 'org-date:', 'home:', ...keys);
  resetExploreCache();
  void refreshWebsite();
}

/**
 * Asks the website to refresh its cached event and club pages (it caches them for speed). Signed
 * with the person's login; harmless if it fails (the pages refresh by themselves within the hour).
 */
export async function refreshWebsite(): Promise<void> {
  try {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!WEB_URL || !token) return;
    await fetch(`${WEB_URL}/api/refresh`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  } catch {
    // The website refreshes on its own schedule.
  }
}

// -----------------------------------------------------------------------------
// Your clubs
// -----------------------------------------------------------------------------

export type MyClub = {
  id: string;
  name: string;
  handle: string;
  category: string;
  logo_url: string | null;
  review_status: Database['public']['Enums']['club_review_status'];
  review_note: string | null;
  /** True for the person who created the club (they can't be removed). */
  created_it: boolean;
};

/** The clubs you're an organizer of, oldest first. */
export async function fetchMyClubs(): Promise<MyClub[]> {
  const db = client();
  // The saved session (no network call): offline must fail the load, not look like "no clubs".
  const { data: saved, error: sessionError } = await db.auth.getSession();
  if (sessionError) fail(sessionError);
  const userId = saved.session?.user.id;
  if (!userId) return [];
  const { data, error } = await db
    .from('club_members')
    .select('role, created_at, clubs(id, name, handle, category, logo_url, review_status, review_note)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at');
  if (error) fail(error);
  return (data ?? []).flatMap((m) =>
    m.clubs ? [{ ...m.clubs, created_it: m.role === 'owner' }] : [],
  );
}

export type NewClub = { name: string; handle: string; category: string; kind?: string; area?: string; bio?: string };

/** Creates a club page (waits for a Nikl admin's approval) and returns its id. */
export async function createClub(input: NewClub): Promise<string> {
  const { data, error } = await client().rpc('create_club', {
    p_name: input.name.trim(),
    p_handle: input.handle.trim().toLowerCase().replace(/^@/, ''),
    p_category: input.category,
    p_kind: input.kind?.trim() || undefined,
    p_area: input.area?.trim() || undefined,
    p_bio: input.bio?.trim() || undefined,
  });
  if (error || !data) fail(error);
  changed();
  return data;
}

// -----------------------------------------------------------------------------
// The club's own page (D21): name, kind, bio, category, area and logo. The handle stays.
// -----------------------------------------------------------------------------

export type ClubDetails = { id: string; name: string; handle: string; category: string; kind: string | null; area: string | null; bio: string | null; logo_url: string | null };

export async function fetchClubDetails(clubId: string): Promise<ClubDetails | null> {
  const { data, error } = await client().from('clubs').select('id, name, handle, category, kind, area, bio, logo_url').eq('id', clubId).maybeSingle();
  if (error) fail(error);
  return data;
}

/** Saves the club's details (organizers only; the database checks). The logo is a photo path in Nikl's storage. */
export async function updateClub(clubId: string, patch: { name: string; category: string; kind: string | null; area: string | null; bio: string | null; logo_url: string | null }): Promise<void> {
  const { data, error } = await client().from('clubs').update(patch).eq('id', clubId).select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can change this.');
  changed('club:');
}

// -----------------------------------------------------------------------------
// The club's posts and stories (D21): see them with their status, delete them.
// -----------------------------------------------------------------------------

export type ClubContentPost = {
  id: string;
  caption: string | null;
  created_at: string;
  moderation_status: string;
  moderation_note: string | null;
  events: { title: string; poster_url: string | null; category: string } | null;
  post_media: { url: string; position: number }[];
  likes: number;
};
export type ClubContentStory = { id: string; created_at: string; expires_at: string; moderation_status: string; media_url: string | null; events: { title: string; poster_url: string | null; category: string } | null };

export async function fetchClubContent(clubId: string): Promise<{ posts: ClubContentPost[]; stories: ClubContentStory[] }> {
  const db = client();
  const [posts, stories] = await Promise.all([
    db
      .from('posts')
      .select('id, caption, created_at, moderation_status, moderation_note, events(title, poster_url, category), post_media(url, position)')
      .eq('author_type', 'club')
      .eq('author_id', clubId)
      .order('created_at', { ascending: false })
      .limit(60),
    db
      .from('stories')
      .select('id, created_at, expires_at, moderation_status, media_url, events(title, poster_url, category)')
      .eq('author_type', 'club')
      .eq('author_id', clubId)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  ]);
  if (posts.error) fail(posts.error);
  if (stories.error) fail(stories.error);
  const likes = await Promise.all((posts.data ?? []).map((p) => db.rpc('like_count', { p_post_id: p.id }).then(({ data }) => data ?? 0)));
  return {
    posts: (posts.data ?? []).map((p, i) => ({ ...p, likes: likes[i] ?? 0 }) as ClubContentPost),
    stories: (stories.data ?? []) as ClubContentStory[],
  };
}

/** Removes photo files from Nikl's storage; storage only lets each person remove their own uploads. */
async function removeFiles(paths: (string | null | undefined)[]) {
  const own = paths.filter((p): p is string => typeof p === 'string' && /^[0-9a-f-]{36}\//i.test(p));
  if (own.length > 0) await client().storage.from('post-media').remove(own).catch(() => undefined);
}

export async function deleteClubPost(post: ClubContentPost): Promise<void> {
  const { data, error } = await client().from('posts').delete().eq('id', post.id).eq('author_type', 'club').select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can delete its posts.');
  await removeFiles(post.post_media.map((m) => m.url));
  changed('club:', 'moments');
}

export async function deleteClubStory(story: ClubContentStory): Promise<void> {
  const { data, error } = await client().from('stories').delete().eq('id', story.id).eq('author_type', 'club').select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can delete its stories.');
  await removeFiles([story.media_url]);
  changed('stories');
}

// -----------------------------------------------------------------------------
// Check-in from the guest list (D21): any ticket, any time; undo any check-in.
// -----------------------------------------------------------------------------

export async function checkInTicket(occurrenceId: string, code: string): Promise<string | null> {
  const { data, error } = await client().rpc('check_in', { p_occurrence_id: occurrenceId, p_code: code });
  if (error) return organizerMessage(error);
  const result = (data?.[0] as { result?: string } | undefined)?.result;
  if (result === 'ok') return null;
  if (result === 'already') return 'This ticket is already checked in.';
  if (result === 'wrong_date') return 'This ticket is for another date.';
  if (result === 'void') return 'This ticket isn’t valid any more.';
  return 'Couldn’t check in this ticket.';
}

export async function undoCheckIn(ticketId: string): Promise<string | null> {
  const { error } = await client().rpc('undo_check_in', { p_ticket_id: ticketId });
  return error ? organizerMessage(error) : null;
}

// -----------------------------------------------------------------------------
// Events
// -----------------------------------------------------------------------------

const EVENT_SELECT =
  'id, title, slug, status, category, description, poster_url, women_only, age_limit, tags, published_at, created_at, ' +
  'venues(name, area, address), event_occurrences(id, starts_at, ends_at, status, capacity, seats_taken, ticket_tiers(id, name, price_paise, quantity, sold))';

/** A club's events with their dates and ticket types, newest first (drafts included). */
export async function fetchClubEvents(clubId: string) {
  const { data, error } = await client()
    .from('events')
    .select(EVENT_SELECT)
    .eq('club_id', clubId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) fail(error);
  return (data ?? []) as unknown as ClubEvent[];
}

export type ClubEventDate = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  status: Database['public']['Enums']['occurrence_status'];
  capacity: number | null;
  seats_taken: number;
  ticket_tiers: { id: string; name: string; price_paise: number; quantity: number | null; sold: number }[];
};
export type ClubEvent = {
  id: string;
  title: string;
  slug: string;
  status: Database['public']['Enums']['event_status'];
  category: string;
  description: string | null;
  poster_url: string | null;
  women_only: boolean;
  age_limit: number | null;
  tags: string[];
  published_at: string | null;
  created_at: string;
  venues: { name: string; area: string | null; address: string | null } | null;
  event_occurrences: ClubEventDate[];
};

/** One event (for its manage screen), with its club id. */
export async function fetchEvent(eventId: string): Promise<(ClubEvent & { club_id: string }) | null> {
  const { data, error } = await client().from('events').select(`${EVENT_SELECT}, club_id`).eq('id', eventId).maybeSingle();
  if (error) fail(error);
  return data as unknown as (ClubEvent & { club_id: string }) | null;
}

/**
 * Adds dates to an event (D22): one, or a weekly series of up to 12, each with the ticket types of
 * the event's latest date. Returns how many were added.
 */
export async function addEventDates(eventId: string, input: { startsAt: string; endsAt?: string; capacity: number | null; weeks: number }): Promise<number> {
  const { data, error } = await client().rpc('add_event_dates', {
    p_event_id: eventId,
    p_starts_at: input.startsAt,
    ...(input.endsAt ? { p_ends_at: input.endsAt } : {}),
    ...(input.capacity !== null ? { p_capacity: input.capacity } : {}),
    p_repeat_weeks: input.weeks,
  });
  if (error) fail(error);
  changed();
  return data ?? 0;
}

export type TicketType = { name: string; pricePaise: number; quantity: number | null };

export type NewEvent = {
  clubId: string;
  title: string;
  category: string;
  /** ISO times */
  startsAt: string;
  endsAt?: string | null;
  description?: string;
  posterUrl?: string | null;
  venueName: string;
  venueArea?: string;
  venueAddress?: string;
  /** The map pin, saved with the event (null = none; people see the area). */
  pin?: { lat: number; lng: number } | null;
  /** Total spots; null or undefined = no limit. */
  capacity?: number | null;
  /** 1 = one date; up to 12 weekly dates. */
  repeatWeeks?: number;
  /** Empty = a free RSVP. */
  tiers: TicketType[];
  womenOnly?: boolean;
  /** Minimum age, e.g. 18; null = all ages. */
  ageLimit?: number | null;
  tags?: string[];
  publish: boolean;
};

/**
 * Creates an event with its dates and ticket types in one go. Returns its id, and `problem` when
 * the event was saved but a follow-up step didn't finish (the manage screen shows it). A
 * women-only or age-limited event is created as a draft, given those limits, and only then
 * published, so it's never open to everyone, even for a moment.
 */
export async function createEvent(input: NewEvent): Promise<{ id: string; problem: string | null }> {
  const db = client();
  const limits = { women_only: !!input.womenOnly, age_limit: input.ageLimit ?? null };
  const hasLimits = limits.women_only || limits.age_limit !== null;
  const publishNow = input.publish && !hasLimits;
  const { data, error } = await db.rpc('create_event', {
    p_club_id: input.clubId,
    p_title: input.title.trim(),
    p_category: input.category,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt ?? undefined,
    p_description: input.description?.trim() || undefined,
    p_poster_url: input.posterUrl ?? undefined,
    p_venue_name: input.venueName.trim(),
    p_venue_area: input.venueArea?.trim() || undefined,
    p_venue_address: input.venueAddress?.trim() || undefined,
    p_venue_lat: input.pin?.lat,
    p_venue_lng: input.pin?.lng,
    p_capacity: input.capacity ?? undefined,
    p_repeat_weeks: input.repeatWeeks ?? 1,
    p_tiers: input.tiers.map((t) => ({ name: t.name.trim(), price_paise: t.pricePaise, quantity: t.quantity })),
    p_tags: input.tags?.length ? input.tags : undefined,
    p_publish: publishNow,
  } satisfies Fns['create_event']['Args']);
  if (error || !data) fail(error);
  let problem: string | null = null;
  if (hasLimits) {
    const { error: limitsError } = await db.from('events').update(limits).eq('id', data);
    if (limitsError) {
      problem = 'Your event is saved as a draft, but its age limit or women-only setting didn’t save. Edit it to set them, then publish.';
    } else if (input.publish) {
      const { error: publishError } = await db.from('events').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', data);
      if (publishError) problem = 'Your event is saved as a draft, but publishing didn’t finish. Tap Publish to try again.';
    }
  }
  changed();
  return { id: data, problem };
}

export type EventEdit = {
  title: string;
  category: string;
  description: string | null;
  posterUrl: string | null;
  womenOnly: boolean;
  ageLimit: number | null;
  tags: string[];
};

/** Saves an event's main details (each date's time and tickets are changed with updateEventDate). */
export async function updateEvent(eventId: string, edit: EventEdit): Promise<void> {
  const { data, error } = await client()
    .from('events')
    .update({
      title: edit.title.trim(),
      category: edit.category,
      description: edit.description?.trim() || null,
      poster_url: edit.posterUrl,
      women_only: edit.womenOnly,
      age_limit: edit.ageLimit,
      tags: edit.tags,
    })
    .eq('id', eventId)
    .select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can change this event.');
  changed();
}

/**
 * Publish a draft, or cancel a published event (which cancels its dates still to come and refunds
 * everyone, like the website). Mirrors the website's setEventStatusAction.
 */
export async function setEventStatus(eventId: string, status: 'published' | 'cancelled' | 'draft'): Promise<void> {
  const db = client();
  const { data: current, error: readError } = await db.from('events').select('status').eq('id', eventId).maybeSingle();
  if (readError) fail(readError);
  if (!current) throw new OrganizerError('Only the club’s organizers can change this event.');
  const patch = status === 'published' ? { status, published_at: new Date().toISOString() } : { status };
  const { data, error } = await db.from('events').update(patch).eq('id', eventId).select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can change this event.');
  if (status === 'cancelled') {
    // The database cancels the dates still to come and queues refunds (P30); send them now.
    sendRefunds();
  } else if (current.status === 'cancelled') {
    // Bringing a cancelled event back restores its future dates (earlier bookings stay refunded).
    await db.from('event_occurrences').update({ status: 'scheduled' }).eq('event_id', eventId).eq('status', 'cancelled').gt('starts_at', new Date().toISOString());
  }
  changed();
}

/** Refunds are sent by the payments server function; ask it to send waiting ones now (like the website). */
function sendRefunds() {
  void client().functions.invoke('payments', { body: { action: 'process_refunds' } }).catch(() => undefined);
}

/** Cancel one date (refunds its bookings) or bring a cancelled date back. */
export async function setDateStatus(occurrenceId: string, status: 'scheduled' | 'cancelled'): Promise<void> {
  const { data, error } = await client().from('event_occurrences').update({ status }).eq('id', occurrenceId).select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can change this date.');
  if (status === 'cancelled') sendRefunds();
  changed();
}

export type DateForEdit = ClubEventDate & { event_id: string; events: { title: string } | null };

/** One date with its tickets, for the edit-date screen. Null when it isn't there or isn't yours. */
export async function fetchDateForEdit(occurrenceId: string): Promise<DateForEdit | null> {
  const { data, error } = await client()
    .from('event_occurrences')
    .select('id, starts_at, ends_at, status, capacity, seats_taken, event_id, events(title), ticket_tiers(id, name, price_paise, quantity, sold, position)')
    .eq('id', occurrenceId)
    .order('position', { referencedTable: 'ticket_tiers' })
    .maybeSingle();
  if (error) fail(error);
  return data as unknown as DateForEdit | null;
}

/** A date's ticket type as the edit-date screen sends it: id for an existing one, none for a new one. */
export type DateTier = { id?: string; name: string; pricePaise: number; quantity: number | null };

/**
 * Changes a date (D23): its time, spots and ticket types. Moving the time tells everyone booked and
 * re-sends their reminders. Spots and amounts can't go below what's booked; a ticket type with sales
 * can't be removed.
 */
export async function updateEventDate(
  occurrenceId: string,
  /** tiers: null leaves the ticket types as they are (a free RSVP has none). */
  input: { startsAt: string; endsAt: string | null; capacity: number | null; tiers: DateTier[] | null },
): Promise<void> {
  const { error } = await client().rpc('update_event_date', {
    p_occurrence_id: occurrenceId,
    p_starts_at: input.startsAt,
    ...(input.endsAt ? { p_ends_at: input.endsAt } : {}),
    ...(input.capacity !== null ? { p_capacity: input.capacity } : {}),
    ...(input.tiers
      ? { p_tiers: input.tiers.map((t) => ({ ...(t.id ? { id: t.id } : {}), name: t.name.trim(), price_paise: t.pricePaise, quantity: t.quantity })) }
      : {}),
  });
  if (error) fail(error);
  changed();
}

/** Messages everyone booked on a date (in Activity, and a push). Returns how many it reached. */
export async function sendDateMessage(occurrenceId: string, body: string): Promise<number> {
  const { data, error } = await client().rpc('send_date_message', { p_occurrence_id: occurrenceId, p_body: body });
  if (error) fail(error);
  return data ?? 0;
}

export type DateMessage = Fns['date_messages']['Returns'][number];

/** The messages sent for a date, newest first. */
export async function fetchDateMessages(occurrenceId: string): Promise<DateMessage[]> {
  const { data, error } = await client().rpc('date_messages', { p_occurrence_id: occurrenceId });
  if (error) fail(error);
  return data ?? [];
}

export type WaitlistRow = Fns['waitlist_for_date']['Returns'][number];

/** Who is waiting for a spot on a date, in order. */
export async function fetchWaitlist(occurrenceId: string): Promise<WaitlistRow[]> {
  const { data, error } = await client().rpc('waitlist_for_date', { p_occurrence_id: occurrenceId });
  if (error) fail(error);
  return data ?? [];
}

/** Copies an event as a draft with one date a week after its latest, same tickets. Returns the copy's id. */
export async function duplicateEvent(eventId: string): Promise<string> {
  const { data, error } = await client().rpc('duplicate_event', { p_event_id: eventId });
  if (error || !data) fail(error);
  changed();
  return data;
}

export type ClubInsights = {
  followers: number;
  followers_7d: number;
  followers_30d: number;
  weekly_followers: { week: string; new: number }[];
  events: number;
  upcoming_dates: number;
  bookings: number;
  tickets: number;
  checked_in: number;
  sales_paise: number;
  views_30d: number;
  top_events: { title: string; bookings: number }[];
};

/** A club's numbers: followers over time, bookings, check-ins, sales and views. */
export async function fetchClubInsights(clubId: string): Promise<ClubInsights> {
  const { data, error } = await client().rpc('club_insights', { p_club_id: clubId });
  if (error || !data) fail(error);
  return data as unknown as ClubInsights;
}

/** Deletes a draft that was never published. */
export async function deleteDraft(eventId: string): Promise<void> {
  const { data, error } = await client().from('events').delete().eq('id', eventId).eq('status', 'draft').select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only drafts can be deleted.');
  changed();
}

/** Views, saves, bookings and check-ins for one event (T37). */
export async function fetchEventStats(eventId: string) {
  const { data, error } = await client().rpc('event_stats', { p_event_id: eventId });
  if (error) fail(error);
  return (data ?? [])[0] ?? null;
}

/** Adds, moves or removes an event's map pin (null removes it). */
export async function setEventPin(eventId: string, pin: { lat: number; lng: number } | null): Promise<void> {
  const { error } = await client().rpc('set_event_pin', { p_event_id: eventId, p_lat: pin?.lat, p_lng: pin?.lng });
  if (error) fail(error);
  changed();
}

// -----------------------------------------------------------------------------
// Promo codes (P26)
// -----------------------------------------------------------------------------

export type Promo = Database['public']['Tables']['promo_codes']['Row'];

/** The club's promo codes for one event (and the club-wide ones). */
export async function fetchPromos(clubId: string, eventId: string): Promise<Promo[]> {
  const { data, error } = await client()
    .from('promo_codes')
    .select('*')
    .eq('club_id', clubId)
    .or(`event_id.eq.${eventId},event_id.is.null`)
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return data ?? [];
}

export type NewPromo = {
  clubId: string;
  /** null = every event of the club */
  eventId: string | null;
  code: string;
  kind: 'percent' | 'amount';
  /** % (1–100) or rupees */
  value: number;
  maxUses?: number | null;
  /** YYYY-MM-DD, last day it works (India time) */
  validUntil?: string | null;
};

export async function createPromo(input: NewPromo): Promise<void> {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new OrganizerError('Use 3–20 letters or numbers for the code, no spaces.');
  if (input.kind === 'percent' && (!Number.isInteger(input.value) || input.value < 1 || input.value > 100)) {
    throw new OrganizerError('Enter a whole number from 1 to 100 for the % off.');
  }
  if (input.kind === 'amount' && !(input.value > 0)) throw new OrganizerError('Enter how many rupees off.');
  const { error } = await client().from('promo_codes').insert({
    club_id: input.clubId,
    event_id: input.eventId,
    code,
    percent_off: input.kind === 'percent' ? input.value : null,
    amount_off_paise: input.kind === 'amount' ? Math.round(input.value * 100) : null,
    max_uses: input.maxUses ?? null,
    valid_until: input.validUntil ? `${input.validUntil}T23:59:59+05:30` : null,
  });
  if (error?.code === '23505') throw new OrganizerError('Your club already has that code.');
  if (error) fail(error);
}

export async function setPromoActive(promoId: string, active: boolean): Promise<void> {
  const { data, error } = await client().from('promo_codes').update({ active }).eq('id', promoId).select('id');
  if (error) fail(error);
  if (!data?.length) throw new OrganizerError('Only the club’s organizers can change this code.');
}

// -----------------------------------------------------------------------------
// Posters: uploads in the person's own folder of the public "posters" bucket (S11)
// -----------------------------------------------------------------------------

/**
 * Shrinks and uploads a poster, returning its public address. The address is built from the
 * canonical server address in .env (not this phone's Wi-Fi address), so it works everywhere.
 */
export async function uploadPoster(userId: string, photo: PickedPhoto): Promise<string> {
  const db = client();
  const body = await compressPhoto(photo, { maxWidth: 1200 });
  const path = `${userId.toLowerCase()}/${randomUUID().toLowerCase()}.jpg`;
  const { error } = await db.storage.from('posters').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new OrganizerError('The poster didn’t upload. Check your connection and try again.');
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
  return `${base}/storage/v1/object/public/posters/${path}`;
}

// -----------------------------------------------------------------------------
// Guests, refunds and money
// -----------------------------------------------------------------------------

export type GuestRow = Fns['guest_list']['Returns'][number];

/** Every ticket of one date (organizers see what people paid). */
export async function fetchGuests(occurrenceId: string): Promise<GuestRow[]> {
  const { data, error } = await client().rpc('guest_list', { p_occurrence_id: occurrenceId });
  if (error) fail(error);
  return data ?? [];
}

/** Refunds a paid booking in full (or cancels a free RSVP). Returns the new status. */
export async function refundBooking(bookingId: string, reason?: string): Promise<string> {
  const { data, error } = await client().rpc('refund_booking', { p_booking_id: bookingId, p_reason: reason?.trim() || undefined });
  if (error) fail(error);
  sendRefunds();
  changed();
  return String(data ?? '');
}

export type MoneyRow = Fns['club_money']['Returns'][number];

/** Sales, fees, refunds and payout state per date (P31). */
export async function fetchMoney(clubId: string): Promise<MoneyRow[]> {
  const { data, error } = await client().rpc('club_money', { p_club_id: clubId });
  if (error) fail(error);
  return data ?? [];
}

// -----------------------------------------------------------------------------
// Organizers (P45)
// -----------------------------------------------------------------------------

export type Organizer = { user_id: string; created_it: boolean; name: string | null; username: string | null; avatar_url: string | null };

export async function fetchOrganizers(clubId: string): Promise<Organizer[]> {
  const { data, error } = await client()
    .from('club_members')
    .select('user_id, role, profiles(name, username, avatar_url)')
    .eq('club_id', clubId)
    .eq('status', 'active')
    .order('created_at');
  if (error) fail(error);
  return (data ?? []).map((m) => ({
    user_id: m.user_id,
    created_it: m.role === 'owner',
    name: m.profiles?.name ?? null,
    username: m.profiles?.username ?? null,
    avatar_url: m.profiles?.avatar_url ?? null,
  }));
}

export async function addOrganizer(clubId: string, username: string): Promise<void> {
  const { error } = await client().rpc('add_club_member', { p_club_id: clubId, p_username: username.trim().slice(0, 40) });
  if (error) fail(error);
  changed();
}

export async function removeOrganizer(clubId: string, userId: string): Promise<void> {
  const { error } = await client().rpc('remove_club_member', { p_club_id: clubId, p_user_id: userId });
  if (error) fail(error);
  changed();
}

// -----------------------------------------------------------------------------
// Posting as the club
// -----------------------------------------------------------------------------

/** A club post: photos already uploaded to your own post-media folder (uploadPhoto), optional event. */
export async function createClubPost(clubId: string, input: { caption?: string; eventId?: string | null; mediaPaths: string[] }): Promise<void> {
  const { error } = await client().rpc('create_club_post', {
    p_club_id: clubId,
    p_caption: input.caption?.trim() || undefined,
    p_event_id: input.eventId ?? undefined,
    p_media_paths: input.mediaPaths,
  });
  if (error) fail(error);
  changed('feed', 'club:');
}

/** A club story (24 hours): a photo from your own post-media folder and/or an event. */
export async function createClubStory(clubId: string, input: { mediaPath?: string | null; eventId?: string | null }): Promise<void> {
  const { error } = await client().rpc('create_club_story', {
    p_club_id: clubId,
    p_media_path: input.mediaPath ?? undefined,
    p_event_id: input.eventId ?? undefined,
  });
  if (error) fail(error);
  changed('stories', 'feed');
}
