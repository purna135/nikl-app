import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatEventWhen, formatPaise } from "@nikl/utils";
import { requireUser } from "@/lib/auth";
import { DashSkeleton, OrganizerHeader, Pill, eventStatusLabel } from "@/components/organizer-ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { deleteDraftAction, duplicateEventAction, setEventStatusAction, setOccurrenceStatusAction, setPromoActiveAction } from "../../actions";
import { PromoForm } from "./promo-form";
import { EditEventForm } from "./edit-event-form";
import { EventPinForm } from "./event-pin-form";
import { AddDateForm } from "./add-date-form";
import { EditDateForm } from "./edit-date-form";

export const metadata: Metadata = { title: "Manage event" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; copied?: string; error?: string }> };

export default function ManageEventPage({ params, searchParams }: Props) {
  return (
    <>
      <OrganizerHeader />
      <main className="wrap dash narrow-page">
        <Link href="/organizer" className="back-link">
          ← Dashboard
        </Link>
        <Suspense fallback={<DashSkeleton />}>
          <ManageEvent params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

const isPast = (iso: string) => new Date(iso).getTime() < Date.now();

async function ManageEvent({ params, searchParams }: Props) {
  const [{ id }, { created, copied, error }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user } = await requireUser(`/organizer/events/${id}`);

  const { data: event } = await supabase
    .from("events")
    .select(
      "id, title, slug, status, category, description, poster_url, age_limit, tags, women_only, recurrence_rule, club_id, clubs(name, review_status), venues(name, area, address, lat, lng), event_occurrences(id, starts_at, ends_at, status, capacity, seats_taken, ticket_tiers(id, name, price_paise, quantity, sold, position))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!event) notFound();

  // Promo codes are visible only to the club's owners and admins (row rules), so an empty list also
  // means "not allowed": check the role to decide whether to show the panel.
  const [{ data: membership }, { data: promos }] = await Promise.all([
    supabase.from("club_members").select("role").eq("club_id", event.club_id).eq("user_id", user.id).eq("status", "active").maybeSingle(),
    supabase
      .from("promo_codes")
      .select("id, code, percent_off, amount_off_paise, max_uses, used, valid_until, active, event_id")
      .eq("club_id", event.club_id)
      .or(`event_id.is.null,event_id.eq.${event.id}`)
      .order("created_at", { ascending: false }),
  ]);
  const canEdit = membership?.role === "owner" || membership?.role === "admin";
  // Views → saves → bookings (DECISIONS.md T37). Views are devices per day, not people.
  const { data: statRows } = canEdit && event.status !== "draft" ? await supabase.rpc("event_stats", { p_event_id: event.id }) : { data: null };
  const stats = statRows?.[0] ?? null;

  const clubLive = event.clubs?.review_status === "approved";
  const status = eventStatusLabel(event.status, clubLive);
  const dates = [...event.event_occurrences].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // "Add a date" starts from the latest date: its time, spots and tickets, a week later.
  const latest = dates[dates.length - 1] ?? null;
  const istDay = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const istTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
  const plusWeek = (ymd: string) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  const todayIst = istDay(new Date().toISOString());
  const latestDay = latest ? istDay(latest.starts_at) : todayIst;
  const latestTickets = latest
    ? [...latest.ticket_tiers].sort((a, b) => a.position - b.position).map((t) => `${t.name} ${formatPaise(t.price_paise)}${t.quantity ? ` × ${t.quantity}` : ""}`).join(" · ") || "none, people just turn up"
    : "none, people just turn up";

  const statusButton = (value: "published" | "draft" | "cancelled", label: string, kind = "btn", confirm?: string) => (
    <form action={setEventStatusAction}>
      <input type="hidden" name="eventId" value={event.id} />
      <input type="hidden" name="status" value={value} />
      {confirm ? (
        <ConfirmSubmit className={kind} message={confirm}>
          {label}
        </ConfirmSubmit>
      ) : (
        <button className={kind} type="submit">
          {label}
        </button>
      )}
    </form>
  );
  const bookedDates = dates.filter((o) => o.status === "scheduled" && !isPast(o.starts_at) && o.seats_taken > 0).length;

  return (
    <div className="stack">
      {error && (
        <p className="notice notice-bad" role="alert">
          {error.slice(0, 200)}
        </p>
      )}
      {copied && (
        <p className="notice notice-good" role="status">
          This is a copy, saved as a draft. Check its date and tickets, then publish.
        </p>
      )}
      {created && (
        <p className="notice notice-good" role="status">
          {event.status === "published"
            ? clubLive
              ? "Your event is live."
              : "Event published. It goes live as soon as your club page is approved."
            : "Draft saved. Publish it when you're ready."}
        </p>
      )}

      <section className="panel">
        <div className="club-title">
          <div>
            <h1>{event.title}</h1>
            <p className="muted">
              {event.clubs?.name}
              {event.venues?.name ? ` · ${event.venues.name}` : ""}
              {event.venues?.area ? `, ${event.venues.area}` : ""}
            </p>
          </div>
          <Pill tone={status.tone}>{status.label}</Pill>
        </div>
        <div className="actions-row">
          {event.status === "draft" && statusButton("published", "Publish", "btn primary")}
          {event.status === "published" && statusButton("draft", "Move back to draft")}
          {event.status !== "cancelled" &&
            event.status !== "draft" &&
            statusButton(
              "cancelled",
              "Cancel event",
              "btn danger",
              bookedDates > 0
                ? "Cancel this event? Everyone who booked an upcoming date gets a full refund and a message. Their bookings can't be brought back."
                : "Cancel this event? Its upcoming dates are cancelled.",
            )}
          {event.status === "cancelled" && statusButton("published", "Restore event")}
          {canEdit && (
            <form action={duplicateEventAction}>
              <input type="hidden" name="eventId" value={event.id} />
              <button className="btn" type="submit">
                Duplicate
              </button>
            </form>
          )}
          {event.status === "draft" && (
            <form action={deleteDraftAction}>
              <input type="hidden" name="eventId" value={event.id} />
              <button className="btn danger" type="submit">
                Delete draft
              </button>
            </form>
          )}
        </div>
        <p className="hint">
          {event.status === "draft" || !clubLive ? (
            <>
              Public page once it&apos;s live: <span className="mono">/e/{event.slug}</span>.
            </>
          ) : (
            <>
              Public page:{" "}
              <Link href={`/e/${event.slug}`} className="link">
                /e/{event.slug}
              </Link>
              .
            </>
          )}{" "}
          Cancelling refunds everyone who booked an upcoming date in full (booking fee included) and tells them.
        </p>
      </section>

      {stats && (
        <section className="panel">
          <h2>How it&apos;s doing</h2>
          <dl className="stats-grid">
            <div>
              <dt>Views</dt>
              <dd>{stats.views}</dd>
            </div>
            <div>
              <dt>Last 7 days</dt>
              <dd>{stats.views_7d}</dd>
            </div>
            <div>
              <dt>Saves</dt>
              <dd>{stats.saves}</dd>
            </div>
            <div>
              <dt>Bookings</dt>
              <dd>{stats.bookings}</dd>
            </div>
            <div>
              <dt>Checked in</dt>
              <dd>
                {stats.checked_in} of {stats.tickets}
              </dd>
            </div>
          </dl>
          <p className="hint" style={{ margin: 0 }}>
            Views count each phone or browser once a day ({stats.app_views} in the app, {stats.web_views} on the website).
            {stats.views > 0 && stats.bookings <= stats.views ? ` ${Math.round((stats.bookings / stats.views) * 100)}% of views became bookings.` : ""}
          </p>
        </section>
      )}

      <section className="panel">
        <h2>Details</h2>
        <EditEventForm
          userId={user.id}
          event={{
            id: event.id,
            title: event.title,
            category: event.category,
            description: event.description ?? "",
            posterUrl: event.poster_url,
            ageLimit: event.age_limit,
            tags: event.tags ?? [],
            womenOnly: event.women_only,
          }}
        />
      </section>

      {event.venues?.name && (
        <section className="panel">
          <h2>Map pin</h2>
          <p className="hint" style={{ margin: 0 }}>
            Events with a pin show on the Explore map. Tap where {event.venues.name} is; drag to adjust.
          </p>
          <EventPinForm
            eventId={event.id}
            area={event.venues.area ?? ""}
            initial={event.venues.lat != null && event.venues.lng != null ? { lat: event.venues.lat, lng: event.venues.lng } : null}
          />
        </section>
      )}

      <section className="panel">
        <h2>
          Dates <span className="muted small">({dates.length})</span>
        </h2>
        <ul className="date-list">
          {dates.map((o) => {
            const past = isPast(o.starts_at);
            const tiers = [...o.ticket_tiers].sort((a, b) => a.position - b.position);
            return (
              <li key={o.id} className={o.status === "cancelled" ? "is-cancelled" : ""}>
                <div className="date-main">
                  <strong>{formatEventWhen(o.starts_at)}</strong>
                  <span className="muted small">
                    {o.seats_taken} going{o.capacity ? ` of ${o.capacity}` : ""} ·{" "}
                    {tiers.map((t) => `${t.name} ${formatPaise(t.price_paise)}${t.quantity ? ` (${t.sold}/${t.quantity})` : ""}`).join(" · ")}
                  </span>
                  {event.status !== "draft" && (
                    <Link href={`/organizer/events/${event.id}/guests/${o.id}`} className="link small">
                      Guest list, messages and check-in →
                    </Link>
                  )}
                  {canEdit && o.status === "scheduled" && !past && (
                    <EditDateForm
                      occurrenceId={o.id}
                      eventId={event.id}
                      date={istDay(o.starts_at)}
                      startTime={istTime(o.starts_at)}
                      endTime={o.ends_at ? istTime(o.ends_at) : ""}
                      capacity={o.capacity}
                      booked={o.seats_taken}
                      tiers={tiers}
                      today={todayIst}
                    />
                  )}
                </div>
                {o.status === "cancelled" ? (
                  <span className="date-side">
                    <Pill tone="bad">Cancelled</Pill>
                    {!past && (
                      <form action={setOccurrenceStatusAction}>
                        <input type="hidden" name="occurrenceId" value={o.id} />
                        <input type="hidden" name="eventId" value={event.id} />
                        <input type="hidden" name="status" value="scheduled" />
                        <button className="link" type="submit">
                          Restore
                        </button>
                      </form>
                    )}
                  </span>
                ) : past ? (
                  <Pill tone="muted">Past</Pill>
                ) : (
                  <form action={setOccurrenceStatusAction}>
                    <input type="hidden" name="occurrenceId" value={o.id} />
                    <input type="hidden" name="eventId" value={event.id} />
                    <input type="hidden" name="status" value="cancelled" />
                    <ConfirmSubmit
                      className="link danger-link"
                      message={
                        o.seats_taken > 0
                          ? `Cancel ${formatEventWhen(o.starts_at)}? All ${o.seats_taken} people who booked get a full refund and a message. Their bookings can't be brought back.`
                          : `Cancel ${formatEventWhen(o.starts_at)}?`
                      }>
                      Cancel this date
                    </ConfirmSubmit>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        <p className="hint">Each date has its own tickets and guest list. Moving a date tells everyone booked; new prices apply to new bookings.</p>
        {canEdit && event.status !== "cancelled" && (
          <AddDateForm
            eventId={event.id}
            today={todayIst}
            suggestedDate={plusWeek(latestDay > todayIst ? latestDay : todayIst)}
            startTime={latest ? istTime(latest.starts_at) : "19:00"}
            endTime={latest?.ends_at ? istTime(latest.ends_at) : ""}
            capacity={latest?.capacity ?? null}
            tickets={latestTickets}
          />
        )}
      </section>

      {canEdit && (
        <section className="panel">
          <h2>Promo codes</h2>
          {(promos ?? []).length > 0 && (
            <ul className="date-list">
              {(promos ?? []).map((p) => (
                <li key={p.id}>
                  <div className="date-main">
                    <strong className="mono">{p.code}</strong>
                    <span className="muted small">
                      {p.percent_off ? `${p.percent_off}% off` : `${formatPaise(p.amount_off_paise ?? 0)} off`}
                      {p.event_id ? " · this event" : " · all events"} · used {p.used}
                      {p.max_uses ? ` of ${p.max_uses}` : ""}
                      {p.valid_until ? ` · until ${formatEventWhen(p.valid_until).split(" · ")[0]}` : ""}
                    </span>
                  </div>
                  <form action={setPromoActiveAction} className="date-side">
                    <input type="hidden" name="promoId" value={p.id} />
                    <input type="hidden" name="eventId" value={event.id} />
                    <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                    {!p.active && <Pill tone="muted">Off</Pill>}
                    <button className="link" type="submit">
                      {p.active ? "Switch off" : "Switch on"}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <PromoForm clubId={event.club_id} eventId={event.id} />
        </section>
      )}
    </div>
  );
}
