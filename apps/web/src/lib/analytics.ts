import { createAnalytics, newDeviceId, type Analytics, type AnalyticsEvent, type AnalyticsProps } from "@nikl/utils";

/**
 * Anonymous product analytics in the browser (DECISIONS.md T36): a random id for this browser (not the
 * person), short ids and flags only, sent to PostHog when NEXT_PUBLIC_POSTHOG_KEY is set. People can
 * switch it off on their account page; then event views aren't counted either.
 */

const DEVICE_KEY = "nikl:device";
const OFF_KEY = "nikl:analytics:off";

export function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = newDeviceId();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export function analyticsAllowed(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return false;
  }
}

export function setAnalyticsAllowed(on: boolean) {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    // Private browsing: nothing is sent anyway.
  }
}

let client: Analytics | null = null;

function analytics(): Analytics | null {
  if (typeof window === "undefined") return null;
  if (!client) {
    client = createAnalytics({
      apiKey: process.env.NEXT_PUBLIC_POSTHOG_KEY,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      deviceId,
      enabled: analyticsAllowed,
      platform: "web",
    });
    const current = client;
    window.addEventListener("pagehide", () => void current.flush());
  }
  return client;
}

export function track(event: AnalyticsEvent, props?: AnalyticsProps) {
  analytics()?.track(event, props);
}
