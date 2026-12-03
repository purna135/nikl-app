import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Account deleted", robots: { index: false } };

export default function AccountDeletedPage() {
  return (
    <>
      <SiteHeader />
      <main className="wrap auth">
        <div className="card" style={{ textAlign: "center" }}>
          <h1>Your account is deleted</h1>
          <p>Thanks for being part of Nikl. You can come back any time with a new account.</p>
          <Link href="/explore" className="btn primary block">
            Explore events
          </Link>
        </div>
      </main>
    </>
  );
}
