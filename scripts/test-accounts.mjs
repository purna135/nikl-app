#!/usr/bin/env node
// Three test logins (user, organizer, Nikl admin) and plenty of sample data, on the LOCAL
// database only.
//
//   pnpm db:accounts        (needs the local database: pnpm db:start)
//
// Every number logs in with the code 123456 (they're listed under [auth.sms.test_otp] in
// supabase/config.toml, so no text message is sent). Safe to run again: it only adds what's
// missing, and moves the sample events to the coming days each time. Run it again after
// `pnpm db:reset`, which wipes accounts.

import { execFileSync, execSync } from "node:child_process";

const CONTAINER = process.env.NIKL_DB_CONTAINER ?? "supabase_db_nikl";

/** phone (no +), username, name, what the account is for */
export const ACCOUNTS = [
  { phone: "917000000002", username: "test.user", name: "Riya Test", kind: "User: books events, follows clubs, posts and shares plans" },
  { phone: "917000000001", username: "test.organizer", name: "Arjun Test", kind: "Organizer: runs Nikl Test Club and Patia Pacers (switch between them on You)" },
  { phone: "919876543210", username: "nikl.admin", name: "Nikl Admin", kind: "Nikl admin: approves clubs, checks posts and profiles, refunds, features events" },
];

/** Test logins made by earlier versions of this script; removed so only the three above remain. */
const OLD_PHONES = ["917000000003", "917000000004", "917000000005", "917000000006"];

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

/** SQL run as a signed-in person (their own rules apply). */
const asUser = (id, sql) => `begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "${id}", "role": "authenticated"}', true);
${sql}
commit;`;

/** Removes the test logins earlier versions made (and what they booked, posted and created). */
function removeOldAccounts() {
  const list = OLD_PHONES.map((p) => `'${p}'`).join(", ");
  psql(`do $$
  declare ids uuid[] := array(select id from auth.users where phone in (${list}));
  begin
    if cardinality(ids) = 0 then return; end if;
    delete from public.tickets where user_id = any(ids);
    delete from public.bookings where user_id = any(ids);
    delete from public.tickets t using public.event_occurrences o, public.events e, public.clubs c
      where t.occurrence_id = o.id and o.event_id = e.id and e.club_id = c.id and c.created_by = any(ids);
    delete from public.bookings b using public.event_occurrences o, public.events e, public.clubs c
      where b.occurrence_id = o.id and o.event_id = e.id and e.club_id = c.id and c.created_by = any(ids);
    delete from public.clubs where created_by = any(ids);
    delete from public.audit_log where actor_id = any(ids);
    delete from auth.users where id = any(ids);
  end $$;`);
}

/** The built-in sample events (seed.sql) move to the coming days, a week at a time, so Explore and Home stay full. */
function refreshSampleWeek() {
  psql(`
    update public.event_occurrences o
    set starts_at = o.starts_at + make_interval(days => 7 * ceil(extract(epoch from now() - o.starts_at) / 604800)::int),
        ends_at   = o.ends_at   + make_interval(days => 7 * ceil(extract(epoch from now() - o.starts_at) / 604800)::int)
    where o.event_id::text like 'e0000000-%' and o.starts_at < now() + interval '2 hours'
      and o.status = 'scheduled'
      and not exists (select 1 from public.bookings b where b.occurrence_id = o.id and b.status in ('confirmed', 'checked_in'));
    update public.stories set expires_at = now() + interval '14 days'
    where id::text like '50000000-%';`);
}

const DAY = (d, hhmm) => `date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '${d} days ${hhmm}'`;
const IST = (d, hhmm) => `((${DAY(d, hhmm)}) at time zone 'Asia/Kolkata')`;

// ---------------------------------------------------------------------------------------------
// More to look at (founder, 8 Dec 2026): sample people (they can't log in), who follow each other
// and test.user, RSVP, post, share plans, like and comment; posts and stories from the sample
// clubs; more Moments; an extra date; more featured events. Safe to run again: fixed ids, and
// stories and featured events are moved forward each time.
// ---------------------------------------------------------------------------------------------

/** id, phone (no login code, so these can't sign in), username, name, area, interests */
const PEOPLE = [
  ["d1000000-0000-4000-8000-000000000001", "918000000001", "sneha.p", "Sneha Patnaik", "Saheed Nagar", "{music,art,food}"],
  ["d1000000-0000-4000-8000-000000000002", "918000000002", "rahul.m", "Rahul Mishra", "Patia", "{fitness,outdoors,music}"],
  ["d1000000-0000-4000-8000-000000000003", "918000000003", "ananya.d", "Ananya Das", "Jaydev Vihar", "{art,books,food}"],
  ["d1000000-0000-4000-8000-000000000004", "918000000004", "kabir.s", "Kabir Sahoo", "Nayapalli", "{games,comedy,music}"],
  ["d1000000-0000-4000-8000-000000000005", "918000000005", "meera.j", "Meera Jena", "Patia", "{fitness,food,outdoors}"],
  ["d1000000-0000-4000-8000-000000000006", "918000000006", "vikram.r", "Vikram Rout", "Old Town", "{comedy,music,books}"],
];

/** The next upcoming date (and its cheapest ticket) of an event, found by title, as "occurrence|tier". */
const nextDate = (title, clubHandle) =>
  psql(`select o.id || '|' || coalesce(t.id::text, '') from public.events e
        join public.clubs c on c.id = e.club_id
        join public.event_occurrences o on o.event_id = e.id and o.status = 'scheduled' and o.starts_at > now()
        left join public.ticket_tiers t on t.occurrence_id = o.id
        where e.title = '${title.replace(/'/g, "''")}' and e.status = 'published'${clubHandle ? ` and c.handle = '${clubHandle}'` : ""}
        order by o.starts_at, t.price_paise nulls first limit 1;`);
/** The event (id) that has the next upcoming date with this title. */
const eventId = (title) =>
  psql(`select e.id from public.events e join public.event_occurrences o on o.event_id = e.id
        where e.title = '${title.replace(/'/g, "''")}' and e.status = 'published' and o.status = 'scheduled' and o.starts_at > now()
        order by o.starts_at limit 1;`);

function addMoreToSee({ user, organizer, club }) {
  // 1. The people
  for (const [id, phone, username, name, area, interests] of PEOPLE) {
    psql(`insert into auth.users (id, phone, aud, role, created_at) values ('${id}', '${phone}', 'authenticated', 'authenticated', now() - interval '20 days')
          on conflict (id) do nothing;
          update public.profiles set username = '${username}', name = '${name}', area = '${area}', interests = '${interests}',
            bio = case '${username}' when 'sneha.p' then 'Gigs, sketchbooks and street food.' when 'rahul.m' then 'Running Patia one sunrise at a time.'
                                      when 'kabir.s' then 'Board games > everything.' else null end
          where id = '${id}' and username is null;
          update public.profiles_private set dob_year = 2000 where id = '${id}' and dob_year is null;`);
  }
  const P = Object.fromEntries(PEOPLE.map(([id, , username]) => [username, id]));

  // 2. Who follows whom: test.user and Sneha, Rahul, Ananya are friends (follow each other);
  //    Meera and Kabir follow test.user (Follow back); everyone follows a few clubs.
  const pairs = [
    [user, P["sneha.p"]], [P["sneha.p"], user], [user, P["rahul.m"]], [P["rahul.m"], user], [user, P["ananya.d"]], [P["ananya.d"], user],
    [P["meera.j"], user], [P["kabir.s"], user], [P["sneha.p"], P["ananya.d"]], [P["ananya.d"], P["sneha.p"]], [P["rahul.m"], P["meera.j"]],
    [P["vikram.r"], P["sneha.p"]], [P["kabir.s"], P["vikram.r"]], [P["vikram.r"], organizer],
  ];
  psql(`insert into public.follows (follower_id, target_type, target_id) values
        ${pairs.map(([a, b]) => `('${a}', 'user', '${b}')`).join(", ")}
        on conflict do nothing;
        insert into public.follows (follower_id, target_type, target_id)
        select p.id, 'club', c.id from (values ${PEOPLE.map(([id]) => `('${id}'::uuid)`).join(", ")}) p(id)
        cross join public.clubs c
        where c.handle in ('nikl.test.club', 'patia.pacers', 'old.town.mic', 'terrace.sessions', 'clay.and.chai.studio')
          and (c.handle <> 'patia.pacers' or p.id in ('${P["rahul.m"]}', '${P["meera.j"]}'))
        on conflict do nothing;`);

  // 3. RSVPs (free events): friends going to the run and to board games, so "friends going" shows
  const rsvp = (person, title, clubHandle) => {
    const d = nextDate(title, clubHandle);
    if (!d) return;
    const [occ, tier] = d.split("|");
    if (!tier) return;
    if (psql(`select 1 from public.bookings where user_id = '${person}' and occurrence_id = '${occ}' and status in ('confirmed', 'checked_in');`)) return;
    try {
      psql(asUser(person, `select * from public.hold_booking('${occ}', '[{"tier_id": "${tier}", "qty": 1}]'::jsonb);`));
    } catch {
      // full, or a paid ticket: skip
    }
  };
  for (const who of ["sneha.p", "rahul.m", "meera.j"]) rsvp(P[who], "Sunrise Run & Chai", "nikl.test.club");
  for (const who of ["ananya.d", "kabir.s", "sneha.p"]) rsvp(P[who], "Board Games & Biryani", "nikl.test.club");

  // 4. Posts by people (about events) and by the sample clubs
  const gig = eventId("Rooftop Indie Night");
  const run = eventId("Sunrise Run & Chai");
  const games = eventId("Board Games & Biryani");
  const posts = [
    ["d2000000-0000-4000-8000-000000000001", "user", P["sneha.p"], gig, "Who else is coming to Rooftop Indie Night? 🎸", "3 hours"],
    ["d2000000-0000-4000-8000-000000000002", "user", P["rahul.m"], run, "Easy 5K this weekend, then chai. Come run with us 🏃", "7 hours"],
    ["d2000000-0000-4000-8000-000000000003", "user", P["kabir.s"], games, "Bringing Codenames. Biryani is on whoever loses 😄", "1 day"],
    ["d2000000-0000-4000-8000-000000000004", "user", P["ananya.d"], null, "Sunday sketching at Ekamra Kanan was so calm. Highly recommend.", "2 days"],
  ];
  const clubPosts = [
    ["d2000000-0000-4000-8000-000000000011", "old.town.mic", "Open Mic Night Vol. 14", "Sign-ups for Vol. 14 open at the door. Five minutes each, any language 🎤", "5 hours"],
    ["d2000000-0000-4000-8000-000000000012", "terrace.sessions", "Indie Night on the Terrace", "Three bands, one terrace, fairy lights. See you there ✨", "9 hours"],
    ["d2000000-0000-4000-8000-000000000013", "kalinga.trekkers", "Chilika Day Trip & Dolphin Spotting", "Bus leaves 6 AM sharp. Pack water, a cap and snacks 🐬", "1 day"],
    ["d2000000-0000-4000-8000-000000000014", "clay.and.chai.studio", "Pottery & Chai: Wheel Basics", "New wheel batch starting. Beginners very welcome 🏺", "2 days"],
    ["d2000000-0000-4000-8000-000000000015", "patia.pacers", "Full Moon 10K Night Run", "Full moon, cool air, 10K. Headlamps optional 🌕", "6 hours"],
  ];
  psql(`insert into public.posts (id, author_type, author_id, kind, caption, event_id, moderation_status, created_by, created_at)
        values ${posts
          .map(([id, type, author, ev, caption, ago]) => `('${id}', '${type}', '${author}', '${ev ? "event" : "photo"}', '${caption.replace(/'/g, "''")}', ${ev ? `'${ev}'` : "null"}, 'approved', '${author}', now() - interval '${ago}')`)
          .join(",\n               ")}
        on conflict (id) do nothing;`);
  for (const [id, handle, title, caption, ago] of clubPosts) {
    psql(`insert into public.posts (id, author_type, author_id, kind, caption, event_id, club_id, moderation_status, created_at)
          select '${id}', 'club', c.id, 'event', '${caption.replace(/'/g, "''")}',
                 (select e.id from public.events e where e.club_id = c.id and e.title = '${title.replace(/'/g, "''")}' order by e.created_at desc limit 1),
                 c.id, 'approved', now() - interval '${ago}'
          from public.clubs c where c.handle = '${handle}'
          on conflict (id) do nothing;`);
  }

  // 5. Stories: the sample clubs' next events, and people's "Your plans" (moved forward each run)
  const clubStories = [
    ["d3000000-0000-4000-8000-000000000001", "old.town.mic", "This week"],
    ["d3000000-0000-4000-8000-000000000002", "terrace.sessions", "Tonight"],
    ["d3000000-0000-4000-8000-000000000003", "kalinga.trekkers", "This weekend"],
    ["d3000000-0000-4000-8000-000000000004", "clay.and.chai.studio", "New batch"],
    ["d3000000-0000-4000-8000-000000000005", "sunday.flea.bbsr", "Sunday"],
  ];
  for (const [id, handle, kicker] of clubStories) {
    psql(`insert into public.stories (id, author_type, author_id, kind, event_id, template, moderation_status, expires_at, created_at)
          select '${id}', 'club', c.id, 'event_auto', o.event_id,
                 jsonb_build_object('kicker', '${kicker}', 'occurrence', o.id), 'approved', now() + interval '24 hours', now() - interval '2 hours'
          from public.clubs c
          join public.events e on e.club_id = c.id and e.status = 'published'
          join public.event_occurrences o on o.event_id = e.id and o.status = 'scheduled' and o.starts_at > now()
          where c.handle = '${handle}'
          order by o.starts_at limit 1
          on conflict (id) do update set expires_at = now() + interval '24 hours', created_at = now() - interval '2 hours',
            event_id = excluded.event_id, template = excluded.template;`);
  }
  const plans = [
    ["d3000000-0000-4000-8000-000000000011", P["sneha.p"], gig, "Front row, who's in? 🎶"],
    ["d3000000-0000-4000-8000-000000000012", P["rahul.m"], run, "6 AM. No excuses 😅"],
    ["d3000000-0000-4000-8000-000000000013", P["kabir.s"], games, "Game night!"],
  ];
  for (const [id, person, ev, note] of plans) {
    if (!ev) continue;
    psql(`insert into public.stories (id, author_type, author_id, kind, event_id, template, moderation_status, expires_at, created_by, created_at)
          values ('${id}', 'user', '${person}', 'your_plan', '${ev}', jsonb_build_object('note', '${note.replace(/'/g, "''")}', 'kicker', 'Going'),
                  'approved', now() + interval '24 hours', '${person}', now() - interval '1 hour')
          on conflict (id) do update set expires_at = now() + interval '24 hours', created_at = now() - interval '1 hour', event_id = excluded.event_id;`);
  }

  // 6. More Moments (sample videos, local only)
  psql(`insert into public.moments (id, author_type, author_id, event_id, caption, provider, video_id, status, playback_url, created_by, ready_at, created_at)
        select 'd4000000-0000-4000-8000-000000000001', 'club', c.id, null, 'Sunday 10K in under a minute 🏃', 'sample', 'sample-3', 'ready',
               'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', null, now() - interval '9 hours', now() - interval '9 hours'
        from public.clubs c where c.handle = 'patia.pacers'
        on conflict (id) do nothing;
        insert into public.moments (id, author_type, author_id, event_id, caption, provider, video_id, status, playback_url, created_by, ready_at, created_at)
        values ('d4000000-0000-4000-8000-000000000002', 'user', '${P["sneha.p"]}', null, 'Last night''s terrace gig was magic ✨', 'sample', 'sample-4', 'ready',
                'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8', '${P["sneha.p"]}', now() - interval '14 hours', now() - interval '14 hours')
        on conflict (id) do nothing;`);

  // 7. Likes and comments from the people
  if (gig) {
    psql(`insert into public.event_likes (user_id, event_id)
          select p.id, '${gig}' from (values ${PEOPLE.slice(0, 5).map(([id]) => `('${id}'::uuid)`).join(", ")}) p(id)
          on conflict do nothing;
          insert into public.likes (user_id, post_id)
          select p.id, 'd2000000-0000-4000-8000-000000000001' from (values ('${P["ananya.d"]}'::uuid), ('${P["rahul.m"]}'::uuid), ('${user}'::uuid)) p(id)
          on conflict do nothing;`);
    if (!psql(`select 1 from public.comments where user_id = '${P["sneha.p"]}' limit 1;`)) {
      psql(asUser(P["sneha.p"], `select public.add_comment(null, null, 'Is there a cover charge at the door too?', '${gig}');`));
      psql(asUser(P["kabir.s"], `select public.add_comment('d2000000-0000-4000-8000-000000000001', null, 'Count me in 🙌');`));
      psql(asUser(P["ananya.d"], `select public.add_comment('d2000000-0000-4000-8000-000000000001', null, 'Saving you a spot!');`));
    }
  }

  // 8. Rooftop Indie Night gets a second date next week (to try dates and the guest list)
  if (gig && Number(psql(`select count(*) from public.event_occurrences where event_id = '${gig}' and starts_at > now();`)) === 1) {
    psql(asUser(organizer, `select public.add_event_dates('${gig}',
      (select starts_at + interval '7 days' from public.event_occurrences where event_id = '${gig}' and starts_at > now() order by starts_at limit 1),
      (select ends_at + interval '7 days' from public.event_occurrences where event_id = '${gig}' and starts_at > now() order by starts_at limit 1));`));
  }

  // 9. More featured events (one per club, each with a date coming up), for 14 days from now
  const featured = [
    ["Full Moon 10K Night Run", "Under the full moon"],
    ["Open Mic: Poetry & Songs", null],
    ["Indie Night on the Terrace", "Local bands, fairy lights"],
    ["Chilika Day Trip & Dolphin Spotting", "A day by the lake"],
    ["Sunday Flea Market", null],
    ["Women's Pottery Hour", "Women only"],
  ];
  for (const [title, note] of featured) {
    const ev = eventId(title);
    if (!ev) continue;
    psql(`insert into public.featured_events (event_id, until, note) values ('${ev}', now() + interval '14 days', ${note ? `'${note}'` : "null"})
          on conflict (event_id) do update set until = now() + interval '14 days';`);
  }
}

async function main() {
  const api = localKeys();
  removeOldAccounts();
  const ids = {};
  for (const a of ACCOUNTS) ids[a.phone] = await ensureUser(api, a.phone);
  const user = ids["917000000002"];
  const organizer = ids["917000000001"];
  const admin = ids["919876543210"];

  // Profiles (only filled where still empty, so your own edits stay)
  for (const a of ACCOUNTS) {
    psql(`update public.profiles set username = '${a.username}', name = '${a.name}', area = 'Patia',
            interests = '{music,fitness,food,outdoors}'
          where id = '${ids[a.phone]}' and username is null
            and not exists (select 1 from public.profiles p where p.username = '${a.username}');
          update public.profiles_private set dob_year = 1999 where id = '${ids[a.phone]}' and dob_year is null;`);
  }
  // Earlier versions called the organizer test.owner and the user's number test.cohost
  psql(`update public.profiles set username = 'test.organizer', name = 'Arjun Test'
        where id = '${organizer}' and username = 'test.owner'
          and not exists (select 1 from public.profiles p where p.username = 'test.organizer');
        update public.profiles set username = 'test.user', name = 'Riya Test'
        where id = '${user}' and username = 'test.cohost'
          and not exists (select 1 from public.profiles p where p.username = 'test.user');
        delete from public.club_members m using public.clubs c
        where m.club_id = c.id and c.handle = 'nikl.test.club' and m.user_id = '${user}';`);
  psql(`insert into public.platform_admins (user_id) values ('${admin}') on conflict do nothing;`);
  refreshSampleWeek();

  // The organizer's clubs: their own Nikl Test Club, and the sample Patia Pacers (to try switching)
  if (!psql(`select id from public.clubs where handle = 'nikl.test.club';`)) {
    psql(asUser(organizer, `select public.create_club('Nikl Test Club', 'nikl.test.club', 'music', 'Live music collective', 'Patia', 'Gigs, jams and runs around Patia. A club for trying Nikl.');`));
  }
  const club = psql(`update public.clubs set review_status = 'approved', reviewed_at = coalesce(reviewed_at, now()) where handle = 'nikl.test.club' returning id;`);
  const pacers = psql(`select id from public.clubs where handle = 'patia.pacers';`);
  psql(`insert into public.club_members (club_id, user_id, role, status) values ('${club}', '${organizer}', 'owner', 'active')
        on conflict (club_id, user_id) do update set status = 'active';
        ${pacers ? `insert into public.club_members (club_id, user_id, role, status)
          select '${pacers}', '${organizer}', case when exists (select 1 from public.club_members m where m.club_id = '${pacers}' and m.role = 'owner') then 'admin'::public.club_role else 'owner'::public.club_role end, 'active'
          on conflict (club_id, user_id) do update set status = 'active';` : ""}`);

  // Events an earlier version made ("Test …"), with their bookings
  psql(`delete from public.tickets t using public.event_occurrences o, public.events e
        where t.occurrence_id = o.id and o.event_id = e.id and e.club_id = '${club}' and e.title like 'Test %';
        delete from public.bookings b using public.event_occurrences o, public.events e
        where b.occurrence_id = o.id and o.event_id = e.id and e.club_id = '${club}' and e.title like 'Test %';
        delete from public.events where club_id = '${club}' and title like 'Test %';`);

  // Nikl Test Club's events: made again once the gig is over
  const upcoming = Number(psql(`select count(*) from public.events e join public.event_occurrences o on o.event_id = e.id
                                where e.club_id = '${club}' and e.title = 'Rooftop Indie Night' and o.starts_at > now();`));
  if (upcoming === 0) {
    psql(asUser(organizer, `
      select public.create_event('${club}', 'Sunrise Run & Chai', 'fitness', ${IST(2, "6 hours")},
        p_ends_at => ${IST(2, "7 hours 30 minutes")}, p_description => 'An easy 5K around Patia, then chai. All paces welcome.',
        p_venue_name => 'KIIT Square', p_venue_area => 'Patia', p_capacity => 40, p_repeat_weeks => 4, p_publish => true,
        p_venue_lat => 20.3540, p_venue_lng => 85.8190);
      select public.create_event('${club}', 'Rooftop Indie Night', 'music', ${IST(3, "19 hours 30 minutes")},
        p_ends_at => ${IST(3, "22 hours 30 minutes")}, p_description => 'Three local bands under the stars. Doors 7 PM.',
        p_venue_name => 'The Rooftop', p_venue_area => 'Saheed Nagar', p_publish => true,
        p_tiers => '[{"name": "Early bird", "price_paise": 19900, "quantity": 30}, {"name": "Regular", "price_paise": 29900, "quantity": 80}]',
        p_venue_lat => 20.2900, p_venue_lng => 85.8450);
      select public.create_event('${club}', 'Women''s Pottery Hour', 'art', ${IST(4, "16 hours 30 minutes")},
        p_ends_at => ${IST(4, "18 hours")}, p_description => 'A calm hour at the wheel. Clay and aprons included.',
        p_venue_name => 'Clay Studio', p_venue_area => 'Jaydev Vihar', p_capacity => 12, p_publish => true,
        p_tiers => '[{"name": "Seat", "price_paise": 49900, "quantity": 12}]',
        p_venue_lat => 20.2980, p_venue_lng => 85.8180);
      select public.create_event('${club}', 'Board Games & Biryani', 'games', ${IST(5, "18 hours")},
        p_description => 'Catan, Codenames and a big pot of biryani.',
        p_venue_name => 'Cafe Adda', p_venue_area => 'Nayapalli', p_capacity => 24, p_publish => true,
        p_venue_lat => 20.2950, p_venue_lng => 85.8090);
      select public.create_event('${club}', 'Open Mic: Poetry & Songs', 'comedy', ${IST(8, "19 hours")},
        p_description => 'Five minutes each. Sign up at the door.',
        p_venue_name => 'Old Town Courtyard', p_venue_area => 'Old Town', p_publish => true,
        p_tiers => '[{"name": "Entry", "price_paise": 9900, "quantity": 60}]',
        p_venue_lat => 20.2380, p_venue_lng => 85.8340);
      select public.create_event('${club}', 'Monsoon Trek (draft)', 'outdoors', ${IST(12, "5 hours 30 minutes")},
        p_description => 'Still planning the route.', p_venue_name => 'Barunei Hill', p_venue_area => 'Khandagiri',
        p_publish => false, p_tiers => '[{"name": "Seat in the bus", "price_paise": 59900, "quantity": 25}]');`));
    psql(`update public.events set women_only = true where club_id = '${club}' and title = 'Women''s Pottery Hour';`);
  }

  // A past event the user went to (checked in), so ticket history and City Passport badges show
  if (!psql(`select 1 from public.events where club_id = '${club}' and title = 'Last Week''s Jam Session';`)) {
    psql(asUser(organizer, `select public.create_event('${club}', 'Last Week''s Jam Session', 'music', now() + interval '1 hour',
      p_venue_name => 'The Rooftop', p_venue_area => 'Saheed Nagar', p_capacity => 30, p_publish => true,
      p_venue_lat => 20.2900, p_venue_lng => 85.8450);`));
    const past = psql(`select o.id || '|' || t.id from public.events e join public.event_occurrences o on o.event_id = e.id
                       join public.ticket_tiers t on t.occurrence_id = o.id where e.club_id = '${club}' and e.title = 'Last Week''s Jam Session' limit 1;`);
    const [occ, tier] = past.split("|");
    psql(asUser(user, `select * from public.hold_booking('${occ}', '[{"tier_id": "${tier}", "qty": 1}]'::jsonb);`));
    psql(`update public.event_occurrences set starts_at = now() - interval '6 days 3 hours', ends_at = now() - interval '6 days'
          where id = '${occ}';
          update public.tickets set status = 'used', checked_in_at = now() - interval '6 days 2 hours', checked_in_by = '${organizer}'
          where occurrence_id = '${occ}' and status = 'valid';
          update public.bookings set status = 'checked_in' where occurrence_id = '${occ}' and status = 'confirmed';`);
  }

  // The user: follows clubs and the organizer, saves events, RSVPs to the run, pays for the gig
  psql(`insert into public.follows (follower_id, target_type, target_id)
        select '${user}', 'club', c.id from public.clubs c
        where c.handle in ('nikl.test.club', 'patia.pacers', 'clay.and.chai.studio', 'old.town.mic', 'kalinga.trekkers')
        on conflict do nothing;
        insert into public.follows (follower_id, target_type, target_id) values
          ('${user}', 'user', '${organizer}'), ('${organizer}', 'user', '${user}')
        on conflict do nothing;
        insert into public.saves (user_id, event_id)
        select '${user}', e.id from public.events e
        where e.club_id = '${club}' and e.status = 'published' and e.title in ('Board Games & Biryani', 'Open Mic: Poetry & Songs', 'Women''s Pottery Hour')
        on conflict do nothing;`);
  const target = (title) => psql(`select o.id || '|' || t.id from public.events e join public.event_occurrences o on o.event_id = e.id
                                  join public.ticket_tiers t on t.occurrence_id = o.id
                                  where e.club_id = '${club}' and e.title = '${title}' and o.starts_at > now()
                                  order by o.starts_at, t.price_paise limit 1;`);
  const run = target("Sunrise Run & Chai");
  if (run) {
    const [occ, tier] = run.split("|");
    if (!psql(`select 1 from public.bookings where user_id = '${user}' and occurrence_id = '${occ}' and status = 'confirmed';`)) {
      psql(asUser(user, `select * from public.hold_booking('${occ}', '[{"tier_id": "${tier}", "qty": 1}]'::jsonb);`));
    }
  }
  const gig = target("Rooftop Indie Night");
  if (gig) {
    const [occ, tier] = gig.split("|");
    if (!psql(`select 1 from public.bookings where user_id = '${user}' and occurrence_id = '${occ}' and status = 'confirmed';`)) {
      // Booked and paid with a pretend payment (local only), like the pay page's "Pretend it worked"
      // The reply's last line is the pay token (the line before it is the login set-up).
      const token = psql(asUser(user, `select pay_token from public.hold_booking('${occ}', '[{"tier_id": "${tier}", "qty": 2}]'::jsonb);`)).split(/\r?\n/).pop().trim();
      const order = `order_test_${Date.now()}`;
      const amount = psql(`select total_paise from public.bookings where pay_token = '${token}';`);
      psql(`select public.start_payment('${token}', 'mock', '${order}');
            select public.payment_captured('${order}', 'pay_${order}', 'upi', ${amount});`);
    }
  }

  // Club posts and a story, so the feed and the club page have something
  const posts = Number(psql(`select count(*) from public.posts where author_type = 'club' and author_id = '${club}';`));
  if (posts === 0) {
    // The upcoming one when the club has made the event more than once.
    const ev = (title) => eventId(title) || psql(`select id from public.events where club_id = '${club}' and title = '${title}' order by created_at desc limit 1;`);
    psql(asUser(organizer, `
      select public.create_club_post('${club}', 'Tickets are live for Rooftop Indie Night 🎸 Early bird ends soon.', '${ev("Rooftop Indie Night")}', '{}');
      select public.create_club_post('${club}', 'Thank you to everyone who came to the jam last week. Same rooftop, more music soon!', null, '{}');
      select public.create_club_post('${club}', 'Our Sunrise Run is now every week. Chai is on us 🫖', '${ev("Sunrise Run & Chai")}', '{}');
      select public.create_club_story('${club}', null, '${ev("Rooftop Indie Night")}');`));
  }
  // Sample Moments (videos) until the video service is set up: public test streams, local only
  if (!psql(`select 1 from public.moments where provider = 'sample' limit 1;`)) {
    const gigEvent = eventId("Rooftop Indie Night");
    psql(`insert into public.moments (author_type, author_id, event_id, caption, provider, video_id, status, playback_url, created_by, ready_at, created_at)
          values
          ('club', '${club}', ${gigEvent ? `'${gigEvent}'` : "null"}, 'Soundcheck for Friday 🎸', 'sample', 'sample-1', 'ready',
           'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', '${organizer}', now() - interval '2 hours', now() - interval '2 hours'),
          ('user', '${user}', null, 'Sunday vibes at the lake', 'sample', 'sample-2', 'ready',
           'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8', '${user}', now() - interval '5 hours', now() - interval '5 hours');`);
  }
  // A few comments
  if (!psql(`select 1 from public.comments where user_id = '${user}' limit 1;`)) {
    const post = psql(`select id from public.posts where author_type = 'club' and author_id = '${club}' and caption like 'Tickets are live%' limit 1;`);
    const moment = psql(`select id from public.moments where video_id = 'sample-1';`);
    if (post) psql(asUser(user, `select public.add_comment('${post}', null, 'Got my tickets! See you there 🙌');`));
    if (moment) psql(asUser(user, `select public.add_comment(null, '${moment}', 'Sounds amazing 🔥');`));
    if (post) psql(asUser(organizer, `select public.add_comment('${post}', null, 'Thanks Riya! Doors at 7.');`));
  }

  // Likes and comments on events (events are posts too, P51)
  if (!psql(`select 1 from public.comments where user_id = '${user}' and event_id is not null limit 1;`)) {
    const gigEvent = eventId("Rooftop Indie Night");
    const other = psql(`select e.id from public.events e join public.clubs c on c.id = e.club_id
                        where e.status = 'published' and e.visibility = 'public' and c.review_status = 'approved'
                          and e.club_id <> '${club}' order by e.created_at limit 1;`);
    if (gigEvent) {
      psql(asUser(user, `select public.set_event_like('${gigEvent}', true);
                         select public.add_comment(null, null, 'Is there parking nearby?', '${gigEvent}');`));
      psql(asUser(organizer, `select public.set_event_like('${gigEvent}', true);
                              select public.add_comment(null, null, 'Yes, free parking behind the building 🚗', '${gigEvent}');`));
    }
    if (other) psql(asUser(user, `select public.set_event_like('${other}', true);`));
  }

  addMoreToSee({ user, organizer, club });

  // The user's "Your plans" story for the gig
  if (!psql(`select 1 from public.stories where author_type = 'user' and author_id = '${user}' and expires_at > now();`)) {
    const gigEvent = eventId("Rooftop Indie Night");
    if (gigEvent) psql(asUser(user, `select public.create_user_story('${gigEvent}', null, 'Who''s coming? 🎶');`));
  }

  console.log("\nTest logins (local only). Every number uses the code 123456.\n");
  for (const a of ACCOUNTS) {
    const digits = a.phone.slice(2);
    const shown = `${digits.slice(0, 5)} ${digits.slice(5)}`;
    const username = psql(`select coalesce(username, '(no profile yet)') from public.profiles where id = '${ids[a.phone]}';`);
    console.log(`  ${shown}  @${username.padEnd(16)} ${a.kind}`);
  }
  console.log("");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
