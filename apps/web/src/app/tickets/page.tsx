import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatEventTime, formatEventWhen, formatPaise } from "@nikl/utils";
import { requireUser } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { PosterArt } from "@/components/event-card";
import { TicketQr } from "@/components/ticket-qr";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { cancelRsvpAction } from "./actions";

export const metadata: Metadata = { title: "Your tickets", robots: { index: false, follow: false } };

type Search = { booked?: string; cancelled?: string; error?: string };

export default function TicketsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <SiteHeader action="none" />
      <main className="wrap dash narrow-page">
        <h1>Your tickets</h1>
        <Suspense fallback={<div className="skeleton" style={{ height: 240, marginTop: 16 }} />}>
          <Tickets searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

type Ticket = { code: string; admits: number; status: "valid" | "used" | "void"; tier: string | null; checked_in_at: string | null };

type Row = {
  booking_id: string;
  status: string;
  event_slug: string;
  event_title: string;
  poster_url: string | null;
  category: string;
  club_name: string;
  occurrence_id: string;
  occurrence_status: string;
  starts_at: string;
  ends_at: string | null;
  venue_name: string | null;
  area: string | null;
  total_paise: number;
  hold_expires_at: string | null;
  pay_token: string | null;
  items: { name: string; qty: number }[];
  tickets: Ticket[];
  refund_status: "pending" | "processed" | "failed" | null;
  refund_paise: number;
  cancel_reason: string | null;
};

const ENDED = ["cancelled", "refunded", "late_paid"];

/** Splits bookings into in progress / upcoming / cancelled / past. Runs per request, after the login check. */
function sortOut(rows: Row[]) {
  const now = Date.now();
  const over = (r: Row) => new Date(r.ends_at ?? new Date(r.starts_at).getTime() + 2 * 3_600_000).getTime() <= now;
  const off = (r: Row) => ENDED.includes(r.status) || r.occurrence_status === "cancelled";
  return {
    pending: rows.filter((r) => r.pay_token),
    upcoming: rows.filter((r) => !r.pay_token && !off(r) && !over(r)),
    cancelled: rows.filter((r) => !r.pay_token && off(r)).reverse(),
    past: rows.filter((r) => !r.pay_token && !off(r) && over(r)).reverse(),
    canCancel: (r: Row) => r.status === "confirmed" && r.total_paise === 0 && new Date(r.starts_at).getTime() > now,
  };
}

const STATUS: Record<string, string> = {
  confirmed: "Confirmed",
  checked_in: "Checked in",
  cancel_requested: "Cancellation requested",
};

/** What happened to the money (or the RSVP) of a booking that's off. */
function refundLine(r: Row): string {
  const amount = formatPaise(r.refund_paise || r.total_paise, { zeroAsFree: false });
  const why =
    r.status === "late_paid"
      ? "You paid after your hold ran out and the seats were gone. "
      : r.occurrence_status === "cancelled"
        ? "This date was cancelled. "
        : !r.cancel_reason || r.cancel_reason === "Cancelled by the guest"
          ? ""
          : r.cancel_reason === "Refunded by the club"
            ? "The club cancelled your booking. "
            : `The club cancelled your booking: ${r.cancel_reason.replace(/\.$/, "")}. `;
  if (r.total_paise === 0) return `${why}Your RSVP is cancelled.`;
  if (r.refund_status === "processed") return `${why}Refunded ${amount}. It can take 5–7 working days to show in your account.`;
  if (r.refund_status === "failed") return `${why}Your refund of ${amount} is delayed. We're on it.`;
  if (r.refund_status === "pending") return `${why}A full refund of ${amount} is on its way (5–7 working days).`;
  return `${why}Contact the club about your booking.`;
}

async function Tickets({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ booked, cancelled: justCancelled, error: problem }, { supabase }] = await Promise.all([searchParams, requireUser("/tickets")]);
  const { data, error } = await supabase.rpc("my_bookings");
  if (error) return <p className="notice notice-bad">We couldn&apos;t load your tickets. Refresh to try again.</p>;
  const { pending, upcoming, cancelled, past, canCancel } = sortOut((data ?? []) as unknown as Row[]);

  return (
    <div className="stack" style={{ marginTop: 16 }}>
      {booked && (
        <p className="notice notice-good" role="status">
          You&apos;re going! Your ticket is below.
        </p>
      )}
      {justCancelled && (
        <p className="notice notice-good" role="status">
          RSVP cancelled. Thanks for freeing up the spot.
        </p>
      )}
      {problem && (
        <p className="notice notice-bad" role="alert">
          {problem.slice(0, 200)}
        </p>
      )}

      {pending.length > 0 && (
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Waiting for payment</h2>
          <ul className="ticket-list">
            {pending.map((r) => (
              <li key={r.booking_id} className="ticket">
                <EventLine row={r} />
                <div className="actions-row">
                  <Link href={`/pay/${r.pay_token}`} className="btn primary">
                    Finish paying {formatPaise(r.total_paise, { zeroAsFree: false })}
                  </Link>
                  <span className="muted small">Seats held until {formatEventTime(r.hold_expires_at!)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="stack" style={{ gap: 10 }}>
        <h2 style={{ fontSize: 18 }}>Upcoming</h2>
        {upcoming.length === 0 ? (
          <div className="empty">
            <p>No upcoming plans yet.</p>
            <Link href="/explore" className="link">
              Find something to do
            </Link>
          </div>
        ) : (
          <ul className="ticket-list">
            {upcoming.map((r) => (
              <li key={r.booking_id} className="ticket">
                <EventLine row={r} />
                <ul className="qr-list" aria-label="Your tickets">
                  {r.tickets
                    .filter((t) => t.status !== "void")
                    .map((t) => (
                      <li key={t.code} className={`qr-ticket${t.status === "used" ? " is-used" : ""}`}>
                        <TicketQr occurrenceId={r.occurrence_id} code={t.code} />
                        <span className="ticket-code">{t.code}</span>
                        <span className="muted small">
                          {t.tier ?? "Ticket"}
                          {t.admits > 1 ? ` · admits ${t.admits}` : ""}
                        </span>
                        {t.status === "used" && (
                          <span className="small" style={{ color: "var(--good)", fontWeight: 600 }}>
                            Checked in{t.checked_in_at ? ` at ${formatEventTime(t.checked_in_at)}` : ""}
                          </span>
                        )}
                      </li>
                    ))}
                </ul>
                <div className="actions-row">
                  <span className="hint">Show the QR code at the entry. Turn your screen brightness up.</span>
                  {canCancel(r) && (
                    <form action={cancelRsvpAction}>
                      <input type="hidden" name="bookingId" value={r.booking_id} />
                      <ConfirmSubmit className="link danger-link" message={`Cancel your RSVP for ${r.event_title}? Your spot goes to someone else.`}>
                        Cancel RSVP
                      </ConfirmSubmit>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {cancelled.length > 0 && (
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Cancelled and refunded</h2>
          <ul className="ticket-list">
            {cancelled.map((r) => (
              <li key={r.booking_id} className="ticket is-off">
                <EventLine row={r} />
                <p className={`notice ${r.refund_status === "failed" ? "notice-warn" : "notice-muted"}`} style={{ margin: 0 }}>
                  {refundLine(r)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {past.length > 0 && (
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Past</h2>
          <ul className="ticket-list">
            {past.map((r) => (
              <li key={r.booking_id} className="ticket">
                <EventLine row={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function EventLine({ row }: { row: Row }) {
  return (
    <div className="pay-event">
      <PosterArt url={row.poster_url} category={row.category} className="pay-poster" />
      <div>
        <Link href={`/e/${row.event_slug}`} style={{ fontWeight: 700, textDecoration: "none" }}>
          {row.event_title}
        </Link>
        <span className="muted small">
          {formatEventWhen(row.starts_at)}
          {row.venue_name ? ` · ${row.venue_name}` : ""}
        </span>
        <span className="muted small">
          {row.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}
          {STATUS[row.status] ? ` · ${STATUS[row.status]}` : ""}
        </span>
      </div>
    </div>
  );
}
