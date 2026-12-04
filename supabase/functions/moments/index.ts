// Moments: short vertical videos by people and clubs (DECISIONS.md P49), hosted by Cloudflare Stream.
//
// With the person's login (Authorization: Bearer <access token>):
//   POST { action: "start", clubId?, eventId?, caption? }  → { momentId, uploadUrl }
//        The app then uploads the video file straight to Cloudflare (multipart field "file").
//   POST { action: "check", momentId }                      → { status }  (asks Cloudflare; "ready" once it plays)
//   POST { action: "delete", momentId }                     → { deleted: true }
//   POST { action: "purge", momentId }   (Nikl admins)      → { purged: true }  removes a removed Moment's video
// Cloudflare calls the same URL when a video is ready or failed (header Webhook-Signature).
// Without the Cloudflare settings it answers { error: "off", message } and nothing is uploaded.
//
// Settings (Supabase secrets, or supabase/functions/.env locally; never in git):
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_TOKEN (an API token with Stream: Edit),
//   CLOUDFLARE_STREAM_WEBHOOK_SECRET (from setting the Stream webhook to this function's URL)
// verify_jwt = false in config.toml: logins are checked here (auth.getUser); webhooks by signature.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const ACCOUNT = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") ?? "";
const TOKEN = Deno.env.get("CLOUDFLARE_STREAM_TOKEN") ?? "";
const WEBHOOK_SECRET = Deno.env.get("CLOUDFLARE_STREAM_WEBHOOK_SECRET") ?? "";
const ON = Boolean(ACCOUNT && TOKEN);
const STREAM = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/stream`;
/** Moments are short: at most a minute. */
const MAX_SECONDS = 60;

const admin = createClient(URL_, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const problem = (message: string, status = 200, error = "moments") => json({ error, message }, status);

const encoder = new TextEncoder();
async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function cloudflare(path: string, init: RequestInit = {}) {
  const res = await fetch(`${STREAM}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    console.error("cloudflare stream error:", res.status, JSON.stringify(body?.errors ?? body).slice(0, 300));
    throw new Error("stream");
  }
  return body.result;
}

type Video = { uid?: string; readyToStream?: boolean; status?: { state?: string }; playback?: { hls?: string }; thumbnail?: string; duration?: number; meta?: { moment_id?: string } };

/** Saves what Cloudflare says about a video. */
async function record(momentId: string, video: Video): Promise<string> {
  const state = video.status?.state;
  const status = video.readyToStream ? "ready" : state === "error" ? "failed" : state === "pendingupload" ? "uploading" : "processing";
  const { error } = await admin.rpc("moment_video", {
    p_moment_id: momentId,
    p_video_id: video.uid ?? null,
    p_status: status,
    p_playback_url: video.readyToStream ? (video.playback?.hls ?? null) : null,
    p_thumbnail_url: video.thumbnail ?? null,
    p_duration: typeof video.duration === "number" && video.duration > 0 ? video.duration : null,
  });
  if (error) throw error;
  return status;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return problem("Use POST.", 405, "method");

  // Cloudflare's webhook: "time=<unix>,sig1=<hex>" over "<time>.<body>".
  const signature = req.headers.get("Webhook-Signature");
  if (signature) {
    const raw = await req.text();
    const parts = Object.fromEntries(signature.split(",").map((p) => p.split("=") as [string, string]));
    if (!WEBHOOK_SECRET || !parts.time || !parts.sig1) return problem("Not set up.", 401, "webhook");
    if (Math.abs(Date.now() / 1000 - Number(parts.time)) > 600) return problem("Too old.", 401, "webhook");
    if (!sameText(await hmacHex(WEBHOOK_SECRET, `${parts.time}.${raw}`), parts.sig1)) return problem("Bad signature.", 401, "webhook");
    let video: Video = {};
    try {
      video = JSON.parse(raw);
    } catch {
      return problem("Bad body.", 400, "webhook");
    }
    const momentId = video.meta?.moment_id;
    if (momentId && /^[0-9a-f-]{36}$/.test(momentId)) await record(momentId, video).catch((e) => console.error("moments webhook:", e));
    return json({ ok: true });
  }

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error: authError } = token ? await admin.auth.getUser(token) : { data: null, error: true };
  if (authError || !who?.user) return problem("Log in again, then try once more.", 401, "login");

  let body: { action?: string; momentId?: string; clubId?: string | null; eventId?: string | null; caption?: string | null } = {};
  try {
    body = await req.json();
  } catch {
    // fall through to the action check
  }
  const asUser = createClient(URL_, req.headers.get("apikey") || ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const friendly = (error: { code?: string; message?: string }) =>
    ["22023", "42501", "P0001"].includes(error.code ?? "") && error.message
      ? problem(error.message)
      : (console.error("moments db error:", error.code, error.message), problem("Something went wrong on our side. Please try again in a minute.", 500, "server"));

  if (body.action === "start") {
    if (!ON) return problem("Moments aren’t switched on yet. Nikl is setting up video.", 200, "off");
    const { data: momentId, error } = await asUser.rpc("start_moment", {
      p_club_id: body.clubId ?? null,
      p_event_id: body.eventId ?? null,
      p_caption: body.caption ?? null,
    });
    if (error || !momentId) return friendly(error ?? {});
    try {
      const upload = await cloudflare("/direct_upload", {
        method: "POST",
        body: JSON.stringify({ maxDurationSeconds: MAX_SECONDS, meta: { moment_id: momentId }, requireSignedURLs: false }),
      });
      await admin.rpc("moment_video", { p_moment_id: momentId, p_video_id: upload.uid, p_status: "uploading" });
      return json({ momentId, uploadUrl: upload.uploadURL });
    } catch {
      await admin.rpc("moment_video", { p_moment_id: momentId, p_video_id: null, p_status: "failed" });
      return problem("Couldn’t start the upload. Try again in a minute.", 502, "server");
    }
  }

  if (body.action === "purge") {
    // After a Nikl admin removes a Moment (moderate_content), its video stops playing everywhere.
    const momentId = body.momentId ?? "";
    if (!/^[0-9a-f-]{36}$/.test(momentId)) return problem("Unknown Moment.", 400, "moments");
    const { data: isAdmin } = await asUser.rpc("is_platform_admin");
    if (isAdmin !== true) return problem("Only Nikl admins can do that.", 403, "forbidden");
    const { data: m } = await admin.from("moments").select("video_id, provider, moderation_status").eq("id", momentId).maybeSingle();
    if (!m || m.moderation_status !== "rejected") return problem("Only removed Moments can be purged.", 400, "moments");
    if (m.video_id && m.provider === "cloudflare" && ON) await cloudflare(`/${m.video_id}`, { method: "DELETE" }).catch(() => undefined);
    await admin.from("moments").update({ playback_url: null, thumbnail_url: null }).eq("id", momentId);
    return json({ purged: true });
  }

  if (body.action === "check" || body.action === "delete") {
    const momentId = body.momentId ?? "";
    if (!/^[0-9a-f-]{36}$/.test(momentId)) return problem("Unknown Moment.", 400, "moments");
    if (body.action === "delete") {
      const { data: videoId, error } = await asUser.rpc("delete_moment", { p_moment_id: momentId });
      if (error) return friendly(error);
      if (videoId && ON) await cloudflare(`/${videoId}`, { method: "DELETE" }).catch(() => undefined);
      return json({ deleted: true });
    }
    // Only the person who posted it asks for its progress.
    const { data: mine } = await admin.from("moments").select("video_id, status, created_by").eq("id", momentId).maybeSingle();
    if (!mine || mine.created_by !== who.user.id) return problem("Unknown Moment.", 404, "moments");
    if (mine.status === "ready" || mine.status === "failed" || !mine.video_id || !ON) return json({ status: mine.status });
    try {
      const video = await cloudflare(`/${mine.video_id}`);
      return json({ status: await record(momentId, video) });
    } catch {
      return json({ status: mine.status });
    }
  }

  return problem("Unknown action.", 400, "action");
});
