"use client";

import { useActionState } from "react";
import { Field, describedBy } from "@/components/form-field";
import type { ActionResult } from "@/lib/errors";
import { addTeamMemberAction } from "./actions";

/** Add another organizer by their Nikl username (DECISIONS.md P45). */
export function AddMemberForm({ clubId }: { clubId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addTeamMemberAction, null);
  const errors = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form action={action} className="form">
      <input type="hidden" name="clubId" value={clubId} />
      <Field id="username" label="Add an organizer by their Nikl username" error={errors.username}>
        <input id="username" name="username" className="input" placeholder="@ankit" maxLength={40} autoComplete="off" {...describedBy("username", errors.username)} />
      </Field>
      {state && (
        <p className={state.ok ? "notice notice-good" : "error"} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add organizer"}
        </button>
      </div>
    </form>
  );
}
