// Push notifications (DECISIONS.md P33, T33).
//
// The database decides what to push and when (notification_push_rules); a pg_cron job calls this
// function every minute while pushes are due (kick_push, through pg_net). It claims due pushes,
// sends them through Expo's push service (which delivers to Android via FCM and to iPhones via APNs),
// and records the result. Tokens Expo reports as dead (app removed) are deleted.
//
//   POST {}  with header x-cron-secret: <CRON_SECRET>    → { sent, failed }
//
// Settings (Supabase secrets, or supabase/functions/.env locally; never in git):
//   PUSH_MODE=expo|log    expo: really send; log: only print (local development); unset = off
//   CRON_SECRET           shared with the database (Vault secret "nikl_cron_secret")
//   EXPO_ACCESS_TOKEN     optional, if "enhanced push security" is switched on in the Expo account
// Runs without Supabase login checks (verify_jwt = false in config.toml): the shared secret proves
// the caller is our own database.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const RAW_MODE = Deno.env.get("PUSH_MODE");
const MODE: "expo" | "log" | "off" = RAW_MODE === "expo" ? "expo" : RAW_MODE === "log" ? "log" : "off";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Constant-time comparison, so the secret can't be guessed byte by byte. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type Due = { notification_id: string; tokens: string[] | null; title: string; body: string; path: string; badge: number };
type Message = { to: string; title: string; body: string; data: { path: string; id: string }; sound: "default"; badge: number; channelId: string; priority: "high" };
type Ticket = { status: "ok" | "error"; message?: string; details?: { error?: string } };

/** Sends up to 100 messages; returns one ticket per message (in order), or null if Expo couldn't be reached. */
async function sendToExpo(messages: Message[]): Promise<Ticket[] | null> {
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(messages),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(body?.data)) {
      console.error("expo push failed:", res.status, JSON.stringify(body?.errors ?? body).slice(0, 300));
      return null;
    }
    return body.data as Ticket[];
  } catch (e) {
    console.error("expo push unreachable:", e instanceof Error ? e.message : e);
    return null;
  }
}

async function sendRound(): Promise<{ sent: number; failed: number; more: boolean }> {
  const { data, error } = await admin.rpc("claim_pushes", { p_limit: 100 });
  if (error) throw new Error(`claim_pushes: ${error.message}`);
  const rows = (data ?? []) as Due[];
  if (rows.length === 0) return { sent: 0, failed: 0, more: false };

  const messages: Message[] = [];
  const owner: string[] = []; // notification id per message
  for (const row of rows) {
    for (const to of row.tokens ?? []) {
      messages.push({
        to,
        title: row.title,
        body: row.body,
        data: { path: row.path, id: row.notification_id },
        sound: "default",
        badge: row.badge,
        channelId: "default",
        priority: "high",
      });
      owner.push(row.notification_id);
    }
  }

  // Per notification: delivered to at least one phone? which tokens are dead? the last error.
  const outcome = new Map<string, { ok: boolean; dead: string[]; error: string | null }>();
  for (const row of rows) outcome.set(row.notification_id, { ok: false, dead: [], error: null });

  for (let start = 0; start < messages.length; start += 100) {
    const batch = messages.slice(start, start + 100);
    if (MODE === "log") {
      batch.forEach((m) => console.log(`push (log mode) → ${m.to.slice(0, 24)}…: ${m.title} · ${m.body} [${m.data.path}]`));
      batch.forEach((_, i) => (outcome.get(owner[start + i])!.ok = true));
      continue;
    }
    const tickets = await sendToExpo(batch);
    batch.forEach((m, i) => {
      const o = outcome.get(owner[start + i])!;
      const t = tickets?.[i];
      if (!t) o.error = "Couldn't reach Expo";
      else if (t.status === "ok") o.ok = true;
      else {
        o.error = t.details?.error ?? t.message ?? "error";
        if (t.details?.error === "DeviceNotRegistered") o.dead.push(m.to);
      }
    });
  }

  let sent = 0;
  let failed = 0;
  for (const [id, o] of outcome) {
    if (o.ok) sent++;
    else failed++;
    const { error: saveError } = await admin.rpc("push_result", {
      p_notification_id: id,
      p_ok: o.ok,
      p_error: o.ok ? null : o.error,
      p_dead_tokens: o.dead.length ? o.dead : null,
    });
    if (saveError) console.error("push_result failed:", id, saveError.message);
  }
  return { sent, failed, more: rows.length === 100 };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const given = req.headers.get("x-cron-secret") ?? "";
  if (!CRON_SECRET || !sameText(given, CRON_SECRET)) return json({ error: "forbidden" }, 403);
  if (MODE === "off") return json({ sent: 0, failed: 0, note: "Push is off (PUSH_MODE not set)." });

  let sent = 0;
  let failed = 0;
  try {
    // A few rounds per call at most; the timer calls again next minute.
    for (let round = 0; round < 5; round++) {
      const r = await sendRound();
      sent += r.sent;
      failed += r.failed;
      if (!r.more) break;
    }
  } catch (e) {
    console.error("push error:", e instanceof Error ? e.message : e);
    return json({ sent, failed, error: "server" }, 500);
  }
  return json({ sent, failed });
});
