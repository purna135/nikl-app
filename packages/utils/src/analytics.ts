/**
 * Product analytics (DECISIONS.md T36): a few named events sent to PostHog's batch API, shared by the
 * website and the app. Anonymous by design: the id is a random one made by the browser or phone,
 * events don't build person profiles, and properties are short ids, numbers and flags only, never
 * names, phone numbers or anything typed. Without a PostHog key (or when the person switched it
 * off) nothing is sent.
 */

/** Every event Nikl records. Add new ones here, so both apps use the same names. */
export const ANALYTICS_EVENTS = [
  'app_opened',
  'event_viewed',
  'event_saved',
  'book_started',
  'booking_confirmed',
  'waitlist_joined',
  'club_followed',
  'person_followed',
  'post_created',
  'story_shared',
  'search_used',
  'activity_opened',
  'link_shared',
  'ticket_scanned',
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];
export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

export type AnalyticsOptions = {
  /** PostHog project API key (public). Empty: analytics off. */
  apiKey: string | undefined;
  /** e.g. https://eu.i.posthog.com */
  host: string | undefined;
  /** The random device id. */
  deviceId: () => string | null;
  /** False when the person switched analytics off. */
  enabled: () => boolean;
  platform: 'web' | 'android' | 'ios';
  appVersion?: string;
  fetchImpl?: typeof fetch;
  /** Send when this many events are waiting (default 10) or after this long (default 15 s). */
  batchSize?: number;
  flushMs?: number;
};

export type Analytics = {
  track: (event: AnalyticsEvent, props?: AnalyticsProps) => void;
  flush: () => Promise<void>;
  /** True when a key is set (whether or not the person switched it off). */
  configured: boolean;
};

const KEY = /^[a-z][a-z0-9_]{0,39}$/;

/** Only short, safe properties: ids, numbers, flags and short labels. */
export function cleanProps(props: AnalyticsProps | undefined): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (!props) return out;
  for (const [key, value] of Object.entries(props)) {
    if (!KEY.test(key) || value === undefined) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 64);
    else if (typeof value === 'number') out[key] = Number.isFinite(value) ? value : null;
    else out[key] = value;
  }
  return out;
}

/** A random id for this browser or phone (not the person). */
export function newDeviceId(random: () => number = Math.random): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = 'd_';
  for (let i = 0; i < 22; i++) id += chars[Math.floor(random() * chars.length)];
  return id;
}

export function createAnalytics(options: AnalyticsOptions): Analytics {
  const host = (options.host ?? '').replace(/\/+$/, '');
  const configured = Boolean(options.apiKey && /^https:\/\/[^/]+$/.test(host));
  const doFetch = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  const batchSize = options.batchSize ?? 10;
  const flushMs = options.flushMs ?? 15000;
  let queue: { event: string; distinct_id: string; timestamp: string; properties: Record<string, unknown> }[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!configured || !doFetch || queue.length === 0) return;
    const batch = queue;
    queue = [];
    try {
      await doFetch(`${host}/batch/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: options.apiKey, batch }),
        // Lets the last events go out when the page is closing.
        keepalive: true,
      });
    } catch {
      // Dropped: analytics never retries in a loop or gets in the way.
    }
  }

  function track(event: AnalyticsEvent, props?: AnalyticsProps) {
    if (!configured || !options.enabled()) return;
    const id = options.deviceId();
    if (!id) return;
    queue.push({
      event,
      distinct_id: id,
      timestamp: new Date().toISOString(),
      properties: {
        ...cleanProps(props),
        platform: options.platform,
        ...(options.appVersion ? { app_version: options.appVersion } : {}),
        // Anonymous events: no person profiles, no IP-based location.
        $process_person_profile: false,
        $ip: null,
        $lib: 'nikl',
      },
    });
    if (queue.length > 50) queue = queue.slice(-50);
    if (queue.length >= batchSize) void flush();
    else if (!timer) timer = setTimeout(() => void flush(), flushMs);
  }

  return { track, flush, configured };
}
