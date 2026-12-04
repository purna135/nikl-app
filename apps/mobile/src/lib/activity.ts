import { useCallback, useEffect } from 'react';
import { router, type Href } from 'expo-router';
import type { Database } from '@nikl/supabase';
import { formatEventDay } from '@nikl/utils';
import { useAuth } from './auth';
import type { Nullable } from './explore';
import { invalidate, useFocusData } from './focus-data';
import { appPathForLink } from './links';
import { supabase } from './supabase';

type ActivityRow = Database['public']['Functions']['my_activity']['Returns'][number];

/**
 * One Activity item: a follow, a like, a reminder, a refund… `title` and `body` are ready to show;
 * `path` is where tapping it goes. System messages (reminders, refunds) have no actor.
 */
export type ActivityItem = Nullable<
  ActivityRow,
  'actor_type' | 'actor_id' | 'actor_name' | 'actor_handle' | 'actor_avatar' | 'actor_category' | 'image_url' | 'body' | 'path'
>;

/** How many items each load asks for. */
export const ACTIVITY_PAGE = 30;

/** Newest first. Pass the last item's `created_at` to load the ones before it. Throws on failure. */
export async function fetchActivity(before: string | null = null): Promise<ActivityItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_activity', { p_limit: ACTIVITY_PAGE, ...(before ? { p_before: before } : {}) });
  if (error) throw error;
  return (data ?? []) as ActivityItem[];
}

/** Marks every Activity item read (the badge on Home goes away). */
export async function markAllActivityRead(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('mark_activity_read');
  if (error) throw error;
  invalidate('unread:');
  notifyActivityChanged();
}

async function fetchUnreadCount(): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('unread_activity_count');
  if (error) throw error;
  return typeof data === 'number' ? data : 0;
}

// Something new arrived (a push while the app is open) or everything was read: badges reload.
const listeners = new Set<() => void>();

export function notifyActivityChanged() {
  listeners.forEach((listener) => listener());
}

/** How many Activity items are unread, for the badge on Home. Reloads on focus and when a push comes in. */
export function useUnreadActivity(): number {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchUnreadCount(), []);
  const { data, refresh } = useFocusData(supabase && userId ? `unread:${userId}` : null, load);

  useEffect(() => {
    const listener = () => void refresh();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [refresh]);

  return userId ? (data ?? 0) : 0;
}

const MOMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens one Moment in the Moments tab. Typed routes only learn new screens when the dev server
 * runs, so the address is passed as a plain string.
 */
export function openMoment(id: string) {
  router.navigate({ pathname: '/moments', params: { id } } as unknown as Href);
}

/** Opens an Activity item or a tapped notification. Unknown paths open Home. */
export function openAppPath(path: string | null | undefined) {
  // A comment on your Moment: "/moments?id=<moment id>" (links.ts only knows paths, not "?id=").
  const moment = path ? /^\/moments\?id=([^&#]+)/.exec(path) : null;
  if (moment && MOMENT_ID.test(moment[1])) return openMoment(moment[1]);
  const href = appPathForLink(path);
  // A comment on your club's event: "/event/<slug>?comments=1" opens the event with its comments showing.
  if (href.startsWith('/event/') && path && /[?&]comments=1(&|#|$)/.test(path)) return router.push(`${href}?comments=1` as Href);
  // Tabs are switched to, not stacked.
  if (href === '/' || href === '/tickets' || href === '/profile' || href === '/explore') router.navigate(href);
  else router.push(href as Href);
}

export type ActivitySection = { title: string; data: ActivityItem[] };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today (in India) / This week (the last 7 days) / Earlier. Lists stay newest first. */
export function groupActivity(items: ActivityItem[], now: number): ActivitySection[] {
  const today = formatEventDay(new Date(now));
  const sections: ActivitySection[] = [
    { title: 'Today', data: [] },
    { title: 'This week', data: [] },
    { title: 'Earlier', data: [] },
  ];
  for (const item of items) {
    const at = new Date(item.created_at);
    const ago = now - at.getTime();
    if (ago < DAY_MS && formatEventDay(at) === today) sections[0].data.push(item);
    else if (ago < 7 * DAY_MS) sections[1].data.push(item);
    else sections[2].data.push(item);
  }
  return sections.filter((s) => s.data.length > 0);
}
