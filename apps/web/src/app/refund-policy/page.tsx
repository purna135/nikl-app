import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceContact, LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Refund policy" };

/** Refund policy (DECISIONS.md P31, P43). Matches what the database does: refund_booking, the cancel triggers, payment_captured. */
export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund policy" intro="When you get your money back for a Nikl ticket, and how.">
      <h2>Free events</h2>
      <p>
        Can&apos;t make it? Cancel your RSVP from <Link href="/tickets">your tickets</Link> before the event starts, so someone
        on the waitlist gets your spot.
      </p>

      <h2>Paid events</h2>
      <ul>
        <li>
          <strong>The club cancels a date:</strong> you get everything back, booking fee included, automatically.
        </li>
        <li>
          <strong>You can&apos;t go:</strong> each event shows the club&apos;s own refund policy. Ask the club; when they refund
          you, it&apos;s the full amount, booking fee included.
        </li>
        <li>
          <strong>Your payment went through too late</strong> (after your held spot ran out, or the date was cancelled): you get
          everything back automatically.
        </li>
        <li>
          <strong>You were charged twice</strong> or something else looks wrong: write to us (below) and we&apos;ll sort it out.
        </li>
      </ul>

      <h2>How long it takes</h2>
      <p>
        Refunds go back to the way you paid (your UPI app, card or bank) and usually reach you within 5–7 working days. Your
        tickets show &ldquo;Refunded&rdquo; once it&apos;s on its way.
      </p>

      <h2>Problems</h2>
      <p>If a club doesn&apos;t answer or you disagree with their decision, write to us and we&apos;ll step in.</p>
      <GrievanceContact />
    </LegalPage>
  );
}
