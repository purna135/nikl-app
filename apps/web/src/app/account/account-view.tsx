"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatIndianPhone } from "@nikl/utils";
import { getSupabase, supabaseConfigured } from "@/lib/supabase/client";
import { analyticsAllowed, setAnalyticsAllowed } from "@/lib/analytics";

type View = { state: "loading" } | { state: "signed-out" } | { state: "signed-in"; id: string; phone: string | null };

export function AccountView() {
  const router = useRouter();
  const [view, setView] = useState<View>({ state: "loading" });

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      const user = data.user;
      setView(user ? { state: "signed-in", id: user.id, phone: user.phone ? `+${user.phone}` : null } : { state: "signed-out" });
    });
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    await getSupabase()?.auth.signOut();
    router.replace("/");
  }

  if (!supabaseConfigured) {
    return (
      <div className="card">
        <h1>Not connected</h1>
        <p>Set the Supabase values in apps/web/.env.local first.</p>
      </div>
    );
  }

  if (view.state === "loading") {
    return (
      <div className="card" aria-busy="true">
        <p>Loading your account…</p>
      </div>
    );
  }

  if (view.state === "signed-out") {
    return (
      <div className="card">
        <h1>You&apos;re not logged in</h1>
        <p>Log in with your phone number to see your account.</p>
        <Link className="btn primary block" href="/login">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="card">
      <span className="ok-badge" aria-hidden="true">✓</span>
      <h1>You&apos;re in</h1>
      <p>Your tickets, profile and settings.</p>
      <dl className="kv">
        <dt>Phone</dt>
        <dd>{view.phone ? formatIndianPhone(view.phone) : "Not available"}</dd>
        <dt>User ID</dt>
        <dd>{view.id}</dd>
      </dl>
      <Link className="btn primary block" href="/tickets">
        Your tickets
      </Link>
      <Link className="btn block" href="/account/setup">
        Edit your profile
      </Link>
      <Link className="btn dark block" href="/organizer">
        Organizer dashboard
      </Link>
      <UsageToggle />
      <button className="btn block" onClick={signOut}>
        Log out
      </button>
      <YourData />
    </div>
  );
}

/** "Download my data" and "Delete my account" (DPDP Act rights; DECISIONS.md P41). */
function YourData() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function download() {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setProblem(null);
    const { data, error } = await supabase.rpc("my_data");
    setBusy(false);
    if (error || !data) {
      setProblem("Couldn't get your data. Try again in a minute.");
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `nikl-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="stack your-data" aria-labelledby="your-data-title">
      <h2 id="your-data-title">Your data</h2>
      <p className="muted small">
        Everything Nikl keeps about you, as a file. See the <Link href="/privacy">privacy notice</Link>.
      </p>
      <button className="btn block" type="button" onClick={download} disabled={busy}>
        {busy ? "Getting your data…" : "Download my data"}
      </button>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <Link className="btn block danger-text" href="/account/delete">
        Delete my account
      </Link>
    </section>
  );
}

/** "Share anonymous usage data" for this browser (DECISIONS.md T36). Shown only after the account loads. */
function UsageToggle() {
  const [on, setOn] = useState(() => analyticsAllowed());
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          setAnalyticsAllowed(e.target.checked);
        }}
      />
      Share anonymous usage data (helps us improve Nikl; never your name or number)
    </label>
  );
}
