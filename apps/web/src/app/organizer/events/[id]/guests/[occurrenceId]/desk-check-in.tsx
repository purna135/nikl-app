"use client";

import { useActionState, useEffect, useRef } from "react";
import { deskCheckInAction, type CheckInResult } from "../../../../actions";

/** Type a ticket code (or plug in a USB QR scanner, which types it) and press Enter. */
export function DeskCheckIn({ occurrenceId }: { occurrenceId: string }) {
  const [result, action, pending] = useActionState<CheckInResult, FormData>(deskCheckInAction, null);
  const input = useRef<HTMLInputElement>(null);

  // Ready for the next guest straight away; a code that didn't work stays, so it can be corrected.
  useEffect(() => {
    if (!pending && input.current) {
      if (result?.tone !== "bad") input.current.value = "";
      input.current.focus();
    }
  }, [pending, result]);

  return (
    <form action={action} className="form stack" style={{ gap: 10 }}>
      <input type="hidden" name="occurrenceId" value={occurrenceId} />
      <label htmlFor="code" className="field-label">
        Ticket code
      </label>
      <div className="inline-row">
        <input
          ref={input}
          id="code"
          name="code"
          className="input mono"
          placeholder="NKL-7K2QX9"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={120}
          required
        />
        <button type="submit" className="btn primary" disabled={pending}>
          {pending ? "Checking…" : "Check in"}
        </button>
      </div>
      {result && (
        <div className={`checkin-result tone-${result.tone}`} role="status" aria-live="polite">
          <strong>{result.title}</strong>
          {result.detail && <span>{result.detail}</span>}
        </div>
      )}
    </form>
  );
}
