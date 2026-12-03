import { useCallback, useSyncExternalStore } from 'react';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { Database, NiklClient } from '@nikl/supabase';
import { formatEventTime, parseTicketScan } from '@nikl/utils';
import type { Nullable } from './explore';
import { readSaved, removeSaved, removeSavedWhere, writeSaved } from './offline';
import { supabase } from './supabase';

/**
 * Door check-in for a club's team (owner, admins and check-in staff).
 *
 * The scanner asks the server first. When the phone can't reach it, it decides from the guest list
 * saved when the screen opened: a valid ticket is marked used on the phone and queued, and the
 * queue is sent (with the time of each scan) as soon as a call gets through again. The server
 * keeps the first scan, so a ticket scanned at two doors counts once; the door hears about it after syncing.
 */

type Fns = Database['public']['Functions'];

/** A date the signed-in person works the door for. */
export type CheckinDate = Nullable<Fns['my_checkin_dates']['Returns'][number], 'ends_at' | 'venue_name'>;

/** One ticket on a date's guest list. `total_paise` is null for door staff. */
export type Guest = Nullable<
  Fns['guest_list']['Returns'][number],
  'tier_name' | 'checked_in_at' | 'checked_in_by_name' | 'guest_username' | 'guest_name' | 'total_paise'
>;

export type ScanResult = 'ok' | 'already' | 'void' | 'wrong_date' | 'not_found';

/** What check_in() said about one ticket (or what the phone decided offline). */
export type Scan = {
  result: ScanResult;
  ticket_id: string | null;
  ticket_code: string | null;
  guest_name: string | null;
  admits: number | null;
  tier_name: string | null;
  checked_in_at: string | null;
  checked_in_by_name: string | null;
  other_starts_at: string | null;
};

export type ScanOutcome =
  | { kind: 'result'; scan: Scan; offline: boolean }
  /** Offline, and no guest list has been saved on this phone yet. */
  | { kind: 'no_list' }
  | { kind: 'error'; message: string };

/** A scan made offline, waiting to be sent. */
type Queued = { code: string; ticket_id: string; scanned_at: string };

export type DoorNotice = { id: number; text: string };

export type DoorState = {
  /** When the guest list was last downloaded (null: never on this phone). */
  savedAt: string | null;
  /** The guest list with this phone's offline scans applied. */
  guests: Guest[];
  queue: Queued[];
  /** Did the last call reach the server? null until the first call. */
  online: boolean | null;
  loading: boolean;
  syncing: boolean;
  /** Problems found while syncing offline scans (someone else scanned first, a refund). */
  notices: DoorNotice[];
  /** The last thing that went wrong other than the connection, in plain words. */
  error: string | null;
};

const OFFLINE_UNDO = 'Couldn’t undo without internet. Try again when you’re back online.';
const GENERIC = 'Something went wrong. Try again.';

/** How long to wait for the server before deciding from the saved list. Shorter once we know we're offline. */
const CHECK_MS = 6000;
const CHECK_OFFLINE_MS = 2500;
const LIST_MS = 20000;

// ---------------------------------------------------------------------------------------------
// Server calls
// ---------------------------------------------------------------------------------------------

type Reply<T> = { data: T | null; error: { code?: string; message?: string } | null; status: number };
type Outcome<T> = { ok: true; data: T } | { ok: false; offline: boolean; message: string };

/**
 * Runs one call with a time limit. No answer in time, no connection, or a server that's down
 * (5xx) all count as offline; anything else is a real answer.
 */
async function call<T>(request: (client: NiklClient, signal: AbortSignal) => PromiseLike<Reply<T>>, ms: number): Promise<Outcome<T>> {
  const client = supabase;
  if (!client) return { ok: false, offline: false, message: 'This copy of the app isn’t linked to Nikl’s server yet.' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Reply<T>>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ data: null, error: null, status: 0 });
    }, ms);
  });
  let reply: Reply<T>;
  try {
    reply = await Promise.race([Promise.resolve(request(client, controller.signal)), late]);
  } catch {
    reply = { data: null, error: null, status: 0 };
  } finally {
    clearTimeout(timer);
  }
  if (reply.status === 0 || reply.status >= 500) return { ok: false, offline: true, message: 'No connection' };
  if (reply.error) {
    const { code, message } = reply.error;
    return { ok: false, offline: false, message: (code === '22023' || code === '42501' || code === 'P0001') && message ? message : GENERIC };
  }
  return { ok: true, data: reply.data as T };
}

const device = [Platform.OS, Device.modelName].filter(Boolean).join(' ').slice(0, 60);

const RESULTS: ScanResult[] = ['ok', 'already', 'void', 'wrong_date', 'not_found'];

function toScan(row: Fns['check_in']['Returns'][number] | undefined): Scan {
  const r = (row ?? {}) as Partial<Scan>;
  return {
    result: r.result && RESULTS.includes(r.result) ? r.result : 'not_found',
    ticket_id: r.ticket_id ?? null,
    ticket_code: r.ticket_code ?? null,
    guest_name: r.guest_name ?? null,
    admits: r.admits ?? null,
    tier_name: r.tier_name ?? null,
    checked_in_at: r.checked_in_at ?? null,
    checked_in_by_name: r.checked_in_by_name ?? null,
    other_starts_at: r.other_starts_at ?? null,
  };
}

function checkInCall(occurrenceId: string, code: string, scannedAt: string | null, ms: number) {
  return call(
    (client, signal) =>
      client
        .rpc('check_in', {
          p_occurrence_id: occurrenceId,
          p_code: code,
          ...(scannedAt ? { p_scanned_at: scannedAt } : {}),
          ...(device ? { p_device: device } : {}),
        })
        .abortSignal(signal),
    ms,
  );
}

// ---------------------------------------------------------------------------------------------
// Dates I work the door for
// ---------------------------------------------------------------------------------------------

const datesKey = (userId: string) => `nikl:v1:door-dates:${userId}`;

export type DoorDates = { dates: CheckinDate[]; savedAt: string | null };

/** My door dates, saved on the phone so the scanner can be opened with no signal. */
export async function fetchCheckinDates(userId: string): Promise<DoorDates> {
  const res = await call((client, signal) => client.rpc('my_checkin_dates').abortSignal(signal), LIST_MS);
  if (res.ok) {
    const dates = (res.data ?? []) as CheckinDate[];
    writeSaved(datesKey(userId), { savedAt: new Date().toISOString(), dates });
    // Guest lists of dates this person no longer works (over, or removed from the team) aren't needed.
    const live = new Set(dates.map((d) => d.occurrence_id));
    const prefix = `nikl:v1:door-list:${userId}:`;
    removeSavedWhere(prefix, (key) => live.has(key.slice(prefix.length)));
    return { dates, savedAt: null };
  }
  const saved = savedCheckinDates(userId);
  if (saved) return saved;
  throw new Error(res.message);
}

export function savedCheckinDates(userId: string): DoorDates | null {
  const saved = readSaved<{ savedAt: string; dates: CheckinDate[] }>(datesKey(userId));
  return saved && Array.isArray(saved.dates) ? { dates: saved.dates, savedAt: saved.savedAt } : null;
}

// ---------------------------------------------------------------------------------------------
// One date's door: guest list, offline scans and their queue
// ---------------------------------------------------------------------------------------------

const listKey = (userId: string, occurrenceId: string) => `nikl:v1:door-list:${userId}:${occurrenceId}`;
const queueKey = (userId: string, occurrenceId: string) => `nikl:v1:door-queue:${userId}:${occurrenceId}`;
const doorId = (userId: string, occurrenceId: string) => `${userId}:${occurrenceId}`;

const doors = new Map<string, DoorState>();
const listeners = new Set<() => void>();
const syncing = new Set<string>();
/** The name the server shows for the person scanning, learnt from their own check-ins. */
const myName = new Map<string, string>();
let noticeId = 0;

/** Scans waiting to be sent for a date, straight from the phone's storage. */
export function queuedCount(userId: string, occurrenceId: string): number {
  const live = doors.get(doorId(userId, occurrenceId));
  if (live) return live.queue.length;
  return readSaved<Queued[]>(queueKey(userId, occurrenceId))?.length ?? 0;
}

/** Marks tickets scanned offline (and not yet sent) as used. */
function withQueue(guests: Guest[], queue: Queued[]): Guest[] {
  if (queue.length === 0) return guests;
  const scanned = new Map(queue.map((q) => [q.ticket_id, q.scanned_at]));
  return guests.map((g) =>
    g.ticket_status === 'valid' && scanned.has(g.ticket_id)
      ? { ...g, ticket_status: 'used', checked_in_at: scanned.get(g.ticket_id) ?? null, checked_in_by_name: null }
      : g,
  );
}

function door(userId: string, occurrenceId: string): DoorState {
  const id = doorId(userId, occurrenceId);
  let state = doors.get(id);
  if (!state) {
    const saved = readSaved<{ savedAt: string; guests: Guest[] }>(listKey(userId, occurrenceId));
    const queue = readSaved<Queued[]>(queueKey(userId, occurrenceId)) ?? [];
    const guests = saved && Array.isArray(saved.guests) ? saved.guests : [];
    state = {
      savedAt: saved?.savedAt ?? null,
      guests: withQueue(guests, queue),
      queue,
      online: null,
      loading: false,
      syncing: false,
      notices: [],
      error: null,
    };
    doors.set(id, state);
  }
  return state;
}

function update(userId: string, occurrenceId: string, patch: Partial<DoorState>) {
  const prev = door(userId, occurrenceId);
  const next = { ...prev, ...patch };
  doors.set(doorId(userId, occurrenceId), next);
  if (patch.guests && next.savedAt) writeSaved(listKey(userId, occurrenceId), { savedAt: next.savedAt, guests: next.guests });
  if (patch.queue) {
    if (next.queue.length) writeSaved(queueKey(userId, occurrenceId), next.queue);
    else removeSaved(queueKey(userId, occurrenceId));
  }
  listeners.forEach((listener) => listener());
}

function patchGuest(guests: Guest[], ticketId: string | null, patch: Partial<Guest>): Guest[] {
  if (!ticketId) return guests;
  return guests.map((g) => (g.ticket_id === ticketId ? { ...g, ...patch } : g));
}

/** Applies what the server said about a ticket to the saved list. */
function applyScan(guests: Guest[], scan: Scan): Guest[] {
  if (scan.result === 'ok' || scan.result === 'already') {
    return patchGuest(guests, scan.ticket_id, {
      ticket_status: 'used',
      checked_in_at: scan.checked_in_at,
      checked_in_by_name: scan.checked_in_by_name,
    });
  }
  if (scan.result === 'void') return patchGuest(guests, scan.ticket_id, { ticket_status: 'void' });
  return guests;
}

function addNotice(userId: string, occurrenceId: string, text: string) {
  const state = door(userId, occurrenceId);
  update(userId, occurrenceId, { notices: [...state.notices, { id: ++noticeId, text }].slice(-5) });
}

export function dismissDoorNotice(userId: string, occurrenceId: string, id: number) {
  const state = door(userId, occurrenceId);
  update(userId, occurrenceId, { notices: state.notices.filter((n) => n.id !== id) });
}

/**
 * Sends scans made offline, oldest first, each with the time it happened. Stops at the first
 * connection problem and tries again later. Tells the door when someone else got there first.
 */
export async function syncDoor(userId: string, occurrenceId: string): Promise<'done' | 'offline' | 'failed'> {
  const id = doorId(userId, occurrenceId);
  if (syncing.has(id)) return 'done';
  if (door(userId, occurrenceId).queue.length === 0) return 'done';
  syncing.add(id);
  update(userId, occurrenceId, { syncing: true });
  let outcome: 'done' | 'offline' | 'failed' = 'done';
  try {
    for (const item of [...door(userId, occurrenceId).queue]) {
      const res = await checkInCall(occurrenceId, item.code, item.scanned_at, CHECK_MS);
      if (!res.ok) {
        if (res.offline) {
          outcome = 'offline';
          update(userId, occurrenceId, { online: false });
          break;
        }
        // The server refused this one: keep it for later, but don't hold up the rest.
        outcome = 'failed';
        update(userId, occurrenceId, { online: true, error: `Couldn’t sync the offline scan of ${item.code}: ${res.message}` });
        continue;
      }
      const scan = toScan(res.data?.[0]);
      const state = door(userId, occurrenceId);
      const queue = state.queue.filter((q) => !(q.ticket_id === item.ticket_id && q.scanned_at === item.scanned_at));
      if (scan.result === 'ok' && scan.checked_in_by_name) myName.set(userId, scan.checked_in_by_name);
      update(userId, occurrenceId, { online: true, error: null, queue, guests: withQueue(applyScan(state.guests, scan), queue) });

      const who = scan.guest_name ?? item.code;
      if (scan.result === 'already') {
        // The same scan arriving twice (an answer lost on the way back) isn't news.
        const at = scan.checked_in_at ? Date.parse(scan.checked_in_at) : NaN;
        const sameScan = Math.abs(at - Date.parse(item.scanned_at)) < 2 * 60_000;
        // Only when it was certainly this phone's own scan; anything else may be a double entry.
        const me = myName.get(userId);
        if (!(sameScan && me !== undefined && me === scan.checked_in_by_name)) {
          const by = scan.checked_in_by_name ? ` by ${scan.checked_in_by_name}` : '';
          const when = scan.checked_in_at ? ` at ${formatEventTime(scan.checked_in_at)}` : '';
          addNotice(userId, occurrenceId, `${who} was already checked in${by}${when}, before your offline scan.`);
        }
      } else if (scan.result === 'void') {
        addNotice(userId, occurrenceId, `${who}’s ticket was refunded or cancelled, but they were let in while you were offline.`);
      } else if (scan.result !== 'ok') {
        addNotice(userId, occurrenceId, `${item.code} couldn’t be synced: it isn’t a ticket for this date.`);
      }
    }
  } finally {
    syncing.delete(id);
    update(userId, occurrenceId, { syncing: false });
  }
  return outcome;
}

/** Sends any offline scans, then downloads a fresh guest list and saves it on the phone. */
export async function refreshDoor(userId: string, occurrenceId: string): Promise<void> {
  const state = door(userId, occurrenceId);
  if (state.loading) return;
  update(userId, occurrenceId, { loading: true });
  try {
    const synced = await syncDoor(userId, occurrenceId);
    if (synced === 'offline') return;
    const res = await call((client, signal) => client.rpc('guest_list', { p_occurrence_id: occurrenceId }).abortSignal(signal), LIST_MS);
    if (!res.ok) {
      update(userId, occurrenceId, res.offline ? { online: false } : { online: true, error: res.message });
      return;
    }
    const savedAt = new Date().toISOString();
    const { queue, error } = door(userId, occurrenceId);
    // Keep a sync problem on screen: those scans are still waiting.
    update(userId, occurrenceId, {
      online: true,
      error: synced === 'failed' ? error : null,
      savedAt,
      guests: withQueue((res.data ?? []) as Guest[], queue),
    });
  } finally {
    update(userId, occurrenceId, { loading: false });
  }
}

/** Decides a scan from the saved guest list, the same way check_in() would. */
function decideOffline(userId: string, occurrenceId: string, code: string, scannedFor: string | null): ScanOutcome {
  const state = door(userId, occurrenceId);
  if (!state.savedAt) return { kind: 'no_list' };
  const empty: Scan = {
    result: 'not_found',
    ticket_id: null,
    ticket_code: code,
    guest_name: null,
    admits: null,
    tier_name: null,
    checked_in_at: null,
    checked_in_by_name: null,
    other_starts_at: null,
  };
  const g = state.guests.find((x) => x.ticket_code === code);
  if (!g) {
    // The QR code names its date; if it's another date this person works, say which.
    const other = scannedFor && scannedFor !== occurrenceId ? savedCheckinDates(userId)?.dates.find((d) => d.occurrence_id === scannedFor) : null;
    if (other) return { kind: 'result', scan: { ...empty, result: 'wrong_date', other_starts_at: other.starts_at }, offline: true };
    return { kind: 'result', scan: empty, offline: true };
  }
  const base: Scan = {
    ...empty,
    ticket_id: g.ticket_id,
    guest_name: g.guest_name,
    admits: g.admits,
    tier_name: g.tier_name,
    checked_in_at: g.checked_in_at,
    checked_in_by_name: g.checked_in_by_name,
  };
  if (g.ticket_status === 'void') return { kind: 'result', scan: { ...base, result: 'void' }, offline: true };
  if (g.ticket_status === 'used') return { kind: 'result', scan: { ...base, result: 'already' }, offline: true };

  const scannedAt = new Date().toISOString();
  const queue = [...state.queue, { code: g.ticket_code, ticket_id: g.ticket_id, scanned_at: scannedAt }];
  update(userId, occurrenceId, { queue, guests: withQueue(state.guests, queue) });
  return { kind: 'result', scan: { ...base, result: 'ok', checked_in_at: scannedAt, checked_in_by_name: null }, offline: true };
}

/**
 * Checks in a scanned QR code or a typed code. Asks the server; if it can't be reached, decides
 * from the saved guest list and queues the check-in.
 */
export async function scanAtDoor(userId: string, occurrenceId: string, text: string): Promise<ScanOutcome> {
  const parsed = parseTicketScan(text);
  if (!parsed) {
    const scan: Scan = {
      result: 'not_found',
      ticket_id: null,
      ticket_code: null,
      guest_name: null,
      admits: null,
      tier_name: null,
      checked_in_at: null,
      checked_in_by_name: null,
      other_starts_at: null,
    };
    return { kind: 'result', scan, offline: false };
  }
  // Scanned here while offline and not sent yet: send that first, so it can't be let in twice.
  if (door(userId, occurrenceId).queue.some((q) => q.code === parsed.code)) {
    await syncDoor(userId, occurrenceId);
    if (door(userId, occurrenceId).queue.some((q) => q.code === parsed.code)) {
      return decideOffline(userId, occurrenceId, parsed.code, parsed.occurrenceId);
    }
  }
  const state = door(userId, occurrenceId);
  const res = await checkInCall(occurrenceId, parsed.code, null, state.online === false ? CHECK_OFFLINE_MS : CHECK_MS);
  if (!res.ok) {
    if (!res.offline) {
      update(userId, occurrenceId, { online: true });
      return { kind: 'error', message: res.message };
    }
    update(userId, occurrenceId, { online: false });
    return decideOffline(userId, occurrenceId, parsed.code, parsed.occurrenceId);
  }
  const scan = toScan(res.data?.[0]);
  if (scan.result === 'ok' && scan.checked_in_by_name) myName.set(userId, scan.checked_in_by_name);
  const now = door(userId, occurrenceId);
  update(userId, occurrenceId, { online: true, guests: applyScan(now.guests, scan) });
  // Back online: send anything scanned while offline.
  if (now.queue.length) void syncDoor(userId, occurrenceId);
  return { kind: 'result', scan, offline: false };
}

/** Undoes a check-in made by mistake. Returns a message to show when it didn't work. */
export async function undoAtDoor(userId: string, occurrenceId: string, ticketId: string): Promise<string | null> {
  const res = await call((client, signal) => client.rpc('undo_check_in', { p_ticket_id: ticketId }).abortSignal(signal), CHECK_MS);
  if (!res.ok) {
    update(userId, occurrenceId, { online: !res.offline });
    return res.offline ? OFFLINE_UNDO : res.message;
  }
  const state = door(userId, occurrenceId);
  update(userId, occurrenceId, {
    online: true,
    guests: patchGuest(state.guests, ticketId, { ticket_status: 'valid', checked_in_at: null, checked_in_by_name: null }),
  });
  return null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The live state of one date's door. */
export function useDoor(userId: string, occurrenceId: string): DoorState {
  const get = useCallback(() => door(userId, occurrenceId), [userId, occurrenceId]);
  return useSyncExternalStore(subscribe, get, get);
}

// ---------------------------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------------------------

export type DoorCounts = { tickets: number; checkedIn: number; people: number; peopleIn: number };

/** Tickets that still count (not refunded or cancelled), and the people they admit. */
export function doorCounts(guests: Guest[]): DoorCounts {
  const counts = { tickets: 0, checkedIn: 0, people: 0, peopleIn: 0 };
  for (const g of guests) {
    if (g.ticket_status === 'void') continue;
    counts.tickets += 1;
    counts.people += g.admits;
    if (g.ticket_status === 'used') {
      counts.checkedIn += 1;
      counts.peopleIn += g.admits;
    }
  }
  return counts;
}

