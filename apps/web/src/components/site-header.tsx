import Link from "next/link";
import { OpenAppButton } from "./open-app";

/**
 * The top bar (DECISIONS.md D24). Laptops: the wordmark and the main links (Explore, Tickets,
 * For organizers, Account, which asks you to log in first). Phones: the wordmark and "Open app",
 * like the app's own top bar; the main links are the bottom tabs there.
 */
export function SiteHeader({ action = "login" }: { action?: "login" | "none" }) {
  return (
    <header className="top">
      <div className="wrap">
        <Link href="/" className="wordmark" aria-label="Nikl home">
          Nikl
        </Link>
        <span className="grow" />
        <nav className="top-nav" aria-label="Main">
          <Link href="/explore" className="nav-link">
            Explore
          </Link>
          <Link href="/tickets" className="nav-link">
            Tickets
          </Link>
          {action === "login" && (
            <Link href="/organizer" className="nav-link">
              For organizers
            </Link>
          )}
          {action === "login" && (
            <Link href="/account" className="btn dark">
              Account
            </Link>
          )}
        </nav>
        {action === "login" && <OpenAppButton />}
      </div>
    </header>
  );
}
