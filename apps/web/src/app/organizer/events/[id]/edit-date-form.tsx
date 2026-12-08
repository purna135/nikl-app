"use client";

import { useActionState, useState } from "react";
import { Field, describedBy } from "@/components/form-field";
import type { ActionResult } from "@/lib/errors";
import { updateDateAction } from "../../actions";

type Tier = { id?: string; key: string; name: string; price: string; quantity: string; sold: number };
let tierKey = 0;

/**
 * Change one date (DECISIONS.md D23): its day and times, spots, and ticket types and prices.
 * Everyone booked hears when the time moves. Spots and amounts can't go below what's booked, and a
 * ticket type with sales can't be removed. New prices apply to new bookings. India time.
 */
export function EditDateForm({
  occurrenceId,
  eventId,
  date,
  startTime,
  endTime,
  capacity,
  booked,
  tiers: initialTiers,
  today,
}: {
  occurrenceId: string;
  eventId: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number | null;
  booked: number;
  tiers: { id: string; name: string; price_paise: number; quantity: number | null; sold: number }[];
  today: string;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateDateAction, null);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const free = initialTiers.length === 0;
  const [tiers, setTiers] = useState<Tier[]>(() =>
    initialTiers.map((t) => ({ id: t.id, key: `t${++tierKey}`, name: t.name, price: String(t.price_paise / 100), quantity: t.quantity !== null ? String(t.quantity) : "", sold: t.sold })),
  );
  const setTier = (key: string, patch: Partial<Tier>) => setTiers((list) => list.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  const sent = free ? "" : JSON.stringify(tiers.map((t) => ({ id: t.id, name: t.name, price: t.price, quantity: t.quantity })));
  const id = (name: string) => `${name}-${occurrenceId.slice(0, 8)}`;

  return (
    <details className="add-date edit-date">
      <summary className="link small">Edit date</summary>
      <form action={action} className="form">
        <input type="hidden" name="occurrenceId" value={occurrenceId} />
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="tiers" value={sent} />
        <div className="three">
          <Field id={id("date")} label="Date" error={errors.date}>
            <input id={id("date")} name="date" type="date" className="input" min={today} defaultValue={date} required {...describedBy(id("date"), errors.date)} />
          </Field>
          <Field id={id("start")} label="Starts" error={errors.startTime}>
            <input id={id("start")} name="startTime" type="time" className="input" defaultValue={startTime} required />
          </Field>
          <Field id={id("end")} label="Ends (optional)" error={errors.endTime}>
            <input id={id("end")} name="endTime" type="time" className="input" defaultValue={endTime} />
          </Field>
        </div>
        <Field id={id("cap")} label="Spots (optional)" hint={booked > 0 ? `${booked} booked so far.` : undefined} error={errors.capacity}>
          <input id={id("cap")} name="capacity" className="input narrow" inputMode="numeric" placeholder="No limit" defaultValue={capacity ?? ""} />
        </Field>
        {free ? (
          <p className="hint">A free RSVP: people book a spot without paying.</p>
        ) : (
          <div className="tiers">
            {tiers.map((t, i) => (
              <div key={t.key} className="tier-row">
                <input className="input" aria-label={`Ticket type ${i + 1} name`} value={t.name} maxLength={40} onChange={(e) => setTier(t.key, { name: e.target.value })} placeholder="Regular" />
                <div className="input-prefix">
                  <span aria-hidden="true">₹</span>
                  <input
                    className="input"
                    aria-label={`Ticket type ${i + 1} price in rupees`}
                    inputMode="decimal"
                    value={t.price}
                    onChange={(e) => setTier(t.key, { price: e.target.value.replace(/[^\d.]/g, "") })}
                    placeholder="199"
                  />
                </div>
                <input
                  className="input"
                  aria-label={`Ticket type ${i + 1} quantity, optional`}
                  inputMode="numeric"
                  value={t.quantity}
                  onChange={(e) => setTier(t.key, { quantity: e.target.value.replace(/\D/g, "") })}
                  placeholder={t.sold > 0 ? `Qty (${t.sold} sold)` : "Qty"}
                />
                {t.sold === 0 && tiers.length > 1 ? (
                  <button type="button" className="link danger-link" onClick={() => setTiers((list) => list.filter((x) => x.key !== t.key))}>
                    Remove
                  </button>
                ) : (
                  <span className="muted small">{t.sold > 0 ? `${t.sold} sold` : ""}</span>
                )}
              </div>
            ))}
            {tiers.length < 6 && (
              <button type="button" className="link" onClick={() => setTiers((list) => [...list, { key: `t${++tierKey}`, name: "", price: "", quantity: "", sold: 0 }])}>
                + Add ticket type
              </button>
            )}
            <p className="hint">New prices apply to new bookings. People who already booked keep what they paid.</p>
          </div>
        )}
        {booked > 0 && <p className="hint">If you move the time, everyone booked gets a message and their reminders are sent again.</p>}
        {state && (
          <p className={state.ok ? "notice notice-good" : "error"} role={state.ok ? "status" : "alert"}>
            {state.message}
          </p>
        )}
        <div className="form-actions">
          <button className="btn primary" type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save date"}
          </button>
        </div>
      </form>
    </details>
  );
}
