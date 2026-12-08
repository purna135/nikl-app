"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The app's bottom tabs, on phones (DECISIONS.md D24): Home, Explore, Tickets and You, icons only
 * like the app. Hidden on laptops (the header has the same links), on organizer and admin pages,
 * and on screens that have their own bottom bar or are one step of a flow (an event with its Book
 * bar, booking, paying, logging in).
 */
const TABS = [
  { href: "/", label: "Home", icon: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { href: "/explore", label: "Explore", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4" },
  { href: "/tickets", label: "Tickets", icon: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zm10-2v14" },
  { href: "/account", label: "You", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" },
] as const;

const HIDDEN = ["/organizer", "/admin", "/login", "/pay", "/e/", "/account/setup", "/account/delete"];

export function TabBar() {
  const path = usePathname() ?? "/";
  if (HIDDEN.some((p) => path.startsWith(p))) return null;
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <div className="tab-spacer" aria-hidden="true" />
      <nav className="tab-bar" aria-label="Main">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={active(t.href) ? "on" : ""} aria-label={t.label} aria-current={active(t.href) ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={active(t.href) ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d={t.icon} />
            </svg>
          </Link>
        ))}
      </nav>
    </>
  );
}
