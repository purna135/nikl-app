"use client";

import { useActionState, useState } from "react";
import { Field, describedBy } from "@/components/form-field";
import type { ActionResult } from "@/lib/errors";
import { sendDateMessageAction } from "../../../../actions";

/** Write to everyone booked on this date (D23): it lands in their Activity and as a notification. */
export function MessageForm({ occurrenceId, people }: { occurrenceId: string; people: number }) {
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const result = await sendDateMessageAction(prev, fd);
    if (result.ok) setBody("");
    return result;
  }, null);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <form action={action} className="form">
      <input type="hidden" name="occurrenceId" value={occurrenceId} />
      <Field id="body" label="Message everyone booked" hint={`${people === 1 ? "1 person gets" : `${people} people get`} it in Activity and as a notification. Up to 5 a day.`} error={errors.body}>
        <textarea
          id="body"
          name="body"
          className="input textarea"
          rows={3}
          maxLength={500}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="e.g. Doors open at 7. Bring a water bottle."
          {...describedBy("body", errors.body)}
        />
      </Field>
      {state && (
        <p className={state.ok ? "notice notice-good" : "error"} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <div className="form-actions">
        <span className="muted small">{body.length}/500</span>
        <button className="btn primary" type="submit" disabled={pending || people === 0 || !body.trim()}>
          {pending ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}
