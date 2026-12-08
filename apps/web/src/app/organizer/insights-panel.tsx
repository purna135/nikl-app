import type { NiklClient } from "@nikl/supabase";
import { formatCount, formatPaise } from "@nikl/utils";

type Insights = {
  followers: number;
  followers_7d: number;
  followers_30d: number;
  weekly_followers: { week: string; new: number }[];
  events: number;
  upcoming_dates: number;
  bookings: number;
  tickets: number;
  checked_in: number;
  sales_paise: number;
  views_30d: number;
  top_events: { title: string; bookings: number }[];
};

/**
 * Club insights (DECISIONS.md D23): followers and their weekly growth, totals across the club's
 * events and the most booked ones. Same numbers as the app's Insights screen.
 */
export async function InsightsPanel({ supabase, clubId }: { supabase: NiklClient; clubId: string }) {
  const { data, error } = await supabase.rpc("club_insights", { p_club_id: clubId });
  if (error || !data) return null;
  const d = data as unknown as Insights;
  const weeks = d.weekly_followers ?? [];
  const most = Math.max(1, ...weeks.map((w) => w.new));
  const rate = d.tickets > 0 ? ` · ${Math.round((d.checked_in / d.tickets) * 100)}%` : "";
  return (
    <section className="panel">
      <h2>Insights</h2>
      <div className="insights">
        <div>
          <dl className="stats-grid">
            <div>
              <dt>Followers</dt>
              <dd>{formatCount(d.followers)}</dd>
            </div>
            <div>
              <dt>New this week</dt>
              <dd>+{formatCount(d.followers_7d)}</dd>
            </div>
            <div>
              <dt>New in 30 days</dt>
              <dd>+{formatCount(d.followers_30d)}</dd>
            </div>
          </dl>
          <figure className="bar-chart" aria-label={`New followers per week, last ${weeks.length} weeks: ${weeks.map((w) => w.new).join(", ")}`}>
            <div className="bars">
              {weeks.map((w, i) => (
                <div key={w.week} className="bar-slot">
                  <span className="muted small">{w.new > 0 ? w.new : ""}</span>
                  <span className={`bar${i === weeks.length - 1 ? " now" : ""}`} style={{ height: `${Math.max(4, Math.round((w.new / most) * 100))}%` }} />
                </div>
              ))}
            </div>
            <figcaption className="muted small">New followers each week · this week on the right</figcaption>
          </figure>
        </div>
        <div>
          <dl className="stats-grid">
            <div>
              <dt>Live events</dt>
              <dd>{formatCount(d.events)}</dd>
            </div>
            <div>
              <dt>Upcoming dates</dt>
              <dd>{formatCount(d.upcoming_dates)}</dd>
            </div>
            <div>
              <dt>Bookings</dt>
              <dd>{formatCount(d.bookings)}</dd>
            </div>
            <div>
              <dt>Checked in</dt>
              <dd>
                {formatCount(d.checked_in)}
                <span className="muted small">{rate}</span>
              </dd>
            </div>
            <div>
              <dt>Sales</dt>
              <dd>{formatPaise(Number(d.sales_paise), { zeroAsFree: false })}</dd>
            </div>
            <div>
              <dt>Event views, 30 days</dt>
              <dd>{formatCount(d.views_30d)}</dd>
            </div>
          </dl>
          {d.top_events.length > 0 && (
            <ol className="top-events">
              {d.top_events.map((e, i) => (
                <li key={`${e.title}-${i}`}>
                  <span>{e.title}</span>
                  <span className="muted small">
                    {e.bookings} {e.bookings === 1 ? "booking" : "bookings"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        Views count each phone or browser once a day. Sales are ticket prices after promo codes; refunded bookings aren&apos;t counted.
      </p>
    </section>
  );
}
