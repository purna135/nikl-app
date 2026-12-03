"use client";

import { useEffect } from "react";

/** Last resort when even the site's layout breaks: plain HTML, no fonts or shared styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en-IN">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, padding: 24 }}>
        <div style={{ maxWidth: 360, textAlign: "center" }} role="alert">
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p>Nikl didn&apos;t load properly. Try again, or come back in a minute.</p>
          <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 18px", borderRadius: 12, border: 0, fontWeight: 600 }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
