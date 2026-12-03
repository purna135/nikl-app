"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Shown when a page breaks. Calm words, a retry, and the details only in the console. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="wrap auth">
      <div className="card" style={{ textAlign: "center" }} role="alert">
        <h1>Something went wrong</h1>
        <p>This page didn&apos;t load properly. Try again, or come back in a minute.</p>
        <button type="button" className="btn primary block" onClick={reset}>
          Try again
        </button>
        <Link href="/" className="btn block">
          Go home
        </Link>
      </div>
    </main>
  );
}
