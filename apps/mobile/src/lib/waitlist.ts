import { useCallback } from 'react';
import type { Database } from '@nikl/supabase';
import { tierAvailability } from '@nikl/utils';
import { useAuth } from './auth';
import { BookingError } from './booking';
import type { EventDate } from './event-detail';
import type { Nullable } from './explore';
import { invalidate, useFocusData } from './focus-data';
import { supabase } from './supabase';

type StatusRow = Database['public']['Functions']['waitlist_status']['Returns'][number];
type MineRow = Database['public']['Functions']['my_waitlist']['Returns'][number];

/**
 * One date's waitlist: how many are waiting, your place (null when you're not on it), when a spot
 * was offered to you (null until then) and how many spots can still be booked.
 */
export type WaitlistStatus = Nullable<StatusRow, 'my_position' | 'offered_at'>;

/** A date you're waiting for (Tickets tab). */
export type MyWaitlistEntry = Nullable<MineRow, 'poster_url' | 'offered_at'>;

const NETWORK = 'Couldn’t reach Nikl. Check your internet connection and try again.';

/** The database explains waitlist problems in plain words ("There are still spots. Book now."). */
function waitlistMessage(error: { code?: string; message?: string } | null): string {
  if ((error?.code === '22023' || error?.code === '42501' || error?.code === 'P0001') && error.message) return error.message;
  return NETWORK;
}

async function fetchStatuses(occurrenceIds: string[]): Promise<Record<string, WaitlistStatus>> {
  const client = supabase;
  if (!client || occurrenceIds.length === 0) return {};
  const rows = await Promise.all(
    occurrenceIds.map(async (id) => {
      const { data, error } = await client.rpc('waitlist_status', { p_occurrence_id: id });
      if (error) throw error;
      return [id, (data?.[0] ?? null) as WaitlistStatus | null] as const;
    }),
  );
  const byId: Record<string, WaitlistStatus> = {};
  rows.forEach(([id, row]) => {
    if (row) byId[id] = row;
  });
  return byId;
}

/** Waitlist status of these dates (signed in or not). Reloads on focus and after joining or leaving. */
export function useWaitlistStatuses(occurrenceIds: string[]) {
  const { loading: authLoading, session } = useAuth();
  const viewer = session?.user.id ?? 'guest';
  const ids = occurrenceIds.join(',');
  const load = useCallback(() => fetchStatuses(ids ? ids.split(',') : []), [ids]);
  return useFocusData(supabase && ids && !authLoading ? `waitlist:${viewer}:${ids}` : null, load);
}

/** Dates you're waiting for, soonest first. Throws on failure (for useFocusData). */
export async function fetchMyWaitlist(): Promise<MyWaitlistEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_waitlist');
  if (error) throw new BookingError(waitlistMessage(error));
  return (data ?? []) as MyWaitlistEntry[];
}

/** Joins a full date's waitlist and returns your place in line. Throws a BookingError with a message to show. */
export async function joinWaitlist(occurrenceId: string): Promise<number> {
  if (!supabase) throw new BookingError(NETWORK);
  const { data, error } = await supabase.rpc('join_waitlist', { p_occurrence_id: occurrenceId });
  if (error) throw new BookingError(waitlistMessage(error));
  invalidate('waitlist:');
  return typeof data === 'number' ? data : 0;
}

export async function leaveWaitlist(occurrenceId: string): Promise<void> {
  if (!supabase) throw new BookingError(NETWORK);
  const { error } = await supabase.rpc('leave_waitlist', { p_occurrence_id: occurrenceId });
  if (error) throw new BookingError(waitlistMessage(error));
  invalidate('waitlist:');
}

/**
 * The date is full: nothing can be booked, though tickets are (or were) on sale. Dates whose
 * tickets aren't on sale yet, or whose sales have closed, have no waitlist.
 */
export function isFull(date: EventDate, status: WaitlistStatus | undefined, now: Date): boolean {
  if (!status || status.free > 0 || date.ticket_tiers.length === 0) return false;
  return date.ticket_tiers.some((tier) => {
    const state = tierAvailability(tier, now).state;
    return state === 'on_sale' || state === 'sold_out';
  });
}

/** A spot was offered to you (you were next in line) and can still be booked. */
export const spotOffered = (status: WaitlistStatus | undefined): boolean =>
  Boolean(status && status.my_position !== null && status.offered_at && status.free > 0);

/** "3 people waiting", or null when nobody is. */
export function waitingLabel(waiting: number): string | null {
  if (waiting <= 0) return null;
  return waiting === 1 ? '1 person waiting' : `${waiting} people waiting`;
}
