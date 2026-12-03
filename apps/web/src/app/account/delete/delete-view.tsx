"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";

type State = "loading" | "signed-out" | "ready" | "busy";

/** The confirm step: type "delete", then the `account` Edge Function does the work. */
export function DeleteAccountView() {
  const router = useRouter();
  const [state, setState] = useState<State>("loading");
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setState(data.user ? "ready" : "signed-out");
    });
    return () => {
      active = false;
    };
  }, []);

  async function remove() {
    const supabase = getSupabase();
    if (!supabase) return;
    setState("busy");
    setProblem(null);
    const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; error?: string; message?: string }>("account", {
      body: { action: "delete" },
    });
    let message = data?.message ?? null;
    if (error) {
      message = "Couldn't reach Nikl. Check your connection and try again.";
      if (error instanceof FunctionsHttpError) {
        const body = await error.context.json().catch(() => null);
        if (body?.message) message = body.message;
      }
    }
    if (!error && data?.deleted) {
      // The login is gone on the server; clear it here too.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      router.replace("/account/deleted");
      return;
    }
    setProblem(message ?? "Something went wrong. Please try again.");
    setState("ready");
  }

  if (state === "loading") {
    return (
      <div className="panel" aria-busy="true">
        <p className="muted">Checking your login…</p>
      </div>
    );
  }

  if (state === "signed-out") {
    return (
      <div className="panel">
        <p>Log in with the phone number of the account you want to delete.</p>
        <Link className="btn primary" href="/login?next=/account/delete">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="panel form">
      <label className="field">
        <span>
          Type <strong>delete</strong> to confirm. This can&apos;t be undone.
        </span>
        <input
          className="input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={problem ? "delete-problem" : undefined}
        />
      </label>
      {problem && (
        <p className="notice notice-bad" id="delete-problem" role="alert">
          {problem}
        </p>
      )}
      <button
        className="btn danger block"
        type="button"
        disabled={typed.trim().toLowerCase() !== "delete" || state === "busy"}
        onClick={remove}
      >
        {state === "busy" ? "Deleting…" : "Delete my account"}
      </button>
      <Link className="btn block" href="/account">
        Keep my account
      </Link>
    </div>
  );
}
