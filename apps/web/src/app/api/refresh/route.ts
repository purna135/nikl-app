import { revalidateTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@nikl/supabase";

/**
 * The app calls this after an organizer changes something (DECISIONS.md P47), so the website's
 * cached pages (home, Explore, event and club pages) show it soon. Only a signed-in organizer of
 * at least one club can ask; anything else gets 401/403. Stale-while-revalidate: the next visit
 * gets fresh data.
 */
/** At most one refresh per person every 10 seconds (per server instance): enough for real changes. */
const lastRefresh = new Map<string, number>();
const GAP_MS = 10_000;

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!url || !key || !token) return Response.json({ ok: false }, { status: 401 });

  const supabase = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: who } = await supabase.auth.getUser(token);
  if (!who.user) return Response.json({ ok: false }, { status: 401 });
  const { count } = await supabase
    .from("club_members")
    .select("club_id", { count: "exact", head: true })
    .eq("user_id", who.user.id)
    .eq("status", "active");
  if (!count) return Response.json({ ok: false }, { status: 403 });
  const now = Date.now();
  if (now - (lastRefresh.get(who.user.id) ?? 0) < GAP_MS) return Response.json({ ok: true, skipped: true });
  lastRefresh.set(who.user.id, now);
  if (lastRefresh.size > 5000) lastRefresh.clear();

  revalidateTag("events", "max");
  revalidateTag("posts", "max");
  return Response.json({ ok: true });
}
