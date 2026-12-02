import Link from "next/link";
import type { NiklClient } from "@nikl/supabase";
import { formatEventWhen, formatPaise } from "@nikl/utils";
import { Pill } from "@/components/organizer-ui";

type MoneyRow = {
  occurrence_id: string;
  event_id: string;
  event_title: string;
  starts_at: string;
  occurrence_status: string;
  bookings: number;
  tickets: number;
  checked_in: number;
  sales_paise: number;
  fees_paise: number;
  refunded_paise: number;
  payout_state: "cancelled" | "upcoming" | "holding" | "ready";
  payout_after: string;
};

const STATE: Record<MoneyRow["payout_state"], { label: string; tone: "muted" | "warn" | "good" | "bad" }> = {
  upcoming: { label: "Upcoming", tone: "muted" },
  holding: { label: "Paid out after 24 h", tone: "warn" },
  ready: { label: "Ready to pay out", tone: "good" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

/**
 * What the club earned per date (DECISIONS.md P31). Sales are ticket prices after promo codes; the 4%
 * booking fee is paid by guests and goes to Nikl. Each date's money is paid out 24 hours after it ends,
 * through Razorpay Route once the club's payout account is set up (needs the company's live account).
 */
export async function MoneyPanel({ supabase, clubId }: { supabase: NiklClient; clubId: string }) {
  const [{ data, error }, { data: payout }] = await Promise.all([
    supabase.rpc("club_money", { p_club_id: clubId }),
    supabase.from("club_payout_settings").select("razorpay_account_id, bank_last4").eq("club_id", clubId).maybeSingle(),
  ]);
  if (error) return null;
  const rows = (data ?? []) as MoneyRow[];
  const sum = (state: MoneyRow["payout_state"]) => rows.filter((r) => r.payout_state === state).reduce((s, r) => s + Number(r.sales_paise), 0);
  const refunded = rows.reduce((s, r) => s + Number(r.refunded_paise), 0);
  const shown = rows.filter((r) => r.bookings > 0 || Number(r.refunded_paise) > 0).slice(0, 12);

  return (
    <section className="panel">
      <div className="section-head">
        <h2>Money</h2>
        <span className="muted small">
          {payout?.razorpay_account_id
            ? `Payouts to the bank account ending ${payout.bank_last4 ?? "····"}`
            : "Payout account: not set up yet"}
        </span>
      </div>
      <dl className="money-totals">
        <div>
          <dt>Upcoming dates</dt>
          <dd>{formatPaise(sum("upcoming"), { zeroAsFree: false })}</dd>
        </div>
        <div>
          <dt>Paid out after 24 h</dt>
          <dd>{formatPaise(sum("holding"), { zeroAsFree: false })}</dd>
        </div>
        <div>
          <dt>Ready to pay out</dt>
          <dd>{formatPaise(sum("ready"), { zeroAsFree: false })}</dd>
        </div>
        <div>
          <dt>Refunded</dt>
          <dd>{formatPaise(refunded, { zeroAsFree: false })}</dd>
        </div>
      </dl>
      {shown.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          No paid bookings yet. Sales show here per date as people book.
        </p>
      ) : (
        <ul className="date-list">
          {shown.map((r) => {
            const s = STATE[r.payout_state];
            return (
              <li key={r.occurrence_id}>
                <div className="date-main">
                  <Link href={`/organizer/events/${r.event_id}/guests/${r.occurrence_id}`} style={{ fontWeight: 700, textDecoration: "none" }}>
                    {r.event_title}
                  </Link>
                  <span className="muted small">
                    {formatEventWhen(r.starts_at)} · {r.tickets} ticket{r.tickets === 1 ? "" : "s"}
                    {r.checked_in > 0 ? ` · ${r.checked_in} checked in` : ""}
                    {Number(r.refunded_paise) > 0 ? ` · ${formatPaise(Number(r.refunded_paise), { zeroAsFree: false })} refunded` : ""}
                  </span>
                </div>
                <span className="date-side">
                  <strong>{formatPaise(Number(r.sales_paise), { zeroAsFree: false })}</strong>
                  <Pill tone={s.tone}>{s.label}</Pill>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint" style={{ margin: 0 }}>
        Sales are ticket prices after promo codes. The 4% booking fee is paid by guests and goes to Nikl. Each date&apos;s money is
        paid to your bank 24 hours after it ends, through Razorpay, once your payout account is set up (Nikl does this with you).
      </p>
    </section>
  );
}
