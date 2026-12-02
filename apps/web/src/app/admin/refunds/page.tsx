import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatPaise, formatTimeAgo } from "@nikl/utils";
import { isPlatformAdmin, requireUser } from "@/lib/auth";
import { DashSkeleton, OrganizerHeader, Pill } from "@/components/organizer-ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { retryRefundAction, sendRefundsAction } from "../actions";

export const metadata: Metadata = { title: "Refunds" };

export default function RefundsPage() {
  return (
    <>
      <OrganizerHeader section="Nikl admin" />
      <main className="wrap dash">
        <nav className="club-switch" aria-label="Admin pages" style={{ marginBottom: 16 }}>
          <Link href="/admin/clubs">Club pages</Link>
          <Link href="/admin/moderation">Moderation</Link>
          <Link href="/admin/refunds" aria-current="page">
            Refunds
          </Link>
        </nav>
        <h1>Refunds</h1>
        <Suspense fallback={<DashSkeleton />}>
          <Refunds />
        </Suspense>
      </main>
    </>
  );
}

/** "3h" etc.; runs per request after the login check. */
const ago = (iso: string) => formatTimeAgo(iso);

const TONE = { pending: "warn", processed: "good", failed: "bad" } as const;
const LABEL = { pending: "On its way", processed: "Refunded", failed: "Needs a look" } as const;

/**
 * Every refund (DECISIONS.md P30): cancelled dates, club refunds and late payments. The payments server
 * function sends them to Razorpay; failed ones wait here. Check a failed one in the Razorpay dashboard
 * (Payments → the payment id) before sending it again, so nobody is refunded twice.
 */
async function Refunds() {
  const { supabase } = await requireUser("/admin/refunds");
  if (!(await isPlatformAdmin(supabase))) {
    return <p className="notice notice-bad">Only Nikl admins can see this page.</p>;
  }
  const { data, error } = await supabase.rpc("admin_refunds");
  if (error) return <p className="notice notice-bad">Couldn&apos;t load refunds. Refresh to try again.</p>;
  const rows = data ?? [];
  const waiting = rows.filter((r) => r.status === "pending" && !r.provider_refund_id).length;

  return (
    <div className="stack" style={{ marginTop: 16 }}>
      <section className="panel">
        <div className="section-head">
          <p className="muted" style={{ margin: 0 }}>
            {waiting === 0 ? "No refunds waiting to be sent." : `${waiting} refund${waiting > 1 ? "s" : ""} waiting to be sent.`}
          </p>
          <form action={sendRefundsAction}>
            <button type="submit" className="btn" disabled={waiting === 0}>
              Send now
            </button>
          </form>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Refunds are sent right after a club refunds or cancels. Ones that couldn&apos;t be sent are tried again (up to 5 times) when you
          press Send now. Before retrying a failed one, find the payment in the Razorpay dashboard and check it wasn&apos;t refunded there.
        </p>
      </section>

      <section className="panel">
        {rows.length === 0 ? (
          <div className="empty">
            <p>No refunds yet.</p>
          </div>
        ) : (
          <ul className="date-list">
            {rows.map((r) => {
              const status = r.status as keyof typeof LABEL;
              return (
                <li key={r.refund_id}>
                  <div className="date-main">
                    <strong>
                      {formatPaise(r.amount_paise, { zeroAsFree: false })} · {r.event_title}
                    </strong>
                    <span className="muted small">
                      {r.guest_username ? `@${r.guest_username}` : "Guest"} · {r.reason ?? "Refund"} · {ago(r.created_at)}
                      {r.provider === "mock" ? " · pretend payment" : ""}
                      {r.provider_refund_id ? ` · ${r.provider_refund_id}` : ""}
                      {r.attempts > 0 && r.status !== "processed" ? ` · tried ${r.attempts}×` : ""}
                    </span>
                    {r.last_error && <span className="small" style={{ color: "var(--like)" }}>{r.last_error}</span>}
                  </div>
                  <span className="date-side">
                    <Pill tone={TONE[status] ?? "muted"}>{LABEL[status] ?? r.status}</Pill>
                    {r.status === "failed" && (
                      <form action={retryRefundAction}>
                        <input type="hidden" name="refundId" value={r.refund_id} />
                        <ConfirmSubmit
                          className="link"
                          message="Did you check in the Razorpay dashboard that this payment wasn't refunded already? Send the refund again?">
                          Send again
                        </ConfirmSubmit>
                      </form>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
