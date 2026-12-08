-- Organizer tools (D23): tags, changing a date, messages to guests, the waitlist, copying an event, insights.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, phone, aud, role) values
  ('fd000000-0000-0000-0000-000000000001', '919000000161', 'authenticated', 'authenticated'),  -- organizer
  ('fd000000-0000-0000-0000-000000000002', '919000000162', 'authenticated', 'authenticated'),  -- guest
  ('fd000000-0000-0000-0000-000000000003', '919000000163', 'authenticated', 'authenticated');  -- someone else
update public.profiles set username = 'org15', name = 'Org' where id = 'fd000000-0000-0000-0000-000000000001';
update public.profiles set username = 'guest15', name = 'Gita' where id = 'fd000000-0000-0000-0000-000000000002';
update public.profiles set username = 'other15', name = 'Omar' where id = 'fd000000-0000-0000-0000-000000000003';

set local role authenticated;
set local request.jwt.claims to '{"sub": "fd000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Tools Club', 'tools.club', 'music', null, 'Patia', null);
select public.create_event((select id from public.clubs where handle = 'tools.club'), 'Tools Gig', 'music',
  date_trunc('hour', now()) + interval '3 days', date_trunc('hour', now()) + interval '3 days 2 hours',
  p_venue_name => 'Rooftop', p_capacity => 40,
  p_tiers => '[{"name": "Early bird", "price_paise": 19900, "quantity": 10}, {"name": "Regular", "price_paise": 29900}]'::jsonb,
  p_publish => true);
reset role;
create temp table ev as
  select e.id, e.club_id, o.id as occ, o.starts_at as first_at
  from public.events e join public.event_occurrences o on o.event_id = e.id where e.title = 'Tools Gig';
grant select on ev to authenticated;
-- The guest booked 4 early birds and follows the club; someone else is on the waitlist.
update public.ticket_tiers set sold = 4 where name = 'Early bird' and occurrence_id = (select occ from ev);
update public.event_occurrences set seats_taken = 4 where id = (select occ from ev);
insert into public.bookings (user_id, occurrence_id, status, total_paise, subtotal_paise, reminded_day_at, idempotency_key)
  values ('fd000000-0000-0000-0000-000000000002', (select occ from ev), 'confirmed', 79600, 79600, now(), 'tools-test-1');
insert into public.waitlist (occurrence_id, user_id, position) values ((select occ from ev), 'fd000000-0000-0000-0000-000000000003', 1);
insert into public.follows (follower_id, target_type, target_id) values ('fd000000-0000-0000-0000-000000000002', 'club', (select club_id from ev));
set local role authenticated;

-- Tags
select lives_ok($$ update public.events set tags = '{rooftop,indie,live}' where id = (select id from ev) $$, 'organizers set tags');
select throws_ok($$ update public.events set tags = '{a,b,c,d,e,f,g}' where id = (select id from ev) $$, '23514', null, 'at most 6 tags');
select throws_ok($$ update public.events set tags = '{"this tag is far too long to fit"}' where id = (select id from ev) $$, '23514', null, 'each tag is short');
select lives_ok($$ update public.events set age_limit = 18 where id = (select id from ev) $$, 'and an age limit');

-- Changing a date
select lives_ok($$ select public.update_event_date((select occ from ev), (select first_at from ev) + interval '1 day',
  (select first_at from ev) + interval '1 day 3 hours', 60,
  jsonb_build_array(
    jsonb_build_object('id', (select id from public.ticket_tiers where name = 'Early bird' and occurrence_id = (select occ from ev)), 'name', 'Early bird', 'price_paise', 24900, 'quantity', 8),
    jsonb_build_object('name', 'VIP', 'price_paise', 99900, 'quantity', 5))) $$,
  'organizers move a date, change spots and tickets');
select is((select starts_at from public.event_occurrences where id = (select occ from ev)), (select first_at from ev) + interval '1 day', 'the date moved');
select is((select capacity from public.event_occurrences where id = (select occ from ev)), 60, 'with the new number of spots');
select results_eq(
  $$ select name, price_paise, quantity, sold from public.ticket_tiers where occurrence_id = (select occ from ev) order by position $$,
  $$ values ('Early bird'::text, 24900, 8, 4), ('VIP'::text, 99900, 5, 0) $$,
  'the kept ticket keeps its sales, the new one is added and the unsold one is gone');
reset role;
select is((select count(*)::int from public.notifications where type = 'date_changed' and user_id = 'fd000000-0000-0000-0000-000000000002'), 1,
  'people booked hear the time changed');
select is((select reminded_day_at from public.bookings where user_id = 'fd000000-0000-0000-0000-000000000002'), null, 'and get their reminders again');
select is((select title from public.notification_text('date_changed', '{"event": "Tools Gig"}', 'club', null, 'occurrence', null)),
  'Time changed: Tools Gig', 'Activity says the time changed');
set local role authenticated;
select lives_ok($$ select public.update_event_date((select occ from ev), (select first_at from ev) + interval '1 day', (select first_at from ev) + interval '1 day 3 hours', 70) $$,
  'changing only the spots');
reset role;
select is((select count(*)::int from public.notifications where type = 'date_changed'), 1, 'tells nobody');
set local role authenticated;
select throws_ok($$ select public.update_event_date((select occ from ev), (select first_at from ev) + interval '1 day', null, 3) $$, '22023', null,
  'spots can''t go below what''s booked');
select throws_ok($$ select public.update_event_date((select occ from ev), (select first_at from ev) + interval '1 day', null, null,
  jsonb_build_array(jsonb_build_object('id', (select id from public.ticket_tiers where name = 'Early bird' and occurrence_id = (select occ from ev)), 'name', 'Early bird', 'price_paise', 100, 'quantity', 2))) $$,
  '22023', null, 'a ticket can''t be fewer than sold');
select throws_ok($$ select public.update_event_date((select occ from ev), (select first_at from ev) + interval '1 day', null, null,
  '[{"name": "Only VIP", "price_paise": 99900}]'::jsonb) $$, '22023', null, 'a ticket with sales can''t be removed');
select throws_ok($$ select public.update_event_date((select occ from ev), now() - interval '1 hour') $$, '22023', null, 'not into the past');

-- Messages
select is(public.send_date_message((select occ from ev), '  Doors open at 7. Bring an ID.  '), 1, 'a message reaches everyone booked');
select is((select body from public.date_messages((select occ from ev))), 'Doors open at 7. Bring an ID.', 'and is listed for organizers');
reset role;
select is((select data ->> 'text' from public.notifications where type = 'club_message'), 'Doors open at 7. Bring an ID.', 'the guest has it in Activity');
select is((select title from public.notification_text('club_message', '{"event": "Tools Gig", "text": "Hi"}', 'club', (select club_id from ev), 'occurrence', null)),
  'Tools Club', 'from the club');
set local role authenticated;
select throws_ok($$ select public.send_date_message((select occ from ev), '   ') $$, '22023', null, 'not an empty message');
select public.send_date_message((select occ from ev), 'two'), public.send_date_message((select occ from ev), 'three'),
       public.send_date_message((select occ from ev), 'four'), public.send_date_message((select occ from ev), 'five');
select throws_ok($$ select public.send_date_message((select occ from ev), 'six') $$, 'P0001', null, 'at most 5 a day per date');

-- Waitlist
select results_eq($$ select place, username from public.waitlist_for_date((select occ from ev)) $$, $$ values (1, 'other15'::text) $$,
  'organizers see who is waiting');

-- Insights
select is((public.club_insights((select club_id from ev)) ->> 'followers')::int, 1, 'insights count followers');
select is((public.club_insights((select club_id from ev)) ->> 'bookings')::int, 1, 'and bookings');

-- Copying
create temp table copy as select public.duplicate_event((select id from ev)) as id;
select is((select status::text from public.events where id = (select id from copy)), 'draft', 'a copy starts as a draft');
select is((select count(*)::int from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id where o.event_id = (select id from copy)), 2,
  'with the same tickets on one date a week later');

-- Others
set local request.jwt.claims to '{"sub": "fd000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is((select count(*)::int from public.waitlist_for_date((select occ from ev))), 0, 'others don''t see the waitlist');
select throws_ok($$ select public.send_date_message((select occ from ev), 'hi') $$, '42501', null, 'or message guests');

select * from finish();
rollback;
