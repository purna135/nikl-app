import Link from "next/link";

/** Links every visitor (and Google Play) needs to find: privacy, terms, refunds, deleting an account. */
export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <span>Nikl · Made in Bhubaneswar</span>
        <nav aria-label="About Nikl" className="footer-links">
          <Link href="/organizer">For organizers</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/refund-policy">Refunds</Link>
          <Link href="/account/delete">Delete your account</Link>
        </nav>
      </div>
    </footer>
  );
}
