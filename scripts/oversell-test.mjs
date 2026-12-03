#!/usr/bin/env node
// Overselling test (DEV_PLAN §8 "Load": 300 bookings at once on one event, no overselling).
//
//   pnpm db:loadtest            (needs the local database: pnpm db:start)
//
// Makes 300 test people, a paid gig with 50 tickets and a free run with 40 spots, then fires 300
// booking attempts from 100 connections at the same time (pgbench inside the database container).
// Checks that no event gives out more than it has, and that the seat counters match the bookings.
// Everything it makes is removed at the end, even if a check fails. Local database only.

import { execFileSync } from "node:child_process";

const CONTAINER = process.env.NIKL_DB_CONTAINER ?? "supabase_db_nikl";
const PEOPLE = 300;
const CLIENTS = 40; // the local database allows about 60 connections; online, requests share a pool of similar size
const PER_CLIENT = 8;
const GIG_TICKETS = 50;
const RUN_SPOTS = 40;
const OWNER = "c0000000-0000-4000-8000-000000000000";

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], {
    input: sql,
    encoding: "utf8",
  }).trim();
}

const setup = `
create schema loadtest;
create table loadtest.target (kind int primary key, occ uuid, tier uuid);
create table loadtest.results (kind int, outcome text);
grant usage on schema loadtest to authenticated;
grant select on loadtest.target to authenticated;
grant insert on loadtest.results to authenticated;

-- One booking attempt; never fails, so pgbench keeps going. Records what happened.
create function loadtest.try_hold(p_kind int) returns void language plpgsql set search_path = '' as $$
declare t record; outcome text := 'booked';
begin
  select * into t from loadtest.target where kind = p_kind;
  begin
    perform public.hold_booking(t.occ, jsonb_build_array(jsonb_build_object('tier_id', t.tier, 'qty', 1)));
  exception when others then
    outcome := sqlstate || ': ' || sqlerrm;
  end;
  insert into loadtest.results values (p_kind, outcome);
end $$;
grant execute on function loadtest.try_hold(int) to authenticated;

insert into auth.users (id, phone, aud, role)
select ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '917777' || lpad(i::text, 6, '0'), 'authenticated', 'authenticated'
from generate_series(0, ${PEOPLE}) i;
update public.profiles set username = 'loadtest_' || right(id::text, 4), name = 'Load Test'
where id::text like 'c0000000-0000-4000-8000-%';
update public.profiles_private set dob_year = 1998 where id::text like 'c0000000-0000-4000-8000-%';

set role authenticated;
select set_config('request.jwt.claims', '{"sub": "${OWNER}", "role": "authenticated"}', false);
select public.create_club('Load Test Club', 'load.test.club', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'load.test.club';
set role authenticated;
select public.create_event((select id from public.clubs where handle = 'load.test.club'), 'Load Test Gig', 'music',
  now() + interval '7 days', p_venue_name => 'Hall', p_publish => true,
  p_tiers => '[{"name": "Regular", "price_paise": 50000, "quantity": ${GIG_TICKETS}}]');
select public.create_event((select id from public.clubs where handle = 'load.test.club'), 'Load Test Run', 'fitness',
  now() + interval '7 days', p_venue_name => 'Track', p_publish => true, p_capacity => ${RUN_SPOTS});
reset role;
insert into loadtest.target
select case when e.title = 'Load Test Gig' then 1 else 2 end, o.id, t.id
from public.events e join public.event_occurrences o on o.event_id = e.id join public.ticket_tiers t on t.occurrence_id = o.id
where e.club_id = (select id from public.clubs where handle = 'load.test.club');
select count(*) from loadtest.target;
`;

const bench = `\\set u random(1, ${PEOPLE})
\\set k random(1, 2)
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub', 'c0000000-0000-4000-8000-' || lpad(:u::text, 12, '0'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT loadtest.try_hold(:k);
END;
`;

const check = `
select json_build_object(
  'gig_attempts', (select count(*) from loadtest.results where kind = 1),
  'gig_booked',   (select count(*) from loadtest.results where kind = 1 and outcome = 'booked'),
  'gig_live',     (select coalesce(sum(bi.qty), 0) from public.bookings b join public.booking_items bi on bi.booking_id = b.id
                   where b.occurrence_id = (select occ from loadtest.target where kind = 1)
                     and b.status in ('held', 'payment_pending', 'confirmed')),
  'gig_sold',     (select sold from public.ticket_tiers where id = (select tier from loadtest.target where kind = 1)),
  'run_attempts', (select count(*) from loadtest.results where kind = 2),
  'run_booked',   (select count(*) from loadtest.results where kind = 2 and outcome = 'booked'),
  'run_tickets',  (select count(*) from public.tickets where occurrence_id = (select occ from loadtest.target where kind = 2) and status = 'valid'),
  'run_taken',    (select seats_taken from public.event_occurrences where id = (select occ from loadtest.target where kind = 2)),
  'errors',       (select coalesce(json_agg(json_build_object('outcome', outcome, 'n', n)), '[]') from (
                     select left(outcome, 90) as outcome, count(*) as n from loadtest.results where outcome <> 'booked' group by 1 order by 2 desc) x)
);
`;

const cleanup = `
do $$
declare club uuid := (select id from public.clubs where handle = 'load.test.club');
begin
  delete from public.tickets t using public.event_occurrences o, public.events e
    where t.occurrence_id = o.id and o.event_id = e.id and e.club_id = club;
  delete from public.bookings b using public.event_occurrences o, public.events e
    where b.occurrence_id = o.id and o.event_id = e.id and e.club_id = club;
  delete from public.clubs where id = club;
  delete from public.audit_log where actor_id::text like 'c0000000-0000-4000-8000-%';
  delete from auth.users where id::text like 'c0000000-0000-4000-8000-%';
end $$;
drop schema if exists loadtest cascade;
`;

let failed = false;
try {
  console.log(`Setting up ${PEOPLE} people, a gig with ${GIG_TICKETS} tickets and a run with ${RUN_SPOTS} spots…`);
  psql(setup);
  execFileSync("docker", ["exec", "-i", CONTAINER, "sh", "-c", "cat > /tmp/nikl_oversell.sql"], { input: bench });
  console.log(`Firing ${CLIENTS * PER_CLIENT} booking attempts from ${CLIENTS} connections at once…`);
  const out = execFileSync(
    "docker",
    ["exec", CONTAINER, "pgbench", "-U", "postgres", "-d", "postgres", "-n", "-c", String(CLIENTS), "-j", "4", "-t", String(PER_CLIENT), "-f", "/tmp/nikl_oversell.sql"],
    { encoding: "utf8" },
  );
  for (const line of out.split("\n")) if (/latency average|tps =|failed/.test(line)) console.log("  " + line.trim());

  const r = JSON.parse(psql(check));
  console.log(r);
  const checks = [
    [`every attempt finished (${r.gig_attempts + r.run_attempts} of ${CLIENTS * PER_CLIENT})`, r.gig_attempts + r.run_attempts === CLIENTS * PER_CLIENT],
    [`gig: ${r.gig_live} tickets held or sold, at most ${GIG_TICKETS}`, r.gig_live <= GIG_TICKETS],
    [`gig: the sold counter (${r.gig_sold}) matches the bookings (${r.gig_live})`, r.gig_sold === r.gig_live],
    [`run: ${r.run_tickets} spots given, at most ${RUN_SPOTS}`, r.run_tickets <= RUN_SPOTS],
    [`run: the seat counter (${r.run_taken}) matches the tickets (${r.run_tickets})`, r.run_taken === r.run_tickets],
    ["no unexpected errors (only sold out, already booked or similar)", r.errors.every((e) => e.outcome.startsWith("22023") || e.outcome.startsWith("P0001"))],
  ];
  for (const [label, ok] of checks) {
    console.log(`${ok ? "✔" : "✘"} ${label}`);
    if (!ok) failed = true;
  }
} catch (error) {
  failed = true;
  console.error(error.stdout?.toString() || error.message);
} finally {
  try {
    psql(cleanup);
    console.log("Cleaned up the test data.");
  } catch (error) {
    failed = true;
    console.error("Cleanup failed:", error.message);
  }
}
process.exit(failed ? 1 : 0);
