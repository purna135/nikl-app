"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/**
 * "Open in the Nikl app" for people who found Nikl on their phone's browser (DECISIONS.md D24).
 * The link opens the same screen in the app (nikl://e/<slug>, nikl://c/<handle>, …). If the
 * app isn't installed, the page stays put; when a store link is set (NEXT_PUBLIC_APP_STORE_URL),
 * it goes there instead. Phones only; the banner can be closed and stays closed.
 */
const STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL ?? "";
const DISMISS_KEY = "nikl:app-banner-closed";
const HIDDEN = ["/organizer", "/admin", "/login", "/pay", "/account/delete", "/account/deleted"];

/** The app's address for a website path: the app opens the same screen (its links.ts maps /e, /c, /u, /tickets). */
export const appLink = (path: string) => `nikl:/${path.startsWith("/") ? path : `/${path}`}`;

/** Tries the app; falls back to the store page when there is one. */
function openApp(path: string) {
  const started = Date.now();
  window.location.href = appLink(path);
  if (!STORE_URL) return;
  window.setTimeout(() => {
    // Still here and the page never went to the background: the app isn't installed.
    if (document.visibilityState === "visible" && Date.now() - started < 2500) window.location.href = STORE_URL;
  }, 1500);
}

const subscribe = (fn: () => void) => {
  window.addEventListener("storage", fn);
  return () => window.removeEventListener("storage", fn);
};
const closedNow = () => window.localStorage.getItem(DISMISS_KEY) === "1";

export function AppBanner() {
  const path = usePathname() ?? "/";
  const stored = useSyncExternalStore(subscribe, closedNow, () => true);
  const [closed, setClosed] = useState(false);
  if (stored || closed || HIDDEN.some((p) => path.startsWith(p))) return null;
  const close = () => {
    window.localStorage.setItem(DISMISS_KEY, "1");
    setClosed(true);
  };
  return (
    <div className="app-banner" role="region" aria-label="Nikl app">
      <span className="app-icon" aria-hidden="true">
        N
      </span>
      <span className="app-banner-text">
        <strong>Nikl is better in the app</strong>
        <span className="muted small">Stories, Moments and your tickets offline</span>
      </span>
      <button type="button" className="btn dark small-btn" onClick={() => openApp(path)}>
        Open
      </button>
      <button type="button" className="app-banner-close" onClick={close} aria-label="Close">
        ×
      </button>
    </div>
  );
}

/** The header's small "Open app" button on phones. */
export function OpenAppButton() {
  const path = usePathname() ?? "/";
  return (
    <button type="button" className="btn small-btn open-app" onClick={() => openApp(path)}>
      Open app
    </button>
  );
}
