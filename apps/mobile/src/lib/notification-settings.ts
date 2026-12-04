import { useCallback, useState } from 'react';
import { useAuth } from './auth';
import { useFocusData } from './focus-data';
import { friendlyMessage, OFFLINE } from './social';
import { supabase } from './supabase';
import { showDialog } from './dialog';

/** The push switches. A switch the person never touched is on. */
const PUSH_SWITCHES = ['reminders', 'friends_going', 'new_events', 'follows', 'likes'] as const;
export type PushSwitch = (typeof PUSH_SWITCHES)[number];

export type NotificationSettings = { prefs: Record<PushSwitch, boolean>; shareGoing: boolean; discoverable: boolean };

/** Throws on failure (for useFocusData). */
async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const prefs = Object.fromEntries(PUSH_SWITCHES.map((key) => [key, true])) as Record<PushSwitch, boolean>;
  if (!supabase) return { prefs, shareGoing: true, discoverable: true };
  const { data, error } = await supabase.rpc('my_notification_settings');
  if (error) throw error;
  const row = data?.[0];
  const saved = row?.prefs && typeof row.prefs === 'object' && !Array.isArray(row.prefs) ? row.prefs : {};
  for (const key of PUSH_SWITCHES) {
    if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
  }
  return { prefs, shareGoing: row?.share_going ?? true, discoverable: row?.discoverable ?? true };
}

/** Saves one switch. Returns a message to show when it didn't work, else null. */
async function saveNotificationSetting(change: { key: PushSwitch; on: boolean } | { shareGoing: boolean } | { discoverable: boolean }): Promise<string | null> {
  if (!supabase) return OFFLINE;
  try {
    const { error } = await supabase.rpc(
      'set_notification_settings',
      'key' in change
        ? { p_prefs: { [change.key]: change.on } }
        : 'shareGoing' in change
          ? { p_prefs: {}, p_share_going: change.shareGoing }
          : { p_prefs: {}, p_discoverable: change.discoverable },
    );
    return error ? friendlyMessage(error) : null;
  } catch {
    return OFFLINE;
  }
}

type SettingKey = PushSwitch | 'shareGoing' | 'discoverable';

/**
 * Your saved notification and privacy settings, for the Notifications and Privacy screens.
 * `value(key)` includes switches flipped on this screen (shown straight away while they save);
 * a switch that couldn't be saved flips back and says why.
 */
export function useNotificationSettings() {
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchNotificationSettings(), []);
  const settings = useFocusData(supabase && userId ? `notify-settings:${userId}` : null, load);
  const [changes, setChanges] = useState<Partial<Record<SettingKey, boolean>>>({});

  const flip = async (key: SettingKey, on: boolean) => {
    setChanges((c) => ({ ...c, [key]: on }));
    const problem = await saveNotificationSetting(key === 'shareGoing' ? { shareGoing: on } : key === 'discoverable' ? { discoverable: on } : { key, on });
    if (problem) {
      setChanges((c) => {
        const next = { ...c };
        delete next[key];
        return next;
      });
      showDialog('Couldn’t save that', problem);
    }
  };

  const saved = settings.data;
  const value = (key: SettingKey): boolean =>
    changes[key] ?? (saved ? (key === 'shareGoing' ? saved.shareGoing : key === 'discoverable' ? saved.discoverable : saved.prefs[key]) : true);

  return {
    authLoading,
    userId,
    loading: authLoading || settings.loading,
    loaded: saved !== null,
    refresh: settings.refresh,
    value,
    flip,
  };
}
