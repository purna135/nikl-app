import "server-only";
import type { NiklClient } from "@nikl/supabase";

/**
 * Asks the "payments" server function to send queued refunds now (DECISIONS.md P30). The database
 * already decided who gets money back; this only speeds it up. Failures are fine: the refund stays
 * queued and the admin refunds page can send it later.
 */
export async function kickRefunds(supabase: NiklClient): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke("payments", { body: { action: "process_refunds" } });
    if (error) console.error("refunds: couldn't reach the payments function:", error.message);
  } catch (e) {
    console.error("refunds: couldn't reach the payments function:", e instanceof Error ? e.message : e);
  }
}
