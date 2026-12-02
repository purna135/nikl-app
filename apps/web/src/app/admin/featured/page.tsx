import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatEventWhen } from "@nikl/utils";
import { isPlatformAdmin, requireUser } from "@/lib/auth";
import { getUpcomingEvents } from "@/lib/public-data";
import { AdminNav } from "@/components/admin-nav";
import { DashSkeleton, OrganizerHeader, Pill } from "@/components/organizer-ui";
import { featureEventAction, unfeatureEventAction } from "../actions";

export const metadata: Metadata = { title: "Featured events" };

type Search = { q?: string };

export default function FeaturedPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <OrganizerHeader section="Nikl admin" />
      <main className="wrap dash">
        <AdminNav current="/admin/featured" />
        <h1>Featured events</h1>
        <Suspense fallback={<DashSkeleton />}>
          <Featured searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

/**
 * Featured events show first on Home, on the website and in the app (DECISIONS.md P38): for example the
 * launch partners' first events (B3). Featuring lasts 1 to 30 days and is logged.
 */
async function Featured({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ q }, { supabase }] = await Promise.all([searchParams, requireUser("/admin/featured")]);
  if (!(await isPlatformAdmin(supabase))) {
    return <p className="notice notice-bad">Only Nikl admins can see this page.</p>;
  }
  const [{ data: featured }, upcoming] = await Promise.all([supabase.rpc("admin_featured"), getUpcomingEvents()]);
  const live = new Set((featured ?? []).filter((f) => f.live).map((f) => f.event_id));
  const needle = (q ?? "").trim().toLowerCase().slice(0, 60);
  const candidates = upcoming
    .filter((r) => !live.has(r.event_id))
    .filter((r) => !needle || [r.title, r.club_name, r.venue_name, r.area].some((v) => (v ?? "").toLowerCase().includes(needle)))
    .slice(0, 30);

  return (
    <div className="stack" style={{ marginTop: 16 }}>
      <section className="panel">
        <h2>Featured now</h2>
        {(featured ?? []).filter((f) => f.live).length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Nothing is featured. Home shows only &quot;This weekend&quot; until you feature something.
          </p>
        ) : (
          <ul className="date-list">
            {(featured ?? [])
              .filter((f) => f.live)
              .map((f) => (
                <li key={f.event_id}>
                  <div className="date-main">
                    <Link href={`/e/${f.slug}`} style={{ fontWeight: 700, textDecoration: "none" }}>
                      {f.title}
                    </Link>
                    <span className="muted small">
                      {f.club_name} · until {formatEventWhen(f.until)}
                      {f.note ? ` · ${f.note}` : ""}
                    </span>
                  </div>
                  <form action={unfeatureEventAction} className="date-side">
                    <input type="hidden" name="eventId" value={f.event_id} />
                    <button type="submit" className="link danger-link">
                      Stop featuring
                    </button>
                  </form>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h2>Feature an event</h2>
        <form className="search-box" role="search" action="">
          <input name="q" defaultValue={q ?? ""} placeholder="Search events, clubs, venues or areas" aria-label="Search events" maxLength={60} />
        </form>
        {candidates.length === 0 ? (
          <div className="empty">
            <p>{needle ? "No upcoming events match." : "No upcoming events to feature."}</p>
          </div>
        ) : (
          <ul className="date-list">
            {candidates.map((r) => (
              <li key={r.event_id}>
                <div className="date-main">
                  <Link href={`/e/${r.slug}`} style={{ fontWeight: 700, textDecoration: "none" }}>
                    {r.title}
                  </Link>
                  <span className="muted small">
                    {formatEventWhen(r.starts_at)} · {r.club_name}
                    {r.area ? ` · ${r.area}` : ""}
                  </span>
                </div>
                <form action={featureEventAction} className="date-side feature-form">
                  <input type="hidden" name="eventId" value={r.event_id} />
                  <label className="sr-only" htmlFor={`days-${r.event_id}`}>
                    For how long
                  </label>
                  <select id={`days-${r.event_id}`} name="days" className="input" defaultValue="7">
                    <option value="3">3 days</option>
                    <option value="7">7 days</option>
                    <option value="14">14 days</option>
                    <option value="30">30 days</option>
                  </select>
                  <button type="submit" className="btn">
                    Feature
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(featured ?? []).some((f) => !f.live) && (
        <section className="panel">
          <h2>Featured before</h2>
          <ul className="date-list">
            {(featured ?? [])
              .filter((f) => !f.live)
              .map((f) => (
                <li key={f.event_id}>
                  <div className="date-main">
                    <strong>{f.title}</strong>
                    <span className="muted small">
                      {f.club_name} · ended {formatEventWhen(f.until)}
                    </span>
                  </div>
                  <Pill tone="muted">Ended</Pill>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
