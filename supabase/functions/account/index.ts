// Delete my account (DECISIONS.md P41; DPDP Act and Google Play's account deletion rule).
//
//   POST { action: "delete" }   with the person's own login (Authorization: Bearer <access token>)
//     → { deleted: true }  or  { error: "account", message }  (a friendly reason, e.g. an upcoming paid ticket)
//
// 1. The database (delete_my_account, run as the person) removes what they shared and blanks the profile;
//    bookings, tickets and payments stay as money records ("Deleted account").
// 2. Their personal photo files are deleted from storage, and their Moments' videos at Cloudflare.
// 3. The login is removed (Supabase's soft delete: the phone number is scrubbed, sessions end), so the
//    same number can sign up fresh later.
// Every step is safe to repeat. verify_jwt = false in config.toml: the login is checked here with
// auth.getUser, like the payments function does for refunds.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const admin = createClient(URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method", message: "Use POST." }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error: authError } = token ? await admin.auth.getUser(token) : { data: null, error: true };
  if (authError || !who?.user) return json({ error: "login", message: "Log in again, then try once more." }, 401);
  const userId = who.user.id;

  let body: { action?: string } = {};
  try {
    body = await req.json();
  } catch {
    // fall through to the action check
  }
  if (body.action !== "delete") return json({ error: "action", message: "Unknown action." }, 400);

  // Run the database step as the person, so auth.uid() is theirs.
  // The app's own public key (publishable or anon) from the request, else the project's anon key.
  const asUser = createClient(URL, req.headers.get("apikey") || ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: paths, error } = await asUser.rpc("delete_my_account");
  if (error) {
    if ((error.code === "22023" || error.code === "42501") && error.message) {
      return json({ error: "account", message: error.message });
    }
    console.error("account delete db error:", error.code, error.message);
    return json({ error: "server", message: "Something went wrong on our side. Please try again in a minute." }, 500);
  }

  const list: unknown[] = paths ?? [];
  const files = list.filter((p): p is string => typeof p === "string" && p.startsWith(`${userId}/`));
  // Personal Moments' videos at the video service ("cloudflare:<video id>").
  const videos = list
    .filter((p): p is string => typeof p === "string" && p.startsWith("cloudflare:"))
    .map((p) => p.slice("cloudflare:".length))
    .filter((id) => /^[A-Za-z0-9]+$/.test(id));
  const cfAccount = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") ?? "";
  const cfToken = Deno.env.get("CLOUDFLARE_STREAM_TOKEN") ?? "";
  if (cfAccount && cfToken) {
    for (const id of videos) {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/stream/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${cfToken}` },
      }).catch(() => null);
      if (!res?.ok) console.error("account delete: video not removed at Cloudflare:", id);
    }
  } else if (videos.length > 0) {
    console.error("account delete: Cloudflare not configured; videos left:", videos.join(","));
  }
  for (let i = 0; i < files.length; i += 100) {
    const { error: removeError } = await admin.storage.from("post-media").remove(files.slice(i, i + 100));
    // Not fatal: the database no longer points at them; log so they can be cleaned up.
    if (removeError) console.error("account delete storage error:", removeError.message);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId, true);
  if (deleteError) {
    console.error("account delete auth error:", deleteError.message);
    return json({ error: "server", message: "Your things are deleted, but logging you out everywhere failed. Please try again." }, 500);
  }
  return json({ deleted: true });
});
