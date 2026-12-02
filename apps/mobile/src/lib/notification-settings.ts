import { friendlyMessage, OFFLINE } from './social';
import { supabase } from './supabase';

/** The push switches. A switch the person never touched is on. */
export const PUSH_SWITCHES = ['reminders', 'friends_going', 'new_events', 'follows', 'likes'] as const;
export type PushSwitch = (typeof PUSH_SWITCHES)[number];

export type NotificationSettings = { prefs: Record<PushSwitch, boolean>; shareGoing: boolean };

/** Throws on failure (for useFocusData). */
export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const prefs = Object.fromEntries(PUSH_SWITCHES.map((key) => [key, true])) as Record<PushSwitch, boolean>;
  if (!supabase) return { prefs, shareGoing: true };
  const { data, error } = await supabase.rpc('my_notification_settings');
  if (error) throw error;
  const row = data?.[0];
  const saved = row?.prefs && typeof row.prefs === 'object' && !Array.isArray(row.prefs) ? row.prefs : {};
  for (const key of PUSH_SWITCHES) {
    if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
  }
  return { prefs, shareGoing: row?.share_going ?? true };
}

/** Saves one switch. Returns a message to show when it didn't work, else null. */
export async function saveNotificationSetting(change: { key: PushSwitch; on: boolean } | { shareGoing: boolean }): Promise<string | null> {
  if (!supabase) return OFFLINE;
  try {
    const { error } = await supabase.rpc(
      'set_notification_settings',
      'key' in change ? { p_prefs: { [change.key]: change.on } } : { p_prefs: {}, p_share_going: change.shareGoing },
    );
    return error ? friendlyMessage(error) : null;
  } catch {
    return OFFLINE;
  }
}
