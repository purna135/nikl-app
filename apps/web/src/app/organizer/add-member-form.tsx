"use client";

import { useActionState } from "react";
import { Field, describedBy } from "@/components/form-field";
import type { ActionResult } from "@/lib/errors";
import { addTeamMemberAction } from "./actions";

/** Add door staff (or, for owners, admins) by their Nikl username (DECISIONS.md P32). */
export function AddMemberForm({ clubId, canAddAdmins }: { clubId: string; canAddAdmins: boolean }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addTeamMemberAction, null);
  const errors = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form action={action} className="form">
      <input type="hidden" name="clubId" value={clubId} />
      <div className="two">
        <Field id="username" label="Nikl username" error={errors.username}>
          <input id="username" name="username" className="input" placeholder="@ankit" maxLength={40} autoComplete="off" {...describedBy("username", errors.username)} />
        </Field>
        <Field id="role" label="Role">
          <select id="role" name="role" className="input" defaultValue="checkin">
            <option value="checkin">Door staff (check-in only)</option>
            {canAddAdmins && <option value="admin">Admin (events, refunds, money)</option>}
          </select>
        </Field>
      </div>
      {state && (
        <p className={state.ok ? "notice notice-good" : "error"} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to team"}
        </button>
      </div>
    </form>
  );
}
