import type { Href } from 'expo-router';
import { formatEventDay, formatEventTime, formatPaise } from '@nikl/utils';
import { eventFormSchema, parseTags } from '@nikl/validation';
import type { Database } from '@nikl/supabase';
import { OrganizerError, organizerMessage, type GuestRow, type NewEvent, type Promo } from './organizer';
import { supabase } from './supabase';

/**
 * Helpers for the organizer's event screens in the app (new event, manage, edit, one date's guests).
 * They mirror the website's organizer pages (apps/web/src/app/organizer/events): same rules, same words.
 */

// -----------------------------------------------------------------------------
// Routes (registered by the club screens; typed routes learn them once Metro runs)
// -----------------------------------------------------------------------------

export const manageEventHref = (eventId: string) => `/organize/event/${eventId}` as Href;
export const editEventHref = (eventId: string) => `/organize/event/${eventId}/edit` as Href;
export const addDateHref = (eventId: string) => `/organize/event/${eventId}/add-date` as Href;
export const dateHref = (occurrenceId: string) => `/organize/date/${occurrenceId}` as Href;
export const editDateHref = (occurrenceId: string) => `/organize/date/${occurrenceId}/edit` as Href;
export const doorHref = (occurrenceId: string) => `/checkin/${occurrenceId}` as Href;
export const publicEventHref = (slug: string) => `/event/${slug}` as Href;

// -----------------------------------------------------------------------------
// India time: dates are "YYYY-MM-DD", times "HH:MM" (24 hours), both in IST (no daylight saving)
// -----------------------------------------------------------------------------

const IST_OFFSET_MS = 330 * 60_000;

/** Today in India, "YYYY-MM-DD". */
export function todayIST(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** A calendar date plus some days ("2026-12-31" + 1 → "2027-01-01"). */
export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The exact moment, with India's offset, the way the database and the website store it. */
export const istMoment = (ymd: string, hhmm: string) => `${ymd}T${hhmm}:00+05:30`;

/** "Sat, 21 Nov" */
export const dayLabel = (ymd: string) => formatEventDay(istMoment(ymd, '12:00'));
/** "7:30 PM" */
export const timeLabel = (hhmm: string) => formatEventTime(istMoment('2026-01-01', hhmm));

/** Every quarter hour of the day, "00:00" … "23:45". */
const QUARTER_HOURS: string[] = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = (i % 4) * 15;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
});

/** The times grouped the way people think of a day. */
export const TIME_GROUPS: { label: string; times: string[] }[] = [
  { label: 'Morning', times: QUARTER_HOURS.slice(5 * 4, 12 * 4) },
  { label: 'Afternoon', times: QUARTER_HOURS.slice(12 * 4, 17 * 4) },
  { label: 'Evening', times: QUARTER_HOURS.slice(17 * 4, 21 * 4) },
  { label: 'Night', times: QUARTER_HOURS.slice(21 * 4) },
  { label: 'After midnight', times: QUARTER_HOURS.slice(0, 5 * 4) },
];

// -----------------------------------------------------------------------------
// The new-event form
// -----------------------------------------------------------------------------

export type Pin = { lat: number; lng: number };

/** One ticket type row as typed (price in rupees). `key` keeps the row's identity on screen. */
export type TierDraft = { key: string; name: string; price: string; quantity: string };

export type EventDraft = {
  posterUrl: string | null;
  title: string;
  category: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  repeat: boolean;
  /** 2–12 when `repeat` is on */
  repeatWeeks: number;
  venueName: string;
  venueArea: string | null;
  venueAddress: string;
  pin: Pin | null;
  paid: boolean;
  tiers: TierDraft[];
  capacity: string;
  womenOnly: boolean;
  /** Minimum age; null = all ages. */
  ageLimit: number | null;
  /** As typed, with commas. */
  tags: string;
  description: string;
};

export const MAX_TIERS = 6;
export const MIN_REPEAT_WEEKS = 2;
export const MAX_REPEAT_WEEKS = 12;

let tierKey = 0;
export const newTier = (name = ''): TierDraft => ({ key: `t${++tierKey}`, name, price: '', quantity: '' });

export function emptyDraft(): EventDraft {
  return {
    posterUrl: null,
    title: '',
    category: null,
    date: null,
    startTime: null,
    endTime: null,
    repeat: false,
    repeatWeeks: 4,
    venueName: '',
    venueArea: null,
    venueAddress: '',
    pin: null,
    paid: false,
    tiers: [newTier('Regular')],
    capacity: '',
    womenOnly: false,
    ageLimit: null,
    tags: '',
    description: '',
  };
}

/** Only digits (spots, quantities). */
export const digitsOnly = (v: string) => v.replace(/\D/g, '');
/** Digits and one dot (rupees). */
export function rupeesOnly(v: string) {
  const clean = v.replace(/[^\d.]/g, '');
  const dot = clean.indexOf('.');
  return dot < 0 ? clean : clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '').slice(0, 2);
}

/** The end moment; an end time before the start means it ends after midnight. */
export function endsAtFor(date: string, start: string, end: string): string {
  return istMoment(end <= start ? addDays(date, 1) : date, end);
}

/** Field errors are keyed: title, category, startsAt, endsAt, venueName, venueAddress, pin, capacity, tiers, tags, description, tier:<key>:name|price|quantity. */
export type FieldErrors = Record<string, string>;
export type DraftCheck = { ok: true; input: NewEvent; pin: Pin | null } | { ok: false; message: string; errors: FieldErrors };

/** Zod's own words ("Too small: …") are for developers; these say what to do instead. */
const PLAIN: Record<string, string> = {
  title: 'Give the event a name (at least 3 characters).',
  category: 'Pick a category.',
  description: 'Keep the description under 5,000 characters.',
  posterUrl: 'Add the poster again.',
  startsAt: 'Pick a date and start time.',
  endsAt: 'The end time has to be after the start time.',
  venueName: 'Add where it happens.',
  venueAddress: 'Keep the address under 200 characters.',
  venueArea: 'Pick an area from the list.',
  pin: 'Drop the map pin again.',
  capacity: 'Enter how many spots (1 or more), or leave it empty.',
  repeatWeeks: 'Pick 2 to 12 weeks.',
  tiers: 'Add up to 6 ticket types.',
  name: 'Name every ticket type.',
  price: 'Ticket prices go from ₹1 to ₹1,00,000.',
  quantity: 'Enter how many tickets (1 or more), or leave it empty.',
  tags: 'Add up to 6 tags, each under 24 characters.',
};
const isDeveloperWords = (m: string) => /^(Too (small|big)|Invalid)/.test(m);

/**
 * Checks the form with the same rules as the website (eventFormSchema) and builds what
 * createEvent needs. Paid tickets need at least one ticket type with a price.
 */
export function checkDraft(draft: EventDraft, clubId: string, publish: boolean, now: Date = new Date()): DraftCheck {
  // Rows with nothing typed are left out (like the website); errors point back at the row on screen.
  const sent = draft.paid ? draft.tiers.filter((t) => t.name.trim() || t.price.trim()) : [];
  const tiers = sent.map((t) => ({
    name: t.name.trim(),
    pricePaise: Math.round(Number.parseFloat(t.price || '0') * 100) || 0,
    ...(t.quantity.trim() ? { quantity: Number.parseInt(t.quantity, 10) } : {}),
  }));
  const startsAt = draft.date && draft.startTime ? istMoment(draft.date, draft.startTime) : '';
  const endsAt = draft.date && draft.startTime && draft.endTime ? endsAtFor(draft.date, draft.startTime, draft.endTime) : undefined;
  const optional = (v: string) => (v.trim() ? v.trim() : undefined);

  const parsed = eventFormSchema.safeParse({
    clubId,
    title: draft.title.trim(),
    category: draft.category ?? '',
    description: optional(draft.description),
    posterUrl: draft.posterUrl ?? undefined,
    startsAt,
    endsAt,
    venueName: draft.venueName.trim(),
    venueAddress: optional(draft.venueAddress),
    venueArea: draft.venueArea ?? undefined,
    venueLat: draft.pin?.lat,
    venueLng: draft.pin?.lng,
    capacity: draft.capacity.trim() ? Number.parseInt(draft.capacity, 10) : undefined,
    repeatWeeks: draft.repeat ? draft.repeatWeeks : 1,
    tiers,
    ageLimit: draft.ageLimit ?? undefined,
    tags: parseTags(draft.tags),
    publish,
  });

  const errors: FieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [top, index, field] = issue.path.map(String);
      let key = top ?? '_';
      let plain = PLAIN[key];
      if (top === 'tiers' && index !== undefined && field) {
        const row = sent[Number(index)];
        const name = field === 'pricePaise' ? 'price' : field;
        key = row ? `tier:${row.key}:${name}` : 'tiers';
        plain = PLAIN[name];
      } else if (top === 'venueLat' || top === 'venueLng') {
        key = 'pin';
        plain = issue.message;
      } else if (top === 'clubId') {
        key = '_';
        plain = 'Open this from your club’s page and try again.';
      }
      errors[key] ??= isDeveloperWords(issue.message) || top === 'clubId' ? (plain ?? 'Check this.') : issue.message;
    }
  }
  if (draft.paid && tiers.length === 0) errors.tiers ??= 'Add at least one ticket type with a price, or choose Free RSVP.';
  if (startsAt && !errors.startsAt && new Date(startsAt).getTime() <= now.getTime()) {
    errors.startsAt = 'That time has already passed. Pick a later one.';
  }
  if (!parsed.success || Object.keys(errors).length > 0) {
    return { ok: false, message: errors._ ?? 'Check the highlighted fields.', errors };
  }

  const e = parsed.data;
  return {
    ok: true,
    pin: e.venueLat !== undefined && e.venueLng !== undefined ? { lat: e.venueLat, lng: e.venueLng } : null,
    input: {
      clubId: e.clubId,
      title: e.title,
      category: e.category,
      startsAt: e.startsAt,
      endsAt: e.endsAt ?? null,
      description: e.description,
      posterUrl: e.posterUrl ?? null,
      venueName: e.venueName,
      venueArea: e.venueArea,
      venueAddress: e.venueAddress,
      capacity: e.capacity ?? null,
      repeatWeeks: e.repeatWeeks,
      tiers: e.tiers.map((t) => ({ name: t.name, pricePaise: t.pricePaise, quantity: t.quantity ?? null })),
      womenOnly: draft.womenOnly,
      ageLimit: e.ageLimit ?? null,
      tags: e.tags,
      publish,
    },
  };
}

/** Does the form have anything worth asking about before throwing it away? */
export function draftIsDirty(d: EventDraft): boolean {
  return Boolean(
    d.posterUrl ||
      d.title.trim() ||
      d.category ||
      d.date ||
      d.startTime ||
      d.venueName.trim() ||
      d.venueAddress.trim() ||
      d.pin ||
      d.paid ||
      d.capacity.trim() ||
      d.womenOnly ||
      d.ageLimit ||
      d.tags.trim() ||
      d.description.trim(),
  );
}

// -----------------------------------------------------------------------------
// Map pins
// -----------------------------------------------------------------------------

/** Pins are kept to 6 decimals (about 10 cm), like the website. */
export const roundPin = (lat: number, lng: number): Pin => ({ lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 });
/** Same check as the database: the pin has to be in India. */
export const pinInIndia = (p: Pin) => p.lat >= 6 && p.lat <= 37 && p.lng >= 68 && p.lng <= 98;

// -----------------------------------------------------------------------------
// The manage screen
// -----------------------------------------------------------------------------

type EventStatus = Database['public']['Enums']['event_status'];
type ReviewStatus = Database['public']['Enums']['club_review_status'];
export type Tone = 'muted' | 'warn' | 'good' | 'bad';

/** Same labels as the website's dashboard. */
export function eventStatusLabel(status: EventStatus, clubLive: boolean): { label: string; tone: Tone } {
  if (status === 'draft') return { label: 'Draft', tone: 'muted' };
  if (status === 'cancelled') return { label: 'Cancelled', tone: 'bad' };
  if (status === 'ended') return { label: 'Ended', tone: 'muted' };
  return clubLive ? { label: 'Live', tone: 'good' } : { label: 'Goes live when approved', tone: 'warn' };
}

export const isPast = (iso: string, now: number = Date.now()) => new Date(iso).getTime() < now;

/** The event's club (for "goes live when approved") and its map pin, which the event query doesn't include. */
export async function fetchEventExtras(eventId: string): Promise<{ clubName: string | null; review: ReviewStatus | null; pin: Pin | null }> {
  if (!supabase) throw new OrganizerError('This copy of the app isn’t linked to Nikl’s server yet.');
  const { data, error } = await supabase.from('events').select('clubs(name, review_status), venues(lat, lng)').eq('id', eventId).maybeSingle();
  if (error) throw new OrganizerError(organizerMessage(error));
  const v = data?.venues;
  return {
    clubName: data?.clubs?.name ?? null,
    review: data?.clubs?.review_status ?? null,
    pin: v && v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : null,
  };
}

/** "20% off · this event · used 3 of 50 · until Sat, 21 Nov" */
export function promoSummary(p: Promo): string {
  const off = p.percent_off ? `${p.percent_off}% off` : `${formatPaise(p.amount_off_paise ?? 0)} off`;
  return [
    off,
    p.event_id ? 'this event' : 'all events',
    `used ${p.used}${p.max_uses ? ` of ${p.max_uses}` : ''}`,
    p.valid_until ? `until ${formatEventDay(p.valid_until)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Promo form checks, same words as the website. */
export function checkPromo(input: { code: string; kind: 'percent' | 'amount'; value: string; maxUses: string }): FieldErrors {
  const errors: FieldErrors = {};
  const code = input.code.trim().toUpperCase();
  const value = Number.parseFloat(input.value);
  const maxUses = input.maxUses.trim() ? Number(input.maxUses) : undefined;
  if (!/^[A-Z0-9]{3,20}$/.test(code)) errors.code = 'Use 3–20 letters or numbers, no spaces.';
  if (!Number.isFinite(value) || value <= 0 || (input.kind === 'percent' && (value > 100 || !Number.isInteger(value)))) {
    errors.value = input.kind === 'percent' ? 'Enter a whole number from 1 to 100.' : 'Enter an amount in rupees.';
  }
  if (maxUses !== undefined && (!Number.isInteger(maxUses) || maxUses < 1)) errors.maxUses = 'Leave empty, or enter 1 or more.';
  return errors;
}

// -----------------------------------------------------------------------------
// One date's guest list
// -----------------------------------------------------------------------------

export type DateInfo = { id: string; starts_at: string; status: Database['public']['Enums']['occurrence_status']; eventId: string; eventTitle: string };

/** The date's time, state and event (for the guest list's heading). Null when it isn't there or isn't yours. */
export async function fetchDateInfo(occurrenceId: string): Promise<DateInfo | null> {
  if (!supabase) throw new OrganizerError('This copy of the app isn’t linked to Nikl’s server yet.');
  const { data, error } = await supabase
    .from('event_occurrences')
    .select('id, starts_at, status, event_id, events(title)')
    .eq('id', occurrenceId)
    .maybeSingle();
  if (error) throw new OrganizerError(organizerMessage(error));
  if (!data) return null;
  return { id: data.id, starts_at: data.starts_at, status: data.status, eventId: data.event_id, eventTitle: data.events?.title ?? 'Event' };
}

/** How many people are on the waitlist (0 if it can't be read). */
export async function fetchWaiting(occurrenceId: string): Promise<number> {
  if (!supabase) return 0;
  const { data } = await supabase.rpc('waitlist_status', { p_occurrence_id: occurrenceId });
  return data?.[0]?.waiting ?? 0;
}

export type BookingGroup = { first: GuestRow; tickets: GuestRow[] };

/** One booking per row, its tickets inside (like the website). */
export function byBooking(rows: GuestRow[]): BookingGroup[] {
  const groups = new Map<string, BookingGroup>();
  for (const r of rows) {
    const g = groups.get(r.booking_id);
    if (g) g.tickets.push(r);
    else groups.set(r.booking_id, { first: r, tickets: [r] });
  }
  return [...groups.values()];
}

/** Search by name, @username or ticket code. */
export function matchGuests(rows: GuestRow[], query: string): GuestRow[] {
  const needle = query.trim().toLowerCase().replace(/^@/, '').slice(0, 60);
  if (!needle) return rows;
  return rows.filter((r) => [r.guest_name, r.guest_username, r.ticket_code].some((v) => (v ?? '').toLowerCase().includes(needle)));
}

export function guestCounts(rows: GuestRow[]) {
  const live = rows.filter((r) => r.ticket_status !== 'void');
  const used = live.filter((r) => r.ticket_status === 'used');
  const people = (list: GuestRow[]) => list.reduce((s, r) => s + r.admits, 0);
  return { tickets: live.length, used: used.length, people: people(live), peopleIn: people(used) };
}

/** What the refund/cancel confirmation says (the website's words). */
export function refundQuestion(g: GuestRow): { title: string; body: string; confirm: string; done: string } {
  const who = g.guest_name ?? 'this guest';
  const paid = (g.total_paise ?? 0) > 0;
  return paid
    ? {
        title: `Refund ${who}?`,
        body: `They get ${formatPaise(g.total_paise ?? 0)} back in full, booking fee included. Their tickets stop working. This can’t be undone.`,
        confirm: 'Refund in full',
        done: 'Refunded in full. The money reaches them in 5–7 working days.',
      }
    : {
        title: `Cancel ${g.guest_name ?? 'this guest'}’s RSVP?`,
        body: 'Their ticket stops working and the spot is free again.',
        confirm: 'Cancel RSVP',
        done: 'RSVP cancelled. The spot is free again.',
      };
}

