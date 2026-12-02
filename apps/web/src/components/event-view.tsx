"use client";

import { useEffect } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { analyticsAllowed, deviceId, track } from "@/lib/analytics";

/** Counts this browser's view of an event (once a day) for the organizer, and records it (T36, T37). */
export function EventView({ eventId }: { eventId: string }) {
  useEffect(() => {
    if (!analyticsAllowed()) return;
    const id = deviceId();
    const supabase = getSupabase();
    // Supabase requests only go out when awaited or then-ed.
    if (id && supabase) supabase.rpc("record_event_view", { p_event_id: eventId, p_viewer: id, p_source: "web" }).then(() => undefined);
    track("event_viewed", { event_id: eventId });
  }, [eventId]);
  return null;
}
