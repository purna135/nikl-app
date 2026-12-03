import { useCallback } from 'react';
import { fetchClubEvents, type ClubEvent, type ClubEventDate, type MyClub } from './organizer';
import { useFocusData } from './focus-data';
import { supabase } from './supabase';

/**
 * The club side of the You tab (DECISIONS.md P47): a club's events grouped the way organizers
 * think about them, its follower count and its payout account. Data keys start with "club-home:",
 * so organizer.ts reloads them after any change.
 */

export type ClubHomeData = { events: ClubEvent[]; followers: number | null };

async function fetchClubHome(clubId: string): Promise<ClubHomeData> {
  const [events, followers] = await Promise.all([
    fetchClubEvents(clubId),
    // The count is a nice-to-have: the events still show if it doesn't load.
    supabase
      ? supabase.rpc('follower_count', { p_target_type: 'club', p_target_id: clubId }).then(
          ({ data, error }) => (error ? null : (data ?? 0)),
          () => null,
        )
      : Promise.resolve(null),
  ]);
  return { events, followers };
}

/** A club's events (drafts too) and follower count; reloads when the screen comes back into focus. */
export function useClubHome(clubId: string | null) {
  const load = useCallback(() => fetchClubHome(clubId ?? ''), [clubId]);
  return useFocusData(clubId ? `club-home:${clubId}` : null, load);
}

/** Where a club stands with Nikl's review, in words for the organizer (null when it's live). */
export function clubReviewNote(club: Pick<MyClub, 'review_status' | 'review_note'>): { label: string; body: string } | null {
  const note = club.review_note?.trim();
  switch (club.review_status) {
    case 'pending':
      return {
        label: 'Waiting for approval',
        body: 'Nikl is reviewing your club, usually within a day. Set up your events now: anything you publish goes live the moment your club is approved.',
      };
    case 'rejected':
      return {
        label: 'Changes needed',
        body: `Your club needs a few changes${note ? `: ${note}` : '.'} Nikl will help you make them.`,
      };
    case 'suspended':
      return { label: 'Suspended', body: `This club is suspended${note ? `: ${note}` : '.'} Contact Nikl support.` };
    default:
      return null;
  }
}

export type EventTone = 'muted' | 'warn' | 'good' | 'bad';

/** What the public can see, combining the event's status with the club's approval (like the website). */
export function eventStatus(status: ClubEvent['status'], clubLive: boolean): { label: string; tone: EventTone } {
  if (status === 'draft') return { label: 'Draft', tone: 'muted' };
  if (status === 'cancelled') return { label: 'Cancelled', tone: 'bad' };
  if (status === 'ended') return { label: 'Ended', tone: 'muted' };
  return clubLive ? { label: 'Live', tone: 'good' } : { label: 'Goes live when approved', tone: 'warn' };
}

export type ClubEventRow = {
  event: ClubEvent;
  /** The date to show: the next one to come, or else the most recent one. */
  date: ClubEventDate | null;
  /** Further dates still to come after `date`. */
  moreDates: number;
  /** Spots taken and the limit (null = no limit) for `date`. */
  taken: number;
  capacity: number | null;
};

export type ClubEventGroups = { drafts: ClubEventRow[]; upcoming: ClubEventRow[]; past: ClubEventRow[] };

/**
 * Drafts; published events with a date still to come (soonest first); and everything else
 * (ended, cancelled, or no dates left), most recent first.
 */
export function groupClubEvents(events: ClubEvent[], now: number = Date.now()): ClubEventGroups {
  const groups: ClubEventGroups = { drafts: [], upcoming: [], past: [] };
  for (const event of events) {
    const dates = [...event.event_occurrences].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const ahead = dates.filter((d) => d.status === 'scheduled' && new Date(d.starts_at).getTime() > now);
    const date = ahead[0] ?? dates[dates.length - 1] ?? null;
    const row: ClubEventRow = {
      event,
      date,
      moreDates: Math.max(0, ahead.length - 1),
      taken: date?.seats_taken ?? 0,
      capacity: date?.capacity ?? null,
    };
    if (event.status === 'draft') groups.drafts.push(row);
    else if (event.status === 'published' && ahead.length > 0) groups.upcoming.push(row);
    else groups.past.push(row);
  }
  const at = (r: ClubEventRow) => r.date?.starts_at ?? r.event.created_at;
  groups.upcoming.sort((a, b) => at(a).localeCompare(at(b)));
  groups.past.sort((a, b) => at(b).localeCompare(at(a)));
  return groups;
}

/** Published events of the club with a date still to come: the ones a post or story can point to. */
export function postableEvents(events: ClubEvent[], now: number = Date.now()): ClubEventRow[] {
  return groupClubEvents(events, now).upcoming;
}

export type PayoutAccount = { connected: boolean; bankLast4: string | null };

/** Whether the club's payout account is set up (Nikl does this with the club). Null if it couldn't load. */
export async function fetchPayoutAccount(clubId: string): Promise<PayoutAccount | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('club_payout_settings')
    .select('razorpay_account_id, bank_last4')
    .eq('club_id', clubId)
    .maybeSingle();
  if (error) return null;
  return { connected: Boolean(data?.razorpay_account_id), bankLast4: data?.bank_last4 ?? null };
}
