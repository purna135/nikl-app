import { categoryById, formatEventWhen } from "@nikl/utils";
import { getEventBySlug } from "@/lib/public-data";
import { SHARE_SIZE, posterForCard, shareCard } from "@/lib/share-card";

export const alt = "Event on Nikl";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/** The event's link preview: poster, title, next date, place and club (DECISIONS.md T35). */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ev = await getEventBySlug(slug);
  if (!ev) {
    return shareCard({ kicker: "Nikl", title: "Find what's on in Bhubaneswar", lines: [], category: "social", poster: null });
  }
  const next = ev.upcoming[0];
  const place = [ev.venues?.name, ev.venues?.area].filter(Boolean).join(", ");
  return shareCard({
    kicker: categoryById(ev.category)?.short ?? "Event",
    title: ev.title,
    lines: [next ? formatEventWhen(next.starts_at) : "No upcoming dates", place, ev.clubs?.name ? `by ${ev.clubs.name}` : ""],
    category: ev.category,
    poster: await posterForCard(ev.poster_url),
  });
}
