import { csvFileName, guestListCsv, type GuestCsvRow } from "@nikl/utils";
import { createServerSupabase } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * A date's guest list as a CSV download (DECISIONS.md D23), one row per ticket, no phone numbers.
 * Only the club's organizers get it: guest_list checks that in the database.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; occurrenceId: string }> }) {
  const { id, occurrenceId } = await params;
  if (!UUID.test(id) || !UUID.test(occurrenceId)) return new Response("Not found", { status: 404 });
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Log in first.", { status: 401 });

  const { data: occ } = await supabase.from("event_occurrences").select("starts_at, events(title)").eq("id", occurrenceId).eq("event_id", id).maybeSingle();
  if (!occ) return new Response("Not found", { status: 404 });
  const { data: rows, error } = await supabase.rpc("guest_list", { p_occurrence_id: occurrenceId });
  if (error) return new Response("Only the club's organizers can download the guest list.", { status: 403 });

  const name = csvFileName(occ.events?.title ?? "event", occ.starts_at);
  return new Response(guestListCsv((rows ?? []) as GuestCsvRow[]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
