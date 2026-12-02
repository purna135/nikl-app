"use client";

import type { ReactNode } from "react";

/** A submit button that asks first, for things that can't be undone (refunds, cancelling dates). */
export function ConfirmSubmit({ message, className, children }: { message: string; className?: string; children: ReactNode }) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}>
      {children}
    </button>
  );
}
