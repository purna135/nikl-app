import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatEventTime, formatEventWhen, formatPaise, formatTimeAgo } from "@nikl/utils";
import { requireUser } from "@/lib/auth";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { DashSkeleton, OrganizerHeader, Pill } from "@/components/organizer-ui";
import { checkInTicketAction, refundBookingAction, undoCheckInAction } from "../../../../actions";
import { DeskCheckIn } from "./desk-check-in";
import { MessageForm } from "./message-form";

export const metadata: Metadata = { title: "Guest list", robots: { index: false, follow: false } };

type Props = {
  params: Promise<{ id: string; occurrenceId: string }>;
  searchParams: Promise<{ q?: string; error?: string; done?: string }>;
};

export default function GuestsPage({ params, searchParams }: Props) {
  return (
    <>
      <OrganizerHeader />
      <main className="wrap dash narrow-page">
        <Suspense fallback={<DashSkeleton />}>
          <Guests params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

type GuestRow = {
  ticket_id: string;
  ticket_code: string;
  admits: number;
  ticket_status: string;
  tier_name: string | null;
  checked_in_at: string | null;
  checked_in_by_name: string | null;
  booking_id: string;
  booking_status: string;
  guest_id: string;
  guest_name: string | null;
  guest_username: string | null;
  total_paise: number | null;
  booked_at: string;
};

/** One booking per row, its tickets inside. */
function byBooking(rows: GuestRow[]) {
  const groups = new Map<string, { first: GuestRow; tickets: GuestRow[] }>();
  for (const r of rows) {
    const g = groups.get(r.booking_id);
    if (g) g.tickets.push(r);
    else groups.set(r.booking_id, { first: r, tickets: [r] });
  }
  return [...groups.values()];
}

/** Has this date started? Runs per request, after the login check. */
const started = (iso: string) => new Date(iso).getTime() <= Date.now();

const UUID = /^[0-9a-f-]{36}$/i;

async function Guests({ params, searchParams }: Props) {
  const [{ id, occurrenceId }, { q, error, done }] = await Promise.all([params, searchParams]);
  if (!UUID.test(id) || !UUID.test(occurrenceId)) notFound();
  const { supabase, user } = await requireUser(`/organizer/events/${id}/guests/${occurrenceId}`);

  const { data: occ } = await supabase
    .from("event_occurrences")
    .select("id, starts_at, status, event_id, events(id, title, club_id)")
    .eq("id", occurrenceId)
    .eq("event_id", id)
    .maybeSingle();
  if (!occ?.events) notFound();

  const [{ data: rows, error: listError }, { data: membership }, { data: waitlist }, { data: messages }] = await Promise.all([
    supabase.rpc("guest_list", { p_occurrence_id: occurrenceId }),
    supabase.from("club_members").select("role").eq("club_id", occ.events.club_id).eq("user_id", user.id).eq("status", "active").maybeSingle(),
    supabase.rpc("waitlist_for_date", { p_occurrence_id: occurrenceId }),
    supabase.rpc("date_messages", { p_occurrence_id: occurrenceId }),
  ]);
  const waiting = waitlist?.length ?? 0;
  const back = (
    <Link href={`/organizer/events/${id}`} className="back-link">
      ← {occ.events.title}
    </Link>
  );
  if (listError) {
    return (
      <div className="stack">
        {back}
        <p className="notice notice-bad">Only the club&apos;s organizers can see the guest list.</p>
      </div>
    );
  }
  const canRefund = membership?.role === "owner" || membership?.role === "admin";
  const all = (rows ?? []) as GuestRow[];
  const live = all.filter((r) => r.ticket_status !== "void");
  const used = live.filter((r) => r.ticket_status === "used");
  const people = (list: GuestRow[]) => list.reduce((s, r) => s + r.admits, 0);
  // Who a message reaches: each person with a booking that still stands, once.
  const messaged = new Set(all.filter((r) => r.booking_status === "confirmed" || r.booking_status === "checked_in").map((r) => r.guest_id)).size;

  const needle = (q ?? "").trim().toLowerCase().slice(0, 60);
  const shown = needle
    ? all.filter((r) =>
        [r.guest_name, r.guest_username, r.ticket_code].some((v) => (v ?? "").toLowerCase().includes(needle)),
      )
    : all;
  const groups = byBooking(shown);
  const isStarted = started(occ.starts_at);

  return (
    <div className="stack">
      {back}
      <section className="panel">
        <div className="club-title">
          <div>
            <h1>Guest list</h1>
            <p className="muted">
              {occ.events.title} · {formatEventWhen(occ.starts_at)}
            </p>
          </div>
          {occ.status === "cancelled" ? <Pill tone="bad">Cancelled</Pill> : <Pill tone="good">{`${used.length} of ${live.length} in`}</Pill>}
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {live.length} ticket{live.length === 1 ? "" : "s"} · {people(live)} {people(live) === 1 ? "person" : "people"} · {people(used)} checked in
          {waiting > 0 ? ` · ${waiting} on the waitlist` : ""}
        </p>
        {error && (
          <p className="notice notice-bad" role="alert">
            {error.slice(0, 200)}
          </p>
        )}
        {done && (
          <p className="notice notice-good" role="status">
            {done.slice(0, 200)}
          </p>
        )}
        {/* A fresh box (no old result) after a refund or an error message. */}
        {occ.status !== "cancelled" && <DeskCheckIn key={done ?? error ?? "desk"} occurrenceId={occurrenceId} />}
        <p className="hint" style={{ margin: 0 }}>
          At the door, scan tickets with the Nikl app (You → Door check-in). It works without signal too.
        </p>
      </section>

      <section className="panel">
        <h2>Messages</h2>
        {occ.status !== "cancelled" && <MessageForm occurrenceId={occurrenceId} people={messaged} />}
        {(messages ?? []).length > 0 && (
          <ul className="date-list">
            {(messages ?? []).slice(0, 5).map((m) => (
              <li key={m.id}>
                <div className="date-main">
                  <span>{m.body}</span>
                  <span className="muted small">
                    {formatTimeAgo(m.created_at)} · {m.recipients} {m.recipients === 1 ? "person" : "people"}
                    {m.sent_by_name ? ` · ${m.sent_by_name}` : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h2>
          Waitlist <span className="muted small">({waiting})</span>
        </h2>
        {waiting === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            No one is waiting. When a date is full, people can join the waitlist; when a spot frees up, the next person is offered it.
          </p>
        ) : (
          <ol className="date-list">
            {(waitlist ?? []).map((w) => (
              <li key={w.user_id}>
                <div className="date-main">
                  <strong>
                    {w.place}. {w.name ?? "Someone"}
                  </strong>
                  <span className="muted small">
                    {w.username ? `@${w.username} · ` : ""}joined {formatTimeAgo(w.joined_at)}
                  </span>
                </div>
                {w.offered_at && <Pill tone="good">Offered a spot</Pill>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="panel">
        <div className="club-title">
          <h2 style={{ margin: 0 }}>Guests</h2>
          {all.length > 0 && (
            <a className="btn" href={`/organizer/events/${id}/guests/${occurrenceId}/export`} download>
              Download CSV
            </a>
          )}
        </div>
        <form className="search-box" role="search" action="">
          <input name="q" defaultValue={q ?? ""} placeholder="Search by name, @username or code" aria-label="Search guests" maxLength={60} />
        </form>
        {groups.length === 0 ? (
          <div className="empty">
            <p>{needle ? "No one matches that." : "No bookings yet."}</p>
          </div>
        ) : (
          <ul className="guest-list">
            {groups.map(({ first, tickets }) => {
              const active = first.booking_status === "confirmed" || first.booking_status === "checked_in";
              const paid = (first.total_paise ?? 0) > 0;
              return (
                <li key={first.booking_id} className={active ? "" : "is-cancelled"}>
                  <div className="guest-head">
                    <div className="date-main">
                      <strong>{first.guest_name ?? "Guest"}</strong>
                      <span className="muted small">
                        {first.guest_username ? `@${first.guest_username}` : ""}
                        {first.total_paise != null ? ` · ${formatPaise(first.total_paise)}` : ""}
                        {first.booking_status === "refunded" ? " · Refunded" : first.booking_status === "cancelled" ? " · Cancelled" : ""}
                      </span>
                    </div>
                    {canRefund && first.booking_status === "confirmed" && (
                      <form action={refundBookingAction} className="date-side">
                        <input type="hidden" name="eventId" value={id} />
                        <input type="hidden" name="occurrenceId" value={occurrenceId} />
                        <input type="hidden" name="bookingId" value={first.booking_id} />
                        <ConfirmSubmit
                          className="link danger-link"
                          message={
                            paid
                              ? `Refund ${first.guest_name ?? "this guest"} in full (${formatPaise(first.total_paise ?? 0)}, booking fee included)? Their tickets stop working. This can't be undone.`
                              : `Cancel ${first.guest_name ?? "this guest"}'s RSVP? Their ticket stops working.`
                          }>
                          {paid ? "Refund" : "Cancel RSVP"}
                        </ConfirmSubmit>
                      </form>
                    )}
                  </div>
                  <ul className="guest-tickets">
                    {tickets.map((t) => (
                      <li key={t.ticket_id}>
                        <span className="mono">{t.ticket_code}</span>
                        <span className="muted small">
                          {t.tier_name ?? "Ticket"}
                          {t.admits > 1 ? ` · admits ${t.admits}` : ""}
                        </span>
                        <span className="date-side">
                          {t.ticket_status === "void" ? (
                            <Pill tone="muted">Not valid</Pill>
                          ) : t.ticket_status === "used" ? (
                            <>
                              <Pill tone="good">
                                In {t.checked_in_at ? formatEventTime(t.checked_in_at) : ""}
                                {t.checked_in_by_name ? ` · ${t.checked_in_by_name}` : ""}
                              </Pill>
                              <form action={undoCheckInAction}>
                                <input type="hidden" name="eventId" value={id} />
                                <input type="hidden" name="occurrenceId" value={occurrenceId} />
                                <input type="hidden" name="ticketId" value={t.ticket_id} />
                                <button type="submit" className="link">
                                  Undo
                                </button>
                              </form>
                            </>
                          ) : occ.status === "cancelled" ? null : (
                            <form action={checkInTicketAction}>
                              <input type="hidden" name="eventId" value={id} />
                              <input type="hidden" name="occurrenceId" value={occurrenceId} />
                              <input type="hidden" name="code" value={t.ticket_code} />
                              <button type="submit" className="btn">
                                Check in
                              </button>
                            </form>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        )}
        {canRefund && !isStarted && (
          <p className="hint" style={{ margin: 0 }}>
            Refunds are always in full, booking fee included, and reach people in 5–7 working days. Cancelling the date refunds everyone.
          </p>
        )}
      </section>
    </div>
  );
}
