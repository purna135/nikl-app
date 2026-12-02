"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

type Status = { waiting: number; my_position: number | null; offered_at: string | null; free: number };

/**
 * A full date (DECISIONS.md P36): join the waitlist, see your place, or leave. When spots open, the
 * next people in line hear about it in the Nikl app (Activity and a push); booking stays first come,
 * first served.
 */
export function WaitlistBox({ occurrenceId }: { occurrenceId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    supabase.rpc("waitlist_status", { p_occurrence_id: occurrenceId }).then(({ data }) => {
      if (active) setStatus(((data ?? [])[0] as Status | undefined) ?? null);
    });
    return () => {
      active = false;
    };
  }, [occurrenceId, version]);

  async function act(kind: "join" | "leave") {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setProblem(null);
    const { error } =
      kind === "join"
        ? await supabase.rpc("join_waitlist", { p_occurrence_id: occurrenceId })
        : await supabase.rpc("leave_waitlist", { p_occurrence_id: occurrenceId });
    setBusy(false);
    if (error) {
      setProblem(error.code === "22023" || error.code === "42501" ? error.message : "That didn't work. Check your connection and try again.");
      return;
    }
    setVersion((v) => v + 1);
  }

  if (status && status.free > 0) {
    return (
      <div className="notice notice-good stack" style={{ margin: 0, gap: 8 }}>
        <strong>A spot just opened up.</strong>
        <span>Refresh the page to book it before someone else does.</span>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>
          Refresh
        </button>
      </div>
    );
  }

  const waiting = status?.waiting ?? 0;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="notice notice-warn" style={{ margin: 0 }}>
        This date is full.
        {waiting > 0 ? ` ${waiting} ${waiting === 1 ? "person is" : "people are"} on the waitlist.` : ""}
      </p>
      {status?.my_position ? (
        <>
          <p style={{ margin: 0 }}>
            <strong>You&apos;re #{status.my_position} on the waitlist.</strong> If a spot opens, the Nikl app tells you (Activity and a
            notification). Booking is first come, first served.
          </p>
          <button type="button" className="btn" disabled={busy} onClick={() => act("leave")}>
            {busy ? "Leaving…" : "Leave the waitlist"}
          </button>
        </>
      ) : (
        <>
          <p className="muted" style={{ margin: 0 }}>
            Join the waitlist and the Nikl app tells you if a spot opens.
          </p>
          <button type="button" className="btn primary block" disabled={busy || !status} onClick={() => act("join")}>
            {busy ? "Joining…" : "Join the waitlist"}
          </button>
        </>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
