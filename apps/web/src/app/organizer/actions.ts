"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import { clubFormSchema, eventFormSchema, eventTagsSchema, parseTags } from "@nikl/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { dbErrorMessage, fieldErrorsFrom, type ActionResult } from "@/lib/errors";
import { POST_MEDIA_PATH } from "@/lib/media";
import { kickRefunds } from "@/lib/refunds";
import { formatEventTime, formatEventWhen } from "@nikl/utils";

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
};
const int = (fd: FormData, key: string) => {
  const v = text(fd, key);
  return v === undefined ? undefined : Number(v);
};
const num = (fd: FormData, key: string) => {
  const v = text(fd, key);
  const n = v === undefined ? undefined : Number.parseFloat(v);
  return n === undefined || Number.isNaN(n) ? undefined : n;
};

/** Public pages (home, Explore, event and club pages) are cached; this shows organizer changes right away. */
function refreshPublic() {
  updateTag("events");
}

/** Poster URLs must be uploads in our own "posters" bucket, never an arbitrary site. */
const POSTER_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/posters/`;
const POSTER_FILE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;
function posterOk(url: string | undefined): boolean {
  return url === undefined || (url.startsWith(POSTER_PREFIX) && POSTER_FILE.test(url.slice(POSTER_PREFIX.length)));
}

/** Sends the organizer back to the event page with a message, for the plain (non-JS-state) forms. */
function backWithError(eventId: string, message: string): never {
  redirect(`/organizer/events/${eventId}?error=${encodeURIComponent(message)}`);
}

async function signedIn() {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}

/** "Create your club page". The page starts hidden until a Nikl admin approves it. */
export async function createClubAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = clubFormSchema.safeParse({
    name: text(fd, "name"),
    handle: text(fd, "handle"),
    category: text(fd, "category"),
    kind: text(fd, "kind"),
    area: text(fd, "area"),
    bio: text(fd, "bio"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };

  const c = parsed.data;
  const { error } = await supabase.rpc("create_club", {
    p_name: c.name,
    p_handle: c.handle,
    p_category: c.category,
    p_kind: c.kind,
    p_area: c.area,
    p_bio: c.bio,
  });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  redirect("/organizer");
}

/** "New event": event + weekly dates + ticket types in one database transaction. */
export async function createEventAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let tiers: unknown = [];
  try {
    tiers = JSON.parse(text(fd, "tiers") ?? "[]");
  } catch {
    return { ok: false, message: "Ticket details couldn't be read. Try again." };
  }
  const parsed = eventFormSchema.safeParse({
    clubId: text(fd, "clubId"),
    title: text(fd, "title"),
    category: text(fd, "category"),
    description: text(fd, "description"),
    posterUrl: text(fd, "posterUrl"),
    startsAt: text(fd, "startsAt"),
    endsAt: text(fd, "endsAt"),
    venueName: text(fd, "venueName"),
    venueAddress: text(fd, "venueAddress"),
    venueArea: text(fd, "venueArea"),
    venueLat: num(fd, "venueLat"),
    venueLng: num(fd, "venueLng"),
    capacity: int(fd, "capacity"),
    repeatWeeks: int(fd, "repeatWeeks") ?? 1,
    tiers,
    ageLimit: int(fd, "ageLimit"),
    tags: parseTags(text(fd, "tags") ?? ""),
    publish: fd.get("intent") === "publish",
  });
  if (!parsed.success) {
    return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  if (!posterOk(parsed.data.posterUrl)) return { ok: false, message: "Upload the poster again." };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };

  const e = parsed.data;
  // A women-only or age-limited event is saved as a draft, given its limits, then published, so it's
  // never open to everyone, even for a moment (like the app).
  const limits = { women_only: fd.get("womenOnly") === "on", age_limit: e.ageLimit ?? null };
  const hasLimits = limits.women_only || limits.age_limit !== null;
  const { data: eventId, error } = await supabase.rpc("create_event", {
    p_club_id: e.clubId,
    p_title: e.title,
    p_category: e.category,
    p_starts_at: e.startsAt,
    p_ends_at: e.endsAt,
    p_description: e.description,
    p_poster_url: e.posterUrl,
    p_venue_name: e.venueName,
    p_venue_address: e.venueAddress,
    p_venue_area: e.venueArea,
    p_venue_lat: e.venueLat,
    p_venue_lng: e.venueLng,
    p_capacity: e.capacity,
    p_repeat_weeks: e.repeatWeeks,
    p_tiers: e.tiers.map((t) => ({ name: t.name, price_paise: t.pricePaise, quantity: t.quantity ?? null })),
    p_tags: e.tags.length ? e.tags : undefined,
    p_publish: e.publish && !hasLimits,
  });
  if (error || !eventId) return { ok: false, message: dbErrorMessage(error) };
  if (hasLimits) {
    const { error: limitsError } = await supabase.from("events").update(limits).eq("id", eventId);
    if (limitsError) backWithError(eventId, "Your event is saved as a draft, but its age limit or women-only setting didn't save. Set them below, then publish.");
    if (e.publish) {
      const { error: publishError } = await supabase.from("events").update({ status: "published", published_at: new Date().toISOString() }).eq("id", eventId);
      if (publishError) backWithError(eventId, "Your event is saved as a draft, but publishing didn't finish. Publish it below.");
    }
  }
  refreshPublic();
  redirect(`/organizer/events/${eventId}?created=1`);
}

/** Edit an event's main details: poster, name, category, description, age limit, tags and women-only. */
export async function updateEventAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = text(fd, "eventId");
  const title = text(fd, "title");
  const category = text(fd, "category");
  if (!id) return { ok: false, message: "Missing event." };
  if (!title || title.length < 3) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { title: "Give the event a name (at least 3 characters)." } };
  if (!category) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { category: "Pick a category." } };

  const posterUrl = text(fd, "posterUrl");
  if (!posterOk(posterUrl)) return { ok: false, message: "Upload the poster again." };
  const tags = eventTagsSchema.safeParse(parseTags(text(fd, "tags") ?? ""));
  if (!tags.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { tags: tags.error.issues[0]?.message ?? "Add up to 6 short tags." } };

  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { data, error } = await supabase
    .from("events")
    .update({
      title,
      category,
      description: text(fd, "description") ?? null,
      poster_url: posterUrl ?? null,
      age_limit: int(fd, "ageLimit") ?? null,
      tags: tags.data,
      women_only: fd.get("womenOnly") === "on",
    })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, message: dbErrorMessage(error) };
  if (!data?.length) return { ok: false, message: "You can't edit this event." };
  refreshPublic();
  refresh();
  return { ok: true, message: "Saved." };
}

/** Club post: optional photo (already uploaded to the user's own folder), optional event, caption. */
export async function createPostAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const clubId = text(fd, "clubId");
  const caption = text(fd, "caption");
  const eventId = text(fd, "eventId");
  const mediaPath = text(fd, "mediaPath");
  if (!clubId) return { ok: false, message: "Missing club." };
  if (caption && caption.length > 2200) {
    return { ok: false, message: "Check the highlighted fields.", fieldErrors: { caption: "Keep it under 2,200 characters." } };
  }
  if (!caption && !eventId && !mediaPath) return { ok: false, message: "Add a photo, pick an event, or write something." };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  if (mediaPath && (!POST_MEDIA_PATH.test(mediaPath) || !mediaPath.startsWith(`${user.id}/`))) {
    return { ok: false, message: "Upload the photo again." };
  }
  const { error } = await supabase.rpc("create_club_post", {
    p_club_id: clubId,
    p_caption: caption,
    p_event_id: eventId,
    p_media_paths: mediaPath ? [mediaPath] : [],
  });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  updateTag("posts");
  redirect(`/organizer?club=${clubId}&posted=1`);
}

/** Delete one of the club's posts, and its photos from storage so old links stop working. */
export async function deletePostAction(fd: FormData): Promise<void> {
  const id = text(fd, "postId");
  const clubId = text(fd, "clubId");
  if (!id) return;
  const back = (error?: string) =>
    redirect(`/organizer?${new URLSearchParams({ ...(clubId ? { club: clubId } : {}), ...(error ? { error } : {}) })}`);
  const { supabase, user } = await signedIn();
  if (!user) redirect("/login?next=/organizer");

  const { data: media } = await supabase.from("post_media").select("url").eq("post_id", id);
  const { data, error } = await supabase.from("posts").delete().eq("id", id).eq("author_type", "club").select("id");
  if (error || !data?.length) back(error ? dbErrorMessage(error) : "Only the club's owners and admins can delete posts.");

  // Files live in the uploader's own folder; storage rules only let them remove their own.
  const paths = (media ?? []).map((m) => m.url).filter((p) => POST_MEDIA_PATH.test(p));
  if (paths.length > 0) {
    const { error: rmError } = await supabase.storage.from("post-media").remove(paths);
    if (rmError) console.error("post photo cleanup failed:", rmError.message);
  }
  updateTag("posts");
  back();
}

/** Club story: a photo, an event card, or both. Live for 24 hours (club content publishes straight away, P17). */
export async function createStoryAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const clubId = text(fd, "clubId");
  const eventId = text(fd, "eventId");
  const mediaPath = text(fd, "mediaPath");
  if (!clubId) return { ok: false, message: "Missing club." };
  if (!eventId && !mediaPath) return { ok: false, message: "Add a photo or pick an event." };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  if (mediaPath && (!POST_MEDIA_PATH.test(mediaPath) || !mediaPath.startsWith(`${user.id}/`))) {
    return { ok: false, message: "Upload the photo again." };
  }
  const { error } = await supabase.rpc("create_club_story", { p_club_id: clubId, p_media_path: mediaPath, p_event_id: eventId });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  redirect(`/organizer?club=${clubId}&story=1`);
}

/** Delete one of the club's stories (and its photo file). */
export async function deleteStoryAction(fd: FormData): Promise<void> {
  const id = text(fd, "storyId");
  const clubId = text(fd, "clubId");
  if (!id) return;
  const back = (error?: string) =>
    redirect(`/organizer?${new URLSearchParams({ ...(clubId ? { club: clubId } : {}), ...(error ? { error } : {}) })}`);
  const { supabase, user } = await signedIn();
  if (!user) redirect("/login?next=/organizer");
  const { data, error } = await supabase.from("stories").delete().eq("id", id).eq("author_type", "club").select("media_url");
  if (error || !data?.length) back(error ? dbErrorMessage(error) : "Only the club's owners and admins can delete stories.");
  const path = data?.[0]?.media_url;
  if (path && POST_MEDIA_PATH.test(path)) {
    const { error: rmError } = await supabase.storage.from("post-media").remove([path]);
    if (rmError) console.error("story photo cleanup failed:", rmError.message);
  }
  back();
}

/** Promo code for a club, optionally for one event: percent or rupees off, an optional use limit and end date. */
export async function createPromoAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const clubId = text(fd, "clubId");
  const eventId = text(fd, "eventId");
  const code = (text(fd, "code") ?? "").toUpperCase();
  const kind = text(fd, "kind");
  const value = num(fd, "value");
  const maxUses = int(fd, "maxUses");
  const validUntil = text(fd, "validUntil");
  if (!clubId || !eventId) return { ok: false, message: "Missing event." };
  const fieldErrors: Record<string, string> = {};
  if (!/^[A-Z0-9]{3,20}$/.test(code)) fieldErrors.code = "Use 3–20 letters or numbers, no spaces.";
  if (kind !== "percent" && kind !== "amount") fieldErrors.kind = "Choose % or ₹ off.";
  if (value === undefined || value <= 0 || (kind === "percent" && (value > 100 || !Number.isInteger(value)))) {
    fieldErrors.value = kind === "percent" ? "Enter a whole number from 1 to 100." : "Enter an amount in rupees.";
  }
  if (maxUses !== undefined && (!Number.isInteger(maxUses) || maxUses < 1)) fieldErrors.maxUses = "Leave empty, or enter 1 or more.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, message: "Check the highlighted fields.", fieldErrors };

  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { error } = await supabase.from("promo_codes").insert({
    club_id: clubId,
    event_id: fd.get("allEvents") === "on" ? null : eventId,
    code,
    percent_off: kind === "percent" ? value! : null,
    amount_off_paise: kind === "amount" ? Math.round(value! * 100) : null,
    max_uses: maxUses ?? null,
    // End of that day in India time.
    valid_until: validUntil ? `${validUntil}T23:59:59+05:30` : null,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "Check the highlighted fields.", fieldErrors: { code: "Your club already has that code." } };
    return { ok: false, message: dbErrorMessage(error) };
  }
  refresh();
  return { ok: true, message: `${code} is live.` };
}

/** Switch a promo code off (or back on). */
export async function setPromoActiveAction(fd: FormData): Promise<void> {
  const id = text(fd, "promoId");
  const eventId = text(fd, "eventId");
  if (!id) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect("/login?next=/organizer");
  const { data, error } = await supabase.from("promo_codes").update({ active: fd.get("active") === "true" }).eq("id", id).select("id");
  if ((error || !data?.length) && eventId) backWithError(eventId, error ? dbErrorMessage(error) : "You can't change that code.");
  refresh();
}

/** Add, move or remove an event's map pin (the database gives the event its own venue copy). */
export async function setEventPinAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = text(fd, "eventId");
  if (!id) return { ok: false, message: "Missing event." };
  const lat = num(fd, "venueLat") ?? null;
  const lng = num(fd, "venueLng") ?? null;
  if ((lat === null) !== (lng === null)) return { ok: false, message: "Drop the map pin again." };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { error } = await supabase.rpc("set_event_pin", { p_event_id: id, p_lat: lat ?? undefined, p_lng: lng ?? undefined });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  refreshPublic();
  refresh();
  return { ok: true, message: lat === null ? "Pin removed." : "Pin saved. It shows on the map now." };
}

/** Publish, move back to draft, cancel, or restore an event. */
export async function setEventStatusAction(fd: FormData): Promise<void> {
  const id = text(fd, "eventId");
  const status = text(fd, "status");
  if (!id || (status !== "published" && status !== "draft" && status !== "cancelled")) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=/organizer/events/${id}`);

  const { data: current } = await supabase.from("events").select("status").eq("id", id).maybeSingle();
  if (!current) backWithError(id, "You can't change this event.");

  const patch: { status: typeof status; published_at?: string } = { status };
  if (status === "published") patch.published_at = new Date().toISOString();
  const { data, error } = await supabase.from("events").update(patch).eq("id", id).select("id");
  if (error || !data?.length) backWithError(id, error ? dbErrorMessage(error) : "You can't change this event.");

  const now = new Date().toISOString();
  if (status === "cancelled") {
    // The database cancels the dates that haven't started and refunds their bookings (P30).
    await kickRefunds(supabase);
  } else if (status === "published" && current.status === "cancelled") {
    // Restoring a cancelled event brings back its future dates (earlier bookings stay refunded).
    await supabase.from("event_occurrences").update({ status: "scheduled" }).eq("event_id", id).eq("status", "cancelled").gt("starts_at", now);
  }
  refreshPublic();
  refresh();
}

/** Cancel (or restore) one date of a repeating event. */
export async function setOccurrenceStatusAction(fd: FormData): Promise<void> {
  const id = text(fd, "occurrenceId");
  const eventId = text(fd, "eventId");
  const status = text(fd, "status");
  if (!id || !eventId || (status !== "cancelled" && status !== "scheduled")) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=/organizer/events/${eventId}`);
  const { data, error } = await supabase.from("event_occurrences").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) backWithError(eventId, error ? dbErrorMessage(error) : "You can't change this date.");
  // Cancelling refunds everyone who booked this date (the database queues the refunds, P30).
  if (status === "cancelled") await kickRefunds(supabase);
  refreshPublic();
  refresh();
}

/** "2026-12-31" + 1 day, for an end time after midnight. */
function nextDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Adds dates to an event (D22): one, or every week for up to 12 weeks, each with the latest date's
 * ticket types and prices (the database copies them).
 */
export async function addDatesAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const eventId = text(fd, "eventId");
  const date = text(fd, "date");
  const startTime = text(fd, "startTime");
  const endTime = text(fd, "endTime");
  const capacity = int(fd, "capacity");
  const weeks = int(fd, "weeks") ?? 1;
  if (!eventId) return { ok: false, message: "Missing event." };
  const fieldErrors: Record<string, string> = {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fieldErrors.date = "Pick a day.";
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) fieldErrors.startTime = "Pick a start time.";
  if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) fieldErrors.endTime = "Pick an end time, or leave it empty.";
  if (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1)) fieldErrors.capacity = "Leave empty for no limit, or enter 1 or more.";
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) fieldErrors.weeks = "Choose 1 to 12 weeks.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, message: "Check the highlighted fields.", fieldErrors };

  const startsAt = `${date}T${startTime}:00+05:30`;
  const endsAt = endTime ? `${endTime <= startTime! ? nextDay(date!) : date}T${endTime}:00+05:30` : undefined;
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { data, error } = await supabase.rpc("add_event_dates", {
    p_event_id: eventId,
    p_starts_at: startsAt,
    ...(endsAt ? { p_ends_at: endsAt } : {}),
    ...(capacity !== undefined ? { p_capacity: capacity } : {}),
    p_repeat_weeks: weeks,
  });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  refreshPublic();
  refresh();
  return { ok: true, message: data === 1 ? "Date added." : `${data} dates added.` };
}

/**
 * Changes one date (D23): its time, spots and ticket types and prices. The database tells everyone
 * booked when the time moves, and won't let spots or amounts go below what's booked.
 */
export async function updateDateAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const occurrenceId = text(fd, "occurrenceId");
  const eventId = text(fd, "eventId");
  const date = text(fd, "date");
  const startTime = text(fd, "startTime");
  const endTime = text(fd, "endTime");
  const capacity = int(fd, "capacity");
  if (!occurrenceId || !eventId) return { ok: false, message: "Missing date." };
  const fieldErrors: Record<string, string> = {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fieldErrors.date = "Pick a day.";
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) fieldErrors.startTime = "Pick a start time.";
  if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) fieldErrors.endTime = "Pick an end time, or leave it empty.";
  if (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1)) fieldErrors.capacity = "Leave empty for no limit, or enter 1 or more.";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, message: "Check the highlighted fields.", fieldErrors };

  let tiers: { id?: string; name: string; price_paise: number; quantity: number | null }[] | undefined;
  const sent = text(fd, "tiers");
  if (sent) {
    let rows: { id?: string; name?: string; price?: string; quantity?: string }[];
    try {
      rows = JSON.parse(sent);
    } catch {
      return { ok: false, message: "Ticket details couldn't be read. Try again." };
    }
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 6) return { ok: false, message: "Keep 1 to 6 ticket types." };
    tiers = [];
    for (const r of rows) {
      const name = (r.name ?? "").trim();
      const price = Math.round(Number.parseFloat(r.price ?? "") * 100);
      const quantity = r.quantity?.trim() ? Number(r.quantity) : null;
      if (!name || name.length > 40) return { ok: false, message: "Name every ticket type (up to 40 characters)." };
      if (!(price >= 100 && price <= 10_000_000)) return { ok: false, message: "Ticket prices go from ₹1 to ₹1,00,000." };
      if (quantity !== null && (!Number.isInteger(quantity) || quantity < 1)) return { ok: false, message: "Ticket amounts are 1 or more, or empty for no limit." };
      tiers.push({ ...(r.id ? { id: r.id } : {}), name, price_paise: price, quantity });
    }
  }

  const startsAt = `${date}T${startTime}:00+05:30`;
  const endsAt = endTime ? `${endTime <= startTime! ? nextDay(date!) : date}T${endTime}:00+05:30` : undefined;
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { error } = await supabase.rpc("update_event_date", {
    p_occurrence_id: occurrenceId,
    p_starts_at: startsAt,
    ...(endsAt ? { p_ends_at: endsAt } : {}),
    ...(capacity !== undefined ? { p_capacity: capacity } : {}),
    ...(tiers ? { p_tiers: tiers } : {}),
  });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  refreshPublic();
  refresh();
  return { ok: true, message: "Date saved." };
}

/** Messages everyone booked on a date (D23): in their Activity and as a notification. */
export async function sendDateMessageAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const occurrenceId = text(fd, "occurrenceId");
  const body = text(fd, "body");
  if (!occurrenceId) return { ok: false, message: "Missing date." };
  if (!body) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { body: "Write something first." } };
  if (body.length > 500) return { ok: false, message: "Check the highlighted fields.", fieldErrors: { body: "Keep it under 500 characters." } };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { data, error } = await supabase.rpc("send_date_message", { p_occurrence_id: occurrenceId, p_body: body });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  refresh();
  return { ok: true, message: data === 1 ? "Sent to 1 person." : `Sent to ${data ?? 0} people.` };
}

/** Copies an event as a draft (D23): same details and tickets, one date a week after its latest. */
export async function duplicateEventAction(fd: FormData): Promise<void> {
  const eventId = text(fd, "eventId");
  if (!eventId) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=/organizer/events/${eventId}`);
  const { data, error } = await supabase.rpc("duplicate_event", { p_event_id: eventId });
  if (error || !data) backWithError(eventId, dbErrorMessage(error));
  redirect(`/organizer/events/${data}?copied=1`);
}

/** Delete an event that was never published. */
export async function deleteDraftAction(fd: FormData): Promise<void> {
  const id = text(fd, "eventId");
  if (!id) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=/organizer/events/${id}`);
  const { data, error } = await supabase.from("events").delete().eq("id", id).eq("status", "draft").select("id");
  if (error || !data?.length) backWithError(id, error ? dbErrorMessage(error) : "Only drafts you manage can be deleted.");
  redirect("/organizer");
}

// -----------------------------------------------------------------------------
// Guest list and check-in (week 7)
// -----------------------------------------------------------------------------
const UUID = /^[0-9a-f-]{36}$/i;
const guestsPath = (eventId: string, occurrenceId: string) => `/organizer/events/${eventId}/guests/${occurrenceId}`;

/** Back to the guest list with a message (plain forms). */
function backToGuests(eventId: string, occurrenceId: string, params: Record<string, string>): never {
  redirect(`${guestsPath(eventId, occurrenceId)}?${new URLSearchParams(params).toString()}`);
}

export type CheckInResult = { tone: "good" | "warn" | "bad"; title: string; detail?: string } | null;

type CheckInRow = {
  result: string;
  guest_name: string | null;
  admits: number | null;
  tier_name: string | null;
  checked_in_at: string | null;
  checked_in_by_name: string | null;
  other_starts_at: string | null;
};

/** The words the door sees for each check-in result (the app's scanner says the same). */
function describeCheckIn(row: CheckInRow | undefined): CheckInResult {
  const who = row?.guest_name ?? "Guest";
  switch (row?.result) {
    case "ok":
      return {
        tone: "good",
        title: `Let them in: ${who}`,
        detail: [row.tier_name, (row.admits ?? 1) > 1 ? `admits ${row.admits}` : null].filter(Boolean).join(" · ") || undefined,
      };
    case "already":
      return {
        tone: "warn",
        title: "Already checked in",
        detail: `${who}${row.checked_in_at ? ` at ${formatEventTime(row.checked_in_at)}` : ""}${row.checked_in_by_name ? ` by ${row.checked_in_by_name}` : ""}`,
      };
    case "void":
      return { tone: "bad", title: "Refunded or cancelled ticket", detail: who };
    case "wrong_date":
      return { tone: "warn", title: "Ticket for another date", detail: `${who}${row.other_starts_at ? ` · ${formatEventWhen(row.other_starts_at)}` : ""}` };
    default:
      return { tone: "bad", title: "Not a ticket for this event", detail: "Check the code, or search the guest list by name." };
  }
}

/** The desk check-in box on the guest list: a typed code (or a QR code read by a USB scanner). */
export async function deskCheckInAction(_prev: CheckInResult, fd: FormData): Promise<CheckInResult> {
  const occurrenceId = text(fd, "occurrenceId");
  const code = text(fd, "code");
  if (!occurrenceId || !UUID.test(occurrenceId) || !code) return { tone: "bad", title: "Type a ticket code." };
  const { supabase, user } = await signedIn();
  if (!user) return { tone: "bad", title: "Your session expired. Log in again." };
  const { data, error } = await supabase.rpc("check_in", { p_occurrence_id: occurrenceId, p_code: code.slice(0, 120), p_device: "website" });
  if (error) return { tone: "bad", title: dbErrorMessage(error) };
  refresh();
  return describeCheckIn(data?.[0]);
}

/** "Check in" next to a name on the guest list. */
export async function checkInTicketAction(fd: FormData): Promise<void> {
  const eventId = text(fd, "eventId");
  const occurrenceId = text(fd, "occurrenceId");
  const code = text(fd, "code");
  if (!eventId || !occurrenceId || !UUID.test(eventId) || !UUID.test(occurrenceId) || !code) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=${guestsPath(eventId, occurrenceId)}`);
  const { data, error } = await supabase.rpc("check_in", { p_occurrence_id: occurrenceId, p_code: code, p_device: "website" });
  if (error) backToGuests(eventId, occurrenceId, { error: dbErrorMessage(error) });
  const said = describeCheckIn(data?.[0]);
  if (said?.tone !== "good") backToGuests(eventId, occurrenceId, { error: [said?.title, said?.detail].filter(Boolean).join(": ") });
  refresh();
}

export async function undoCheckInAction(fd: FormData): Promise<void> {
  const eventId = text(fd, "eventId");
  const occurrenceId = text(fd, "occurrenceId");
  const ticketId = text(fd, "ticketId");
  if (!eventId || !occurrenceId || !ticketId || !UUID.test(eventId) || !UUID.test(occurrenceId) || !UUID.test(ticketId)) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=${guestsPath(eventId, occurrenceId)}`);
  const { error } = await supabase.rpc("undo_check_in", { p_ticket_id: ticketId });
  if (error) backToGuests(eventId, occurrenceId, { error: dbErrorMessage(error) });
  refresh();
}

/** Refund one booking in full (fee included), or cancel a free RSVP (P30). Owners and admins only. */
export async function refundBookingAction(fd: FormData): Promise<void> {
  const eventId = text(fd, "eventId");
  const occurrenceId = text(fd, "occurrenceId");
  const bookingId = text(fd, "bookingId");
  if (!eventId || !occurrenceId || !bookingId || !UUID.test(eventId) || !UUID.test(occurrenceId) || !UUID.test(bookingId)) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect(`/login?next=${guestsPath(eventId, occurrenceId)}`);
  const { data, error } = await supabase.rpc("refund_booking", { p_booking_id: bookingId, p_reason: text(fd, "reason")?.slice(0, 300) });
  if (error) backToGuests(eventId, occurrenceId, { error: dbErrorMessage(error) });
  if (data === "refunded") await kickRefunds(supabase);
  refreshPublic();
  backToGuests(eventId, occurrenceId, {
    done: data === "refunded" ? "Refunded in full. The money reaches them in 5–7 working days." : "RSVP cancelled. The spot is free again.",
  });
}

// -----------------------------------------------------------------------------
// Organizers: every organizer can do everything (P45)
// -----------------------------------------------------------------------------
export async function addTeamMemberAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const clubId = text(fd, "clubId");
  const username = text(fd, "username");
  if (!clubId || !UUID.test(clubId)) return { ok: false, message: "Something went wrong. Refresh and try again." };
  if (!username) return { ok: false, message: "Type their Nikl username.", fieldErrors: { username: "Type their Nikl username." } };
  const { supabase, user } = await signedIn();
  if (!user) return { ok: false, message: "Your session expired. Log in again." };
  const { error } = await supabase.rpc("add_club_member", { p_club_id: clubId, p_username: username.slice(0, 40) });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  refresh();
  return { ok: true, message: "Added. They can now run this club's events, money and check-in too." };
}

export async function removeTeamMemberAction(fd: FormData): Promise<void> {
  const clubId = text(fd, "clubId");
  const userId = text(fd, "userId");
  if (!clubId || !userId || !UUID.test(clubId) || !UUID.test(userId)) return;
  const { supabase, user } = await signedIn();
  if (!user) redirect("/login?next=/organizer");
  const { error } = await supabase.rpc("remove_club_member", { p_club_id: clubId, p_user_id: userId });
  if (error) redirect(`/organizer?club=${clubId}&error=${encodeURIComponent(dbErrorMessage(error))}`);
  if (userId === user.id) redirect("/organizer");
  refresh();
}
