import { categoryById } from "@nikl/utils";
import { getClubByHandle } from "@/lib/public-data";
import { SHARE_SIZE, shareCard } from "@/lib/share-card";

export const alt = "Club on Nikl";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/** The club's link preview: name, handle, what it is and what's coming up (DECISIONS.md T35). */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const data = await getClubByHandle(handle);
  const club = data?.club;
  if (!data || !club) {
    return shareCard({ kicker: "Nikl", title: "Find what's on in Bhubaneswar", lines: [], category: "social", poster: null });
  }
  const upcoming = data.events.length;
  return shareCard({
    kicker: club.kind ?? categoryById(club.category)?.short ?? "Club",
    title: club.name,
    lines: [
      `@${club.handle}${club.area ? ` · ${club.area}` : ""}`,
      upcoming > 0 ? `${upcoming} upcoming event${upcoming === 1 ? "" : "s"}` : "Follow for new events",
    ],
    category: club.category,
    poster: null,
  });
}
