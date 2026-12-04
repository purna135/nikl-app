import { useEffect } from 'react';
import { isRunningInExpoGo } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import type * as ExpoNotifications from 'expo-notifications';
import { palette } from '@nikl/tokens';
import { notifyActivityChanged, openAppPath } from './activity';
import { invalidate } from './focus-data';
import { readSaved, removeSaved, writeSaved } from './offline';
import { supabase } from './supabase';
import { showDialog } from './dialog';

/**
 * Push notifications (reminders, a spot opening up, refunds…), through Expo's push service.
 *
 * Expo Go can't receive them, so there this module does nothing: it never loads expo-notifications
 * (which warns in Expo Go), never asks for permission and never fetches a token. Activity still works.
 * In the Nikl app build it asks only at sensible moments (turning push on in Settings, or once after
 * your first booking), and sends this phone's token to Nikl for whoever is logged in.
 */

type Notifications = typeof ExpoNotifications;

/**
 * Expo's own check (the one expo-notifications uses before it throws on Android). The older
 * `executionEnvironment` signal alone missed Expo Go on SDK 58, so push setup ran there.
 */
export const inExpoGo = isRunningInExpoGo() || Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** True in development and store builds on a phone; false in Expo Go and on the web. */
export const pushAvailable = !inExpoGo && (Platform.OS === 'android' || Platform.OS === 'ios');

/** Saved per phone, not per person, so they stay after logging out. */
const TOKEN_KEY = 'nikl:push:token';
const ASKED_KEY = 'nikl:push:asked';

/** The channel the server sends to (`channelId: 'default'`). */
const CHANNEL_ID = 'default';

let loaded: Promise<Notifications | null> | null = null;

/** expo-notifications, loaded only when push can work here. */
function notifications(): Promise<Notifications | null> {
  if (!pushAvailable) return Promise.resolve(null);
  loaded ??= import('expo-notifications').then(
    (module) => module,
    () => null,
  );
  return loaded;
}

/**
 * What this phone allows: `granted`; `ask` (we can show the phone's question); `blocked` (only the
 * phone's settings can turn it on); `unavailable` (Expo Go, the web, or something went wrong).
 */
export type PushPermission = 'granted' | 'ask' | 'blocked' | 'unavailable';

function permissionOf(N: Notifications, status: ExpoNotifications.NotificationPermissionsStatus): PushPermission {
  const ios = status.ios?.status;
  if (status.granted || ios === N.IosAuthorizationStatus.PROVISIONAL || ios === N.IosAuthorizationStatus.EPHEMERAL) return 'granted';
  return status.canAskAgain ? 'ask' : 'blocked';
}

export async function getPushPermission(): Promise<PushPermission> {
  const N = await notifications();
  if (!N) return 'unavailable';
  try {
    return permissionOf(N, await N.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

let channel: Promise<void> | null = null;

/** Android needs the channel before it shows the permission question or gives a token. */
function ensureChannel(N: Notifications): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channel ??= N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders and updates',
    importance: N.AndroidImportance.HIGH,
    lightColor: palette.light.accent,
  }).then(
    () => undefined,
    () => {
      channel = null;
    },
  );
  return channel;
}

const TOKEN_SHAPE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/;

/** This app's Expo push token (needs the EAS project id from app.json and a connection). */
async function expoToken(N: Notifications): Promise<string | null> {
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== 'string' || !projectId) return null;
  const { data } = await N.getExpoPushTokenAsync({ projectId });
  return TOKEN_SHAPE.test(data) ? data : null;
}

/**
 * Sends this phone's token to Nikl for whoever is logged in, if the phone already allows
 * notifications. Never asks. Runs on app start, on login and when the token changes.
 */
export async function registerPushIfAllowed(): Promise<void> {
  const N = await notifications();
  if (!N || !supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await ensureChannel(N);
    if (permissionOf(N, await N.getPermissionsAsync()) !== 'granted') return;
    const token = await expoToken(N);
    if (!token) return;
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    if (!error) writeSaved(TOKEN_KEY, token);
  } catch {
    // Offline or no push credentials yet: try again on the next start or login.
  }
}

/** Settings → "Turn on notifications": shows the phone's question if it still can, then registers. */
export async function turnOnPush(): Promise<PushPermission> {
  const N = await notifications();
  if (!N) return 'unavailable';
  try {
    await ensureChannel(N);
    let state = permissionOf(N, await N.getPermissionsAsync());
    if (state === 'ask') {
      writeSaved(ASKED_KEY, new Date().toISOString());
      state = permissionOf(N, await N.requestPermissionsAsync());
    }
    if (state === 'granted') await registerPushIfAllowed();
    return state;
  } catch {
    return 'unavailable';
  }
}

/**
 * After a booking: once per phone, offer reminders for it. Asks first in the app, so "Not now"
 * doesn't use up the phone's own question. Never asks again after that.
 */
export async function askForPushAfterBooking(): Promise<void> {
  if (!pushAvailable || readSaved<string>(ASKED_KEY)) return;
  const state = await getPushPermission();
  if (state === 'granted') {
    void registerPushIfAllowed();
    return;
  }
  if (state !== 'ask') return;
  writeSaved(ASKED_KEY, new Date().toISOString());
  showDialog('Get a reminder before you go?', 'Nikl can remind you the day before and 2 hours before it starts, and tell you if anything changes.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Turn on', onPress: () => void turnOnPush() },
  ]);
}

/** Clears the number on the app icon (after reading Activity). */
export function clearAppBadge() {
  notifications()
    .then((N) => N?.setBadgeCountAsync(0))
    .catch(() => {});
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Stops pushes for the logged-in person on this phone. Gives up after a few seconds (offline); then
 * the phone stops taking pushes itself, so the old account's messages can't reach the next person.
 * The next login registers the phone again.
 */
async function unregisterPush(): Promise<void> {
  if (!pushAvailable || !supabase) return;
  const client = supabase;
  let removed = false;
  const work = (async () => {
    let token = readSaved<string>(TOKEN_KEY);
    const N = await notifications();
    if (!token && N && permissionOf(N, await N.getPermissionsAsync()) === 'granted') token = await expoToken(N);
    if (N) await N.setBadgeCountAsync(0).catch(() => false);
    if (!token) {
      removed = true;
      return;
    }
    const { error } = await client.rpc('unregister_push_token', { p_token: token });
    if (!error) {
      removeSaved(TOKEN_KEY);
      removed = true;
    }
  })().catch(() => {});
  await Promise.race([work, wait(5000)]);
  if (!removed) {
    const N = await notifications();
    await N?.unregisterForNotificationsAsync().catch(() => undefined);
  }
}

/**
 * Logs out. This phone's push token is removed from the account first, while we're still logged in.
 * After the account was deleted (`accountDeleted`), the login is already gone on the server: nothing
 * here may stop this phone from logging out, so it only forgets the login on this phone.
 */
export async function logOut(options?: { accountDeleted?: boolean }): Promise<void> {
  if (!supabase) return;
  if (options?.accountDeleted) {
    await unregisterPush().catch(() => {});
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    return;
  }
  await unregisterPush();
  await supabase.auth.signOut();
}

/** Notifications already opened (a tap is reported again after a reload). */
const opened = new Set<string>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function openNotification(N: Notifications, response: ExpoNotifications.NotificationResponse) {
  const request = response.notification.request;
  if (opened.has(request.identifier)) return;
  opened.add(request.identifier);
  try {
    N.clearLastNotificationResponse();
  } catch {
    // Older phones: the tap is still only handled once (above).
  }
  if (response.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return;

  const data: Record<string, unknown> = request.content.data ?? {};
  const id = typeof data.id === 'string' && UUID.test(data.id) ? data.id : null;
  if (id && supabase) {
    supabase.rpc('mark_activity_read', { p_ids: [id] }).then(
      () => notifyActivityChanged(),
      () => {},
    );
  }
  invalidate('activity:', 'unread:');
  openAppPath(typeof data.path === 'string' ? data.path : null);
}

/**
 * For the root layout. In the Nikl app build: shows notifications as a banner while the app is
 * open, opens the right screen when one is tapped (also one that started the app), and sends the
 * token again whenever someone logs in. Does nothing in Expo Go.
 */
export function usePushNotifications(userId: string | null) {
  useEffect(() => {
    if (!pushAvailable) return;
    let active = true;
    const subscriptions: { remove: () => void }[] = [];
    notifications().then((N) => {
      if (!N || !active) return;
      N.setNotificationHandler({
        // Android only shows the banner when it may also play the sound.
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: Platform.OS === 'android', shouldSetBadge: true }),
      });
      void ensureChannel(N);
      subscriptions.push(
        N.addNotificationReceivedListener(() => {
          invalidate('activity:', 'unread:');
          notifyActivityChanged();
        }),
        N.addNotificationResponseReceivedListener((response) => openNotification(N, response)),
        N.addPushTokenListener(() => void registerPushIfAllowed()),
      );
      // A tap that opened the app happened before we were listening.
      const last = N.getLastNotificationResponse();
      if (last) openNotification(N, last);
    });
    return () => {
      active = false;
      subscriptions.forEach((s) => s.remove());
    };
  }, []);

  useEffect(() => {
    if (userId) void registerPushIfAllowed();
  }, [userId]);
}
