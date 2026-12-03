#!/usr/bin/env node
// Test accounts for every kind of Nikl account, on the LOCAL database only.
//
//   pnpm db:accounts        (needs the local database: pnpm db:start)
//
// Every number logs in with the code 123456 (they're listed under [auth.sms.test_otp] in
// supabase/config.toml, so no text message is sent). Safe to run again: it only adds what's missing.
// Run it again after `pnpm db:reset`, which wipes accounts.

import { execFileSync, execSync } from "node:child_process";

const CONTAINER = process.env.NIKL_DB_CONTAINER ?? "supabase_db_nikl";

/** phone (no +), username, name, what the account is for */
export const ACCOUNTS = [
  { phone: "919876543210", username: "nikl.admin", name: "Nikl Admin", kind: "Nikl admin: approves clubs, checks posts, refunds, features events" },
  { phone: "919000000001", username: "test.owner", name: "Owner Test", kind: "Club owner of Nikl Test Club: everything, including adding admins" },
  { phone: "919000000002", username: "test.manager", name: "Manager Test", kind: "Club admin of Nikl Test Club: events, posts, money, refunds; adds door staff, not admins" },
  { phone: "919000000003", username: "test.door", name: "Door Test", kind: "Door staff of Nikl Test Club: check-in only" },
  { phone: "919000000004", username: "test.guest", name: "Guest Test", kind: "Regular person: has an RSVP ticket, follows clubs, friends with test.friend" },
  { phone: "919000000005", username: "test.friend", name: "Friend Test", kind: "Regular person: friends with test.guest, going to the same run" },
  { phone: "919000000006", username: "test.newclub", name: "New Club Test", kind: "Owner of a club page still waiting for approval" },
  { phone: "919999999999", username: null, name: null, kind: "Brand-new person: no profile yet (try sign-up and the 18+ check)" },
];

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], {
    input: sql,
    encoding: "utf8",
  }).trim();
}

function localKeys() {
  const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const get = (name) => (out.match(new RegExp(`^${name}="?([^"\\n]+)"?`, "m")) ?? [])[1];
  const url = get("API_URL");
  const key = get("SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Couldn't read the local Supabase keys. Is the database running (pnpm db:start)?");
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error(`Not a local database: ${url}`);
  return { url, key };
}

async function ensureUser(api, phone) {
  const existing = psql(`select id from auth.users where phone = '${phone}' and deleted_at is null limit 1;`);
  if (existing) return existing;
  const res = await fetch(`${api.url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: api.key, Authorization: `Bearer ${api.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ phone, phone_confirm: true }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Couldn't create ${phone}: ${body.msg ?? body.message ?? res.status}`);
  return body.id;
}

const asUser = (id, sql) => `begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "${id}", "role": "authenticated"}', true);
${sql}
commit;`;

async function main() {
  const api = localKeys();
  const ids = {};
  for (const a of ACCOUNTS) ids[a.phone] = await ensureUser(api, a.phone);
  const [admin, owner, manager, door, guest, friend, newclub] = ACCOUNTS.map((a) => ids[a.phone]);

  // Profiles (only filled where still empty, so your own edits stay)
  for (const a of ACCOUNTS) {
    if (!a.username) continue;
    psql(`update public.profiles set username = '${a.username}', name = '${a.name}', area = 'Patia',
            interests = '{music,fitness,food}'
          where id = '${ids[a.phone]}' and username is null
            and not exists (select 1 from public.profiles p where p.username = '${a.username}');
          update public.profiles_private set dob_year = 1999 where id = '${ids[a.phone]}' and dob_year is null;`);
  }
  psql(`insert into public.platform_admins (user_id) values ('${admin}') on conflict do nothing;`);

  // Nikl Test Club with a team: owner, admin, door staff
  if (!psql(`select id from public.clubs where handle = 'nikl.test.club';`)) {
    psql(asUser(owner, `select public.create_club('Nikl Test Club', 'nikl.test.club', 'music', null, 'Patia', 'A club for trying Nikl.');`));
  }
  const club = psql(`update public.clubs set review_status = 'approved' where handle = 'nikl.test.club' returning id;`);
  psql(`insert into public.club_members (club_id, user_id, role, status) values
          ('${club}', '${owner}', 'owner', 'active'),
          ('${club}', '${manager}', 'admin', 'active'),
          ('${club}', '${door}', 'checkin', 'active')
        on conflict (club_id, user_id) do nothing;`);

  // Upcoming events: a free run, a paid gig, a women-only workshop (made again once they're over)
  const upcoming = Number(psql(`select count(*) from public.events e join public.event_occurrences o on o.event_id = e.id
                                where e.club_id = '${club}' and o.starts_at > now() + interval '1 day';`));
  if (upcoming === 0) {
    psql(asUser(owner, `
      select public.create_event('${club}', 'Test Sunrise Run', 'fitness', date_trunc('day', now()) + interval '7 days 30 minutes',
        p_venue_name => 'Patia Big Bazaar', p_venue_area => 'Patia', p_capacity => 30, p_publish => true,
        p_venue_lat => 20.3540, p_venue_lng => 85.8190);
      select public.create_event('${club}', 'Test Rooftop Gig', 'music', date_trunc('day', now()) + interval '9 days 14 hours',
        p_venue_name => 'Rooftop', p_venue_area => 'Saheed Nagar', p_publish => true,
        p_tiers => '[{"name": "Early bird", "price_paise": 19900, "quantity": 20}, {"name": "Regular", "price_paise": 29900, "quantity": 40}]',
        p_venue_lat => 20.2900, p_venue_lng => 85.8450);
      select public.create_event('${club}', 'Test Women''s Pottery Hour', 'art', date_trunc('day', now()) + interval '10 days 11 hours',
        p_venue_name => 'Studio', p_venue_area => 'Jaydev Vihar', p_capacity => 12, p_publish => true,
        p_tiers => '[{"name": "Seat", "price_paise": 49900, "quantity": 12}]',
        p_venue_lat => 20.2980, p_venue_lng => 85.8180);`));
    psql(`update public.events set women_only = true where club_id = '${club}' and title = 'Test Women''s Pottery Hour';`);
  }

  // Guest and friend follow each other and the club, and both RSVP to the run
  psql(`insert into public.follows (follower_id, target_type, target_id) values
          ('${guest}', 'user', '${friend}'), ('${friend}', 'user', '${guest}'),
          ('${guest}', 'club', '${club}'), ('${friend}', 'club', '${club}')
        on conflict do nothing;`);
  const run = psql(`select o.id || '|' || t.id from public.events e join public.event_occurrences o on o.event_id = e.id
                    join public.ticket_tiers t on t.occurrence_id = o.id
                    where e.club_id = '${club}' and e.title = 'Test Sunrise Run' and o.starts_at > now()
                    order by o.starts_at limit 1;`);
  if (run) {
    const [occ, tier] = run.split("|");
    for (const person of [guest, friend]) {
      const has = psql(`select 1 from public.bookings where user_id = '${person}' and occurrence_id = '${occ}' and status = 'confirmed';`);
      if (!has) {
        psql(asUser(person, `select * from public.hold_booking('${occ}', '[{"tier_id": "${tier}", "qty": 1}]'::jsonb);`));
      }
    }
  }

  // A club page still waiting for approval
  if (!psql(`select id from public.clubs where handle = 'waiting.test.club';`)) {
    psql(asUser(newclub, `select public.create_club('Waiting Test Club', 'waiting.test.club', 'art', null, 'Nayapalli', 'Waiting for a Nikl admin.');`));
  }

  console.log("\nTest accounts (local only). Every number uses the code 123456.\n");
  for (const a of ACCOUNTS) {
    const digits = a.phone.slice(2);
    const shown = `${digits.slice(0, 5)} ${digits.slice(5)}`;
    const username = psql(`select coalesce(username, '(no profile yet)') from public.profiles where id = '${ids[a.phone]}';`);
    console.log(`  ${shown}  ${username.padEnd(18)} ${a.kind}`);
  }
  console.log("");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
