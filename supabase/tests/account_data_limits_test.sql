-- Week 10: delete my account, download my data, rate limits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, phone, aud, role) values
  ('a7000000-0000-0000-0000-000000000001', '919000000101', 'authenticated', 'authenticated'),  -- club owner
  ('a7000000-0000-0000-0000-000000000002', '919000000102', 'authenticated', 'authenticated'),  -- asha (deletes her account)
  ('a7000000-0000-0000-0000-000000000003', '919000000103', 'authenticated', 'authenticated'),  -- ravi
  ('a7000000-0000-0000-0000-000000000004', '919000000104', 'authenticated', 'authenticated');  -- meena (second organizer)
update public.profiles set username = 'owner10', name = 'Owner' where id = 'a7000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha10', name = 'Asha', bio = 'Runs and gigs',
  avatar_url = 'a7000000-0000-0000-0000-000000000002/a1111111-1111-1111-1111-111111111111.jpg'
where id = 'a7000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi10', name = 'Ravi' where id = 'a7000000-0000-0000-0000-000000000003';
update public.profiles set username = 'meena10', name = 'Meena' where id = 'a7000000-0000-0000-0000-000000000004';
update public.profiles_private set dob_year = 1998, phone = '+919000000102' where id = 'a7000000-0000-0000-0000-000000000002';
update public.profiles_private set dob_year = 1998 where id = 'a7000000-0000-0000-0000-000000000003';
insert into storage.objects (bucket_id, name, owner) values
  ('post-media', 'a7000000-0000-0000-0000-000000000002/a1111111-1111-1111-1111-111111111111.jpg', 'a7000000-0000-0000-0000-000000000002'),
  ('post-media', 'a7000000-0000-0000-0000-000000000002/a2222222-2222-2222-2222-222222222222.jpg', 'a7000000-0000-0000-0000-000000000002');

-- A club with a paid gig tomorrow and a free run in three days
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Exit Club', 'exit.club', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'exit.club';
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_event((select id from public.clubs where handle = 'exit.club'), 'Exit Gig', 'music',
  now() + interval '1 day', p_venue_name => 'Rooftop', p_publish => true,
  p_tiers => '[{"name": "Regular", "price_paise": 50000, "quantity": 10}]');
select public.create_event((select id from public.clubs where handle = 'exit.club'), 'Exit Run', 'fitness',
  now() + interval '3 days', p_venue_name => 'Track', p_publish => true);
reset role;
create temp table ids as
select (select id from public.clubs where handle = 'exit.club') as club,
       (select id from public.events where title = 'Exit Run') as run_event,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Exit Gig') as gig,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Exit Run') as run,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Exit Gig') as regular,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Exit Run') as free_rsvp;
grant select on ids to authenticated, service_role;

-- Asha: pays for the gig, RSVPs to the run, posts a photo, follows and is followed, saves and likes
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000002", "role": "authenticated"}';
create temp table asha_hold as
select * from public.hold_booking((select gig from ids), jsonb_build_array(jsonb_build_object('tier_id', (select regular from ids), 'qty', 1)));
select * from public.hold_booking((select run from ids), jsonb_build_array(jsonb_build_object('tier_id', (select free_rsvp from ids), 'qty', 1)));
select public.create_user_post(array['a7000000-0000-0000-0000-000000000002/a2222222-2222-2222-2222-222222222222.jpg'], 'Sunset run');
select public.set_follow_user('a7000000-0000-0000-0000-000000000003', true);
select public.set_follow_club((select club from ids), true);
select public.set_save((select run_event from ids), true);
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.set_follow_user('a7000000-0000-0000-0000-000000000002', true);
reset role;
grant select on asha_hold to service_role;
select public.start_payment((select pay_token from asha_hold), 'mock', 'order_exit1');
select public.payment_captured('order_exit1', 'pay_exit1', 'upi', 52000);

-- Download my data
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$ select public.my_data() $$, '42501', null, 'logged-out visitors can''t download data');
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is(public.my_data() -> 'profile' ->> 'username', 'asha10', 'your data has your profile');
select is(public.my_data() -> 'private' ->> 'phone', '+919000000102', 'and your phone number');
select is(jsonb_array_length(public.my_data() -> 'following'), 2, 'who you follow (people and clubs)');
select is(jsonb_array_length(public.my_data() -> 'bookings'), 2, 'your bookings');
select is(jsonb_array_length(public.my_data() -> 'posts'), 1, 'your posts');
select is((public.my_data() -> 'followers')::int, 1, 'how many follow you');
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is(jsonb_array_length(public.my_data() -> 'bookings'), 0, 'only your own data');

-- Delete my account: what stops it
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'logged-out visitors can''t delete anything');
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select throws_ok($$ select public.delete_my_account() $$, '22023', null, 'the only owner of a club must hand it over first');
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select throws_ok($$ select public.delete_my_account() $$, '22023',
  'You have paid tickets for 1 upcoming event. Delete your account after they''re over, or ask the club for a refund first.',
  'an upcoming paid ticket stops it');

-- The gig is over now
reset role;
update public.event_occurrences set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where id = (select gig from ids);
select is((select seats_taken from public.event_occurrences where id = (select run from ids)), 1, 'the run has one spot taken');

set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000002", "role": "authenticated"}';
create temp table deleted_paths as select public.delete_my_account() as paths;
reset role;
select ok((select 'a7000000-0000-0000-0000-000000000002/a2222222-2222-2222-2222-222222222222.jpg' = any(paths) from deleted_paths),
  'it returns the post photos to delete');
select ok((select 'a7000000-0000-0000-0000-000000000002/a1111111-1111-1111-1111-111111111111.jpg' = any(paths) from deleted_paths),
  'and the profile photo');
select is((select username from public.profiles where id = 'a7000000-0000-0000-0000-000000000002'), null, 'the username is gone');
select is((select name from public.profiles where id = 'a7000000-0000-0000-0000-000000000002'), 'Deleted account', 'the name says so');
select is((select bio from public.profiles where id = 'a7000000-0000-0000-0000-000000000002'), null, 'the bio is gone');
select ok((select phone is null and dob_year is null and deleted_at is not null from public.profiles_private
           where id = 'a7000000-0000-0000-0000-000000000002'), 'the phone number and birth year are gone');
select is((select count(*)::int from public.follows
           where follower_id = 'a7000000-0000-0000-0000-000000000002' or target_id = 'a7000000-0000-0000-0000-000000000002'), 0,
  'follows both ways are gone');
select is((select count(*)::int from public.posts where author_type = 'user' and author_id = 'a7000000-0000-0000-0000-000000000002'), 0,
  'posts are gone');
select is((select count(*)::int from public.saves where user_id = 'a7000000-0000-0000-0000-000000000002'), 0, 'saves are gone');
select is((select count(*)::int from public.bookings where user_id = 'a7000000-0000-0000-0000-000000000002'), 2,
  'bookings stay as money records');
select is((select status::text from public.bookings b where b.user_id = 'a7000000-0000-0000-0000-000000000002' and b.occurrence_id = (select run from ids)),
  'cancelled', 'the upcoming free RSVP is cancelled');
select is((select seats_taken from public.event_occurrences where id = (select run from ids)), 0, 'and its spot is free again');
select ok(exists (select 1 from public.audit_log where action = 'account.delete' and entity_id = 'a7000000-0000-0000-0000-000000000002'),
  'the deletion is logged');
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is((select count(*)::int from public.user_profile('asha10')), 0, 'nobody can find the profile');
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is(public.delete_my_account(), '{}'::text[], 'running it again is safe');
select throws_ok($$ select public.update_profile('Asha', 'asha10', null, null, array['fitness', 'music', 'food']) $$, '42501',
  'This account was deleted.', 'an old login can''t bring the profile back');

-- A club with a second organizer carries on without the person who created it (P45)
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.add_club_member((select club from ids), 'meena10');
select lives_ok($$ select public.delete_my_account() $$, 'a club''s creator can leave once there''s another organizer');
reset role;
select is((select role::text from public.club_members where club_id = (select club from ids) and user_id = 'a7000000-0000-0000-0000-000000000004'),
  'owner', 'the other organizer takes over the club');
select is((select count(*)::int from public.club_members where club_id = (select club from ids)), 1, 'and runs it alone now');
set local role authenticated;

-- Rate limits: 200 follows an hour
reset role;
set local request.jwt.claims to '{}';
insert into public.follows (follower_id, target_type, target_id)
select 'a7000000-0000-0000-0000-000000000003', 'club', gen_random_uuid() from generate_series(1, 200);
select pass('timers and the database itself aren''t limited');
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select throws_ok($$ select public.set_follow_club((select club from ids), true) $$, 'P0001',
  'You''re doing that a lot. Take a break and try again a bit later.', 'following too many too fast is stopped');

-- 20 reports a day
reset role;
set local request.jwt.claims to '{}';
delete from public.follows where follower_id = 'a7000000-0000-0000-0000-000000000003' and target_type = 'club';
insert into public.reports (reporter_id, target_type, target_id, reason)
select 'a7000000-0000-0000-0000-000000000003', 'event', gen_random_uuid(), 'spam' from generate_series(1, 20);
set local role authenticated;
set local request.jwt.claims to '{"sub": "a7000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select throws_ok($$ select public.report_content('club', (select club from ids), 'spam') $$, 'P0001', null,
  'so is reporting too much');
select lives_ok($$ select public.set_follow_club((select club from ids), true) $$, 'other actions still work');

-- A club page that was never approved goes with its only owner
select public.create_club('Ravi Draft Club', 'ravi.draft', 'music', null, 'Patia', null);
select lives_ok($$ select public.delete_my_account() $$, 'the only owner of a club page still waiting for approval can delete');
reset role;
select is((select count(*)::int from public.clubs where handle = 'ravi.draft'), 0, 'and the unapproved club page is removed');

select * from finish();
rollback;
