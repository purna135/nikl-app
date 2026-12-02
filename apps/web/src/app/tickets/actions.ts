"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { dbErrorMessage } from "@/lib/errors";

/** Cancel your own free RSVP before the event starts (DECISIONS.md P30). */
export async function cancelRsvpAction(fd: FormData): Promise<void> {
  const bookingId = fd.get("bookingId");
  if (typeof bookingId !== "string" || !/^[0-9a-f-]{36}$/i.test(bookingId)) return;
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/tickets");
  const { error } = await supabase.rpc("cancel_rsvp", { p_booking_id: bookingId });
  if (error) redirect(`/tickets?error=${encodeURIComponent(dbErrorMessage(error))}`);
  updateTag("events"); // the spot is free again on the event page
  redirect("/tickets?cancelled=1");
}
