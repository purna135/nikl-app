import type { ReactNode } from "react";
import { LEGAL } from "@/lib/legal";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

/** The shared frame for the privacy notice, terms and refund policy. */
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="wrap legal">
        <h1>{title}</h1>
        <p className="lead">{intro}</p>
        <p className="muted small">
          Last updated {LEGAL.updated}. This is the version for Nikl&apos;s beta; a lawyer is checking it before launch.
        </p>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

/** "Write to …" with the grievance officer's details, or a note that they're coming. */
export function GrievanceContact() {
  if (!LEGAL.grievanceEmail) {
    return <p>Nikl&apos;s grievance officer&apos;s name and email will be listed here before launch.</p>;
  }
  return (
    <p>
      Write to {LEGAL.grievanceName ? <>{LEGAL.grievanceName}, </> : null}Nikl&apos;s grievance officer, at{" "}
      <a href={`mailto:${LEGAL.grievanceEmail}`}>{LEGAL.grievanceEmail}</a>.
    </p>
  );
}
