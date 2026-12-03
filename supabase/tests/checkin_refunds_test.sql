-- Week 7: check-in, refunds, cancellations, the refund queue, the money summary and organizers
-- (week 10: one organizer role, P45).
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

insert into auth.users (id, phone, aud, role) values
  ('d1000000-0000-0000-0000-000000000001', '919000000071', 'authenticated', 'authenticated'),  -- owner
  ('d1000000-0000-0000-0000-000000000002', '919000000072', 'authenticated', 'authenticated'),  -- asha (guest)
  ('d1000000-0000-0000-0000-000000000003', '919000000073', 'authenticated', 'authenticated'),  -- ravi (guest)
  ('d1000000-0000-0000-0000-000000000004', '919000000074', 'authenticated', 'authenticated'),  -- ankit (door)
  ('d1000000-0000-0000-0000-000000000005', '919000000075', 'authenticated', 'authenticated');  -- omar (outsider)
update public.profiles set username = 'olga7', name = 'Olga' where id = 'd1000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha7', name = 'Asha' where id = 'd1000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi7', name = 'Ravi' where id = 'd1000000-0000-0000-0000-000000000003';
update public.profiles set username = 'ankit7', name = 'Ankit' where id = 'd1000000-0000-0000-0000-000000000004';
update public.profiles set username = 'omar7', name = 'Omar' where id = 'd1000000-0000-0000-0000-000000000005';
update public.profiles_private set dob_year = 1999
where id in ('d1000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000003');
-- Refunds left over from local testing would make the queue counts below unpredictable.
update public.refunds set status = 'failed' where status = 'pending';

-- A club with a paid gig, a free run and a weekend gig
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Door Testers', 'door.testers', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'door.testers';
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_event((select id from public.clubs where handle = 'door.testers'), 'Check Gig', 'music',
  now() + interval '2 days', p_venue_name => 'Rooftop', p_publish => true,
  p_tiers => '[{"name": "Regular", "price_paise": 50000, "quantity": 10}]');
select public.create_event((select id from public.clubs where handle = 'door.testers'), 'Check Run', 'fitness',
  now() + interval '3 days', p_venue_name => 'Track', p_publish => true);
select public.create_event((select id from public.clubs where handle = 'door.testers'), 'Weekend Gig', 'music',
  now() + interval '5 days', p_venue_name => 'Hall', p_publish => true,
  p_tiers => '[{"name": "Entry", "price_paise": 30000}]');
reset role;
create temp table ids as
select (select id from public.clubs where handle = 'door.testers') as club,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Check Gig') as gig,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Check Run') as run,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Weekend Gig') as wk,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Check Gig') as regular,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Check Run') as free_rsvp,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Weekend Gig') as entry;
grant select on ids to authenticated, service_role;

-- Asha pays for 2 Regular (₹1,000 + ₹40 fee); Ravi RSVPs to the run
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
create temp table asha_hold as
select * from public.hold_booking((select gig from ids), jsonb_build_array(jsonb_build_object('tier_id', (select regular from ids), 'qty', 2)));
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select * from public.hold_booking((select run from ids), jsonb_build_array(jsonb_build_object('tier_id', (select free_rsvp from ids), 'qty', 1)));
reset role;
grant select on asha_hold to service_role;
select public.start_payment((select pay_token from asha_hold), 'mock', 'order_c1');
select public.payment_captured('order_c1', 'pay_c1', 'upi', 104000);
create temp table codes as
select (select t.code from public.tickets t where t.occurrence_id = (select gig from ids) order by t.created_at limit 1) as gig1,
       (select t.code from public.tickets t where t.occurrence_id = (select run from ids) limit 1) as run1;
grant select on codes to authenticated, service_role;

select ok((select bool_and(tier_id = (select regular from ids)) from public.tickets where occurrence_id = (select gig from ids)),
  'tickets remember their ticket type');

-- Organizers: the club's creator adds a second organizer
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select throws_ok($$ select public.add_club_member((select club from ids), 'ankit7') $$, '42501', null,
  'only organizers add people');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is(public.add_club_member((select club from ids), '@Ankit7'), 'd1000000-0000-0000-0000-000000000004'::uuid,
  'an organizer adds another organizer by username');

-- Guest list
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is((select count(*)::int from public.guest_list((select gig from ids))), 2, 'organizers see the guest list');
select ok((select bool_and(total_paise is not null) from public.guest_list((select gig from ids))), 'and what people paid');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select throws_ok($$ select * from public.guest_list((select gig from ids)) $$, '42501', null, 'others can''t see the guest list');
select throws_ok($$ select * from public.check_in((select gig from ids), (select gig1 from codes)) $$, '42501', null,
  'others can''t check people in');

-- Check-in
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is((select result from public.check_in((select gig from ids), 'NIKL:' || (select gig from ids) || ':' || (select gig1 from codes))),
  'ok', 'scanning a QR code checks the guest in');
select results_eq(
  $$ select result, checked_in_by_name from public.check_in((select gig from ids), lower(replace((select gig1 from codes), 'NKL-', ''))) $$,
  $$ values ('already'::text, 'Ankit'::text) $$,
  'a second scan says who checked them in (typed codes work too)');
select is((select result from public.check_in((select gig from ids), 'NKL-ZZZZZZ')), 'not_found', 'unknown codes are not found');
select is((select result from public.check_in((select gig from ids), (select run1 from codes))), 'wrong_date',
  'a ticket for another of the club''s dates says so');
reset role;
select is((select status::text from public.bookings where id = (select booking_id from asha_hold)), 'checked_in',
  'the booking shows as checked in');
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select lives_ok($$ select public.undo_check_in((select id from public.tickets where code = (select gig1 from codes))) $$,
  'organizers can undo a check-in');
reset role;
select results_eq(
  $$ select t.status::text, b.status::text from public.tickets t join public.bookings b on b.id = t.booking_id
     where t.code = (select gig1 from codes) $$,
  $$ values ('valid'::text, 'confirmed'::text) $$,
  'undo makes the ticket valid again');

-- Refunds by the club
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select throws_ok($$ select public.refund_booking((select booking_id from asha_hold)) $$, '42501', null, 'people outside the club can''t refund');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is(public.refund_booking((select booking_id from asha_hold), 'Venue changed'), 'refunded', 'the club refunds a booking');
reset role;
select results_eq(
  $$ select count(*) filter (where status = 'void')::int, count(*)::int from public.tickets where booking_id = (select booking_id from asha_hold) $$,
  $$ values (2, 2) $$,
  'its tickets are void');
select is((select seats_taken from public.event_occurrences where id = (select gig from ids)), 0, 'and the seats are free again');
select is((select r.amount_paise from public.refunds r join public.payments p on p.id = r.payment_id
           where p.booking_id = (select booking_id from asha_hold) and r.status = 'pending'), 104000,
  'a full refund, booking fee included, is queued');
select ok(exists (select 1 from public.notifications where user_id = 'd1000000-0000-0000-0000-000000000002' and type = 'booking_refunded'),
  'the guest is told');
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is((select result from public.check_in((select gig from ids), (select gig1 from codes))), 'void', 'a refunded ticket doesn''t get in');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select throws_ok($$ select public.refund_booking((select booking_id from asha_hold)) $$, '22023', 'This booking isn''t active any more.',
  'a booking is refunded only once');

-- Guests cancel free RSVPs themselves, not paid bookings
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select lives_ok($$ select public.cancel_rsvp((select b.id from public.bookings b where b.occurrence_id = (select run from ids))) $$,
  'people cancel their own free RSVP');
reset role;
select is((select status::text from public.bookings where occurrence_id = (select run from ids)), 'cancelled', 'the RSVP is cancelled');
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
create temp table wk_hold as
select * from public.hold_booking((select wk from ids), jsonb_build_array(jsonb_build_object('tier_id', (select entry from ids), 'qty', 1)));
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
create temp table ravi_wk as
select * from public.hold_booking((select wk from ids), jsonb_build_array(jsonb_build_object('tier_id', (select entry from ids), 'qty', 1)));
reset role;
grant select on wk_hold, ravi_wk to service_role;
select public.start_payment((select pay_token from wk_hold), 'mock', 'order_wk');
select public.payment_captured('order_wk', 'pay_wk', 'upi', 31200);
select public.start_payment((select pay_token from ravi_wk), 'mock', 'order_ravi_wk');
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select throws_ok($$ select public.cancel_rsvp((select booking_id from wk_hold)) $$, '22023', 'Paid bookings can only be refunded by the club.',
  'paid bookings aren''t cancelled by the guest');

-- Cancelling a date refunds everyone and releases unpaid holds
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
update public.event_occurrences set status = 'cancelled' where id = (select wk from ids);
reset role;
select is((select status::text from public.bookings where id = (select booking_id from wk_hold)), 'refunded',
  'cancelling a date refunds its bookings');
select is((select status::text from public.bookings where id = (select booking_id from ravi_wk)), 'expired', 'and releases unpaid holds');
select ok(exists (select 1 from public.notifications where user_id = 'd1000000-0000-0000-0000-000000000002' and type = 'event_cancelled'),
  'guests are told the date was cancelled');
select is(public.payment_captured('order_ravi_wk', 'pay_ravi_wk', 'upi', 31200), 'refund_pending',
  'a payment that lands after the cancellation is refunded, not seated');

-- The refund queue belongs to the server function
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select throws_ok($$ select * from public.claim_refunds() $$, '42501', null, 'apps can''t touch the refund queue');
reset role;
set local role service_role;
select is((select count(*)::int from public.claim_refunds()), 3, 'the server function claims the queued refunds');
select is((select count(*)::int from public.claim_refunds()), 0, 'and never sends one twice');
select is(public.refund_result((select r.id from public.refunds r join public.payments p on p.id = r.payment_id
                                where p.booking_id = (select booking_id from asha_hold)), 'rfnd_test_1', 'processed'),
  'processed', 'a processed refund is recorded');
select is(public.refund_result(null, 'rfnd_wk', 'processed', null, 'pay_wk'), 'processed', 'a webhook finds a refund by its payment');
select is(public.refund_result(null, 'rfnd_nope', 'processed'), 'unknown', 'unknown refunds are ignored');
reset role;
select is((select status::text from public.payments where provider_order_id = 'order_c1'), 'refunded', 'the payment shows as refunded');
select ok(exists (select 1 from public.notifications where user_id = 'd1000000-0000-0000-0000-000000000002' and type = 'refund_processed'),
  'and the guest hears the money is on its way');
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is((select refund_status from public.my_bookings() where booking_id = (select booking_id from asha_hold)), 'processed',
  'Tickets show the refund');

-- Money summary: Asha books 1 Regular again (₹500 + ₹20 fee)
create temp table asha2 as
select * from public.hold_booking((select gig from ids), jsonb_build_array(jsonb_build_object('tier_id', (select regular from ids), 'qty', 1)));
reset role;
select public.start_payment((select pay_token from asha2), 'mock', 'order_c2');
select public.payment_captured('order_c2', 'pay_c2', 'upi', 52000);
set local role authenticated;
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select results_eq(
  $$ select bookings, sales_paise, fees_paise, refunded_paise, payout_state
     from public.club_money((select club from ids)) where occurrence_id = (select gig from ids) $$,
  $$ values (1, 50000::bigint, 2000::bigint, 104000::bigint, 'upcoming'::text) $$,
  'the money summary shows each date''s sales, fees and refunds');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select throws_ok($$ select * from public.club_money((select club from ids)) $$, '42501', null, 'people outside the club don''t see the money');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is((select count(*)::int from public.my_checkin_dates() where occurrence_id = (select gig from ids)), 1,
  'every organizer sees the club''s dates for check-in');

-- Organizer rules
select lives_ok($$ select public.add_club_member((select club from ids), 'omar7') $$, 'any organizer adds another organizer');
select throws_ok($$ select public.add_club_member((select club from ids), 'omar7') $$, '22023', 'They''re already an organizer.',
  'nobody is added twice');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select throws_ok($$ select public.remove_club_member((select club from ids), 'd1000000-0000-0000-0000-000000000001') $$, '22023',
  'The person who created the club can''t be removed.', 'the person who created the club can''t be removed');
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select lives_ok($$ select public.remove_club_member((select club from ids), 'd1000000-0000-0000-0000-000000000004') $$,
  'an organizer can leave');
select is((select count(*)::int from public.my_checkin_dates() where occurrence_id = (select gig from ids)), 0,
  'and then no longer see the club''s dates');

-- Cancelling a whole event cancels its dates, which refunds them
set local request.jwt.claims to '{"sub": "d1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
update public.events set status = 'cancelled' where title = 'Check Gig';
reset role;
select is((select status::text from public.event_occurrences where id = (select gig from ids)), 'cancelled',
  'cancelling an event cancels its dates');
select is((select status::text from public.bookings where id = (select booking_id from asha2)), 'refunded', 'which refunds their bookings');

select * from finish();
rollback;
