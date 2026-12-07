"use client";

import { useActionState } from "react";
import { Field, describedBy } from "@/components/form-field";
import type { ActionResult } from "@/lib/errors";
import { addDatesAction } from "../../actions";

/**
 * Add a date to this event (DECISIONS.md D22): a day, start and end time, spots, and optionally
 * every week for up to 12 weeks. The new dates get the same ticket types and prices as the latest
 * date. Times are India time.
 */
export function AddDateForm({
  eventId,
  suggestedDate,
  startTime,
  endTime,
  capacity,
  today,
  tickets,
}: {
  eventId: string;
  suggestedDate: string;
  startTime: string;
  endTime: string;
  capacity: number | null;
  today: string;
  tickets: string;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addDatesAction, null);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <details className="add-date">
      <summary className="btn">Add a date</summary>
      <form action={action} className="form">
        <input type="hidden" name="eventId" value={eventId} />
        <div className="three">
          <Field id="date" label="Date" error={errors.date}>
            <input id="date" name="date" type="date" className="input" min={today} defaultValue={suggestedDate} required {...describedBy("date", errors.date)} />
          </Field>
          <Field id="startTime" label="Starts" error={errors.startTime}>
            <input id="startTime" name="startTime" type="time" className="input" defaultValue={startTime} required {...describedBy("startTime", errors.startTime)} />
          </Field>
          <Field id="endTime" label="Ends (optional)" error={errors.endTime}>
            <input id="endTime" name="endTime" type="time" className="input" defaultValue={endTime} {...describedBy("endTime", errors.endTime)} />
          </Field>
        </div>
        <div className="three">
          <Field id="capacity" label="Spots (optional)" error={errors.capacity}>
            <input id="capacity" name="capacity" className="input" inputMode="numeric" placeholder="No limit" defaultValue={capacity ?? ""} {...describedBy("capacity", errors.capacity)} />
          </Field>
          <Field id="weeks" label="How often" error={errors.weeks}>
            <select id="weeks" name="weeks" className="input" defaultValue="1">
              <option value="1">Just this date</option>
              {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>{`Every week, ${n} weeks`}</option>
              ))}
            </select>
          </Field>
        </div>
        <p className="hint">Tickets: {tickets}. Same as your latest date; sales start from zero. India time.</p>
        {state && (
          <p className={state.ok ? "notice notice-good" : "error"} role={state.ok ? "status" : "alert"}>
            {state.message}
          </p>
        )}
        <div className="form-actions">
          <button className="btn primary" type="submit" disabled={pending}>
            {pending ? "Adding…" : "Add"}
          </button>
        </div>
      </form>
    </details>
  );
}
