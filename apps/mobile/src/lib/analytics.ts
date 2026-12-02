import { useSyncExternalStore } from 'react';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { createAnalytics, newDeviceId, type AnalyticsEvent, type AnalyticsProps } from '@nikl/utils';
import { readSaved, removeSaved, writeSaved } from './offline';
import { supabase } from './supabase';

/**
 * Anonymous product analytics (DECISIONS.md T36) and event view counts (T37).
 *
 * The phone gets a random id (not the person, never linked to the account). Events carry only ids,
 * counts and flags. Nothing is sent without a PostHog key in apps/mobile/.env, or after the person
 * switches "Share anonymous usage data" off in Settings.
 *
 * Both keys live outside "nikl:v1:", so logging out keeps them: they belong to the phone.
 */

const DEVICE_KEY = 'nikl:device';
const OFF_KEY = 'nikl:analytics:off';
/** The shape record_event_view accepts. */
const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;

let deviceId: string | null = null;

/** This phone's random id, made the first time it's needed and kept from then on. */
export function getDeviceId(): string {
  if (deviceId) return deviceId;
  const saved = readSaved<string>(DEVICE_KEY);
  if (typeof saved === 'string' && DEVICE_ID.test(saved)) {
    deviceId = saved;
  } else {
    deviceId = newDeviceId();
    writeSaved(DEVICE_KEY, deviceId);
  }
  return deviceId;
}

// ---------------------------------------------------------------------------------------------
// The "Share anonymous usage data" switch (on unless the person turned it off on this phone)
// ---------------------------------------------------------------------------------------------

let off = readSaved<boolean>(OFF_KEY) === true;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isOn = () => !off;

export function setAnalyticsOn(on: boolean) {
  off = !on;
  if (off) writeSaved(OFF_KEY, true);
  else removeSaved(OFF_KEY);
  listeners.forEach((listener) => listener());
}

/** Whether this phone shares anonymous usage data. */
export function useAnalyticsOn(): boolean {
  return useSyncExternalStore(subscribe, isOn, isOn);
}

// ---------------------------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------------------------

// Switching analytics off also drops events still waiting to be sent.
const guardedFetch: typeof fetch = (input, init) => (off ? Promise.reject(new Error('Analytics is off')) : fetch(input, init));

const client = createAnalytics({
  // Expo inlines EXPO_PUBLIC_* values at build time. They must be read with dot notation.
  apiKey: process.env.EXPO_PUBLIC_POSTHOG_KEY,
  host: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  deviceId: getDeviceId,
  enabled: isOn,
  platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
  appVersion: Constants.expoConfig?.version,
  fetchImpl: guardedFetch,
});

/** True when this build has a PostHog key (whether or not the person switched analytics off). */
export const analyticsConfigured = client.configured;

/** Records one event. Pass only ids, counts and flags; never names, numbers or anything typed. */
export function track(event: AnalyticsEvent, props?: AnalyticsProps) {
  try {
    client.track(event, props);
  } catch {
    // Analytics never gets in the way.
  }
}

// Send what's waiting when the app goes to the background (it may not come back).
AppState.addEventListener('change', (state) => {
  if (state !== 'active') void client.flush();
});

let opened = false;

/** "app_opened", once per launch. */
export function trackAppOpened() {
  if (opened) return;
  opened = true;
  track('app_opened');
}

/** How long a search was, in rough groups (the words themselves are never sent). */
export function searchLengthBucket(query: string): string {
  const n = query.trim().length;
  if (n <= 2) return '1-2';
  if (n <= 5) return '3-5';
  if (n <= 10) return '6-10';
  return '11+';
}

/**
 * Counts a view of an event for its club (one per phone per day, done by the database). Uses the
 * random phone id, not the person. Fire and forget. Not counted when the person switched usage data
 * off (DECISIONS.md T37, the same as the website).
 */
export function recordEventView(eventId: string) {
  if (!supabase || off) return;
  try {
    supabase.rpc('record_event_view', { p_event_id: eventId, p_viewer: getDeviceId(), p_source: 'app' }).then(
      () => {},
      () => {},
    );
  } catch {
    // A missed view count is fine.
  }
}
