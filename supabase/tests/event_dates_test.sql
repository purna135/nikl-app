-- Adding dates to an event (D22).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, phone, aud, role) values
  ('fc000000-0000-0000-0000-000000000001', '919000000151', 'authenticated', 'authenticated'),  -- organizer
  ('fc000000-0000-0000-0000-000000000002', '919000000152', 'authenticated', 'authenticated');  -- someone else
update public.profiles set username = 'org14', name = 'Org' where id = 'fc000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha14', name = 'Asha' where id = 'fc000000-0000-0000-0000-000000000002';

set local role authenticated;
set local request.jwt.claims to '{"sub": "fc000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Dates Club', 'dates.club', 'music', null, 'Patia', null);
select public.create_event((select id from public.clubs where handle = 'dates.club'), 'Dates Gig', 'music',
  date_trunc('hour', now()) + interval '3 days', date_trunc('hour', now()) + interval '3 days 2 hours',
  p_venue_name => 'Rooftop', p_capacity => 40,
  p_tiers => '[{"name": "Early bird", "price_paise": 19900, "quantity": 10}, {"name": "Regular", "price_paise": 29900}]'::jsonb,
  p_publish => true);
reset role;
create temp table ev as select id, (select starts_at from public.event_occurrences o where o.event_id = e.id) as first_at
  from public.events e where title = 'Dates Gig';
grant select on ev to authenticated;
-- Someone booked the first date's early bird tickets
update public.ticket_tiers set sold = 4 where name = 'Early bird' and occurrence_id = (select o.id from public.event_occurrences o where o.event_id = (select id from ev));
set local role authenticated;

select is(public.add_event_dates((select id from ev), (select first_at from ev) + interval '7 days', (select first_at from ev) + interval '7 days 2 hours', 50),
  1, 'organizers add a date');
select is((select count(*)::int from public.event_occurrences where event_id = (select id from ev)), 2, 'the event now has two dates');
select results_eq(
  $$ select t.name, t.price_paise, t.quantity, t.sold from public.ticket_tiers t
     join public.event_occurrences o on o.id = t.occurrence_id
     where o.event_id = (select id from ev) and o.starts_at = (select first_at from ev) + interval '7 days' order by t.position $$,
  $$ values ('Early bird'::text, 19900, 10, 0), ('Regular'::text, 29900, null::integer, 0) $$,
  'the new date gets the same ticket types, with nothing sold yet');
select is((select capacity from public.event_occurrences where event_id = (select id from ev) and starts_at = (select first_at from ev) + interval '7 days'), 50,
  'with its own number of spots');
select is((select ends_at - starts_at from public.event_occurrences where event_id = (select id from ev) and starts_at = (select first_at from ev) + interval '7 days'),
  interval '2 hours', 'and its end time');
select is(public.add_event_dates((select id from ev), (select first_at from ev) + interval '14 days', null, null, 3), 3, 'or a weekly series');
select throws_ok($$ select public.add_event_dates((select id from ev), (select first_at from ev) + interval '7 days') $$, '22023', null,
  'not twice at the same time');
select throws_ok($$ select public.add_event_dates((select id from ev), now() - interval '1 day') $$, '22023', 'Pick a date and time in the future.',
  'not in the past');
select throws_ok($$ select public.add_event_dates((select id from ev), (select first_at from ev) + interval '60 days', null, null, 13) $$, '22023', null,
  'at most 12 weeks at a time');

set local request.jwt.claims to '{"sub": "fc000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select throws_ok($$ select public.add_event_dates((select id from ev), (select first_at from ev) + interval '70 days') $$, '42501', null,
  'only the club''s organizers can add dates');

set local request.jwt.claims to '{"sub": "fc000000-0000-0000-0000-000000000001", "role": "authenticated"}';
update public.events set status = 'cancelled' where id = (select id from ev);
select throws_ok($$ select public.add_event_dates((select id from ev), (select first_at from ev) + interval '80 days') $$, '22023', null,
  'not on a cancelled event');

select * from finish();
rollback;
