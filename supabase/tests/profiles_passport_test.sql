-- Week 9: featured events, profile editing and photos, follower lists, City Passport, event views.
begin;
create extension if not exists pgtap with schema extensions;
-- The review switch is off by default since P48; these tests check that it still works when on.
update public.app_settings set value = '"review"' where key = 'moderation_mode';
select plan(31);

insert into auth.users (id, phone, aud, role) values
  ('f1000000-0000-0000-0000-000000000001', '919000000091', 'authenticated', 'authenticated'),  -- club owner
  ('f1000000-0000-0000-0000-000000000002', '919000000092', 'authenticated', 'authenticated'),  -- asha
  ('f1000000-0000-0000-0000-000000000003', '919000000093', 'authenticated', 'authenticated'),  -- ravi
  ('f1000000-0000-0000-0000-000000000009', '919000000099', 'authenticated', 'authenticated');  -- Nikl admin
update public.profiles set username = 'owner9', name = 'Owner' where id = 'f1000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha9', name = 'Asha' where id = 'f1000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi9', name = 'Ravi' where id = 'f1000000-0000-0000-0000-000000000003';
update public.profiles set username = 'admin9', name = 'Admin' where id = 'f1000000-0000-0000-0000-000000000009';
update public.profiles_private set dob_year = 1997 where id in ('f1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000003');
insert into public.platform_admins (user_id) values ('f1000000-0000-0000-0000-000000000009');

set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Passport Club', 'passport.club', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'passport.club';
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
-- 10 PM India time tomorrow: a night owl event
select public.create_event((select id from public.clubs where handle = 'passport.club'), 'Late Jam', 'music',
  (date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '1 day 22 hours') at time zone 'Asia/Kolkata',
  p_venue_name => 'Basement', p_publish => true);
reset role;
create temp table ids as
select (select id from public.clubs where handle = 'passport.club') as club,
       (select id from public.events where title = 'Late Jam') as ev,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Late Jam') as occ,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Late Jam') as tier;
grant select on ids to authenticated, anon;

-- Featured events: Nikl admins only
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select throws_ok($$ select public.feature_event((select ev from ids), 7) $$, '42501', null, 'clubs can''t feature their own events');
select throws_ok($$ insert into public.featured_events (event_id, until) values ((select ev from ids), now() + interval '9 days') $$,
  '42501', null, 'nor write the featured table directly');
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000009", "role": "authenticated"}';
select throws_ok($$ select public.feature_event((select ev from ids), 60) $$, '22023', null, 'featuring lasts 1 to 30 days');
select lives_ok($$ select public.feature_event((select ev from ids), 7, 'Launch partner') $$, 'a Nikl admin features an event');
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select ok((select ev from ids) in (select public.featured_event_ids()), 'everyone sees what''s featured');
reset role;
update public.featured_events set until = now() - interval '1 minute' where event_id = (select ev from ids);
select ok((select ev from ids) not in (select public.featured_event_ids()), 'and it stops when the time is up');

-- Editing a profile
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is(public.update_profile('Asha P', 'asha9', 'Runs, gigs and chai.', 'Patia', array['fitness', 'music', 'food']), 'pending',
  'people edit their profile; a new bio waits for Nikl''s check (P20)');
select is((select bio from public.profiles where id = 'f1000000-0000-0000-0000-000000000002'), null, 'nobody else sees it yet');
select is((select name from public.profiles where id = 'f1000000-0000-0000-0000-000000000002'), 'Asha P', 'the rest is saved at once');
select throws_ok($$ select * from public.pending_profiles() $$, '42501', null, 'only Nikl admins see profiles waiting for a check');
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000009", "role": "authenticated"}';
select is((select new_bio from public.pending_profiles() where username = 'asha9'), 'Runs, gigs and chai.', 'admins see the new bio');
select throws_ok($$ select public.moderate_profile('f1000000-0000-0000-0000-000000000002', 'rejected') $$, '22023', null,
  'declining needs a reason');
select public.moderate_profile('f1000000-0000-0000-0000-000000000002', 'approved');
reset role;
select is((select bio from public.profiles where id = 'f1000000-0000-0000-0000-000000000002'), 'Runs, gigs and chai.', 'approved, it goes live');
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select throws_ok($$ select public.update_profile('Asha', 'ravi9', null, null, array['fitness', 'music', 'food']) $$, '23505',
  'That username is taken. Try another one.', 'usernames stay unique');
select throws_ok($$ select public.update_profile('Asha', 'asha9', repeat('x', 301), null, array['fitness', 'music', 'food']) $$, '22023', null,
  'bios are at most 300 characters');
select throws_ok($$ update public.profiles set avatar_url = 'https://example.com/me.jpg' where id = auth.uid() $$, '42501', null,
  'profiles can''t be changed directly any more');
select throws_ok($$ select public.set_profile_photo('f1000000-0000-0000-0000-000000000002/a1111111-1111-1111-1111-111111111111.jpg') $$,
  '22023', null, 'a profile photo must be one of your uploads');
select lives_ok($$ select public.set_profile_photo(null) $$, 'removing the photo works');

-- Follower and following lists (public)
select public.set_follow_user('f1000000-0000-0000-0000-000000000003', true);
select public.set_follow_club((select club from ids), true);
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is((select username from public.follower_list('user', 'f1000000-0000-0000-0000-000000000003')), 'asha9', 'a person''s followers are listed');
select is((select i_follow from public.follower_list('user', 'f1000000-0000-0000-0000-000000000003')), false, 'with whether you follow them back');
select is((select count(*)::int from public.following_list('f1000000-0000-0000-0000-000000000002')), 2, 'following lists people and clubs');
select public.set_block('f1000000-0000-0000-0000-000000000002', true);
select is((select count(*)::int from public.follower_list('user', 'f1000000-0000-0000-0000-000000000003')), 0, 'blocked people aren''t listed');
select public.set_block('f1000000-0000-0000-0000-000000000002', false);

-- City Passport: Asha RSVPs to the late jam and is checked in at the door
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select * from public.hold_booking((select occ from ids), jsonb_build_array(jsonb_build_object('tier_id', (select tier from ids), 'qty', 1)));
reset role;
create temp table code as select t.code from public.tickets t where t.occurrence_id = (select occ from ids);
grant select on code to authenticated;
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is((select result from public.check_in((select occ from ids), (select code from code))), 'ok', 'Asha is checked in');
reset role;
select set_eq($$ select badge_id from public.user_badges where user_id = 'f1000000-0000-0000-0000-000000000002' $$,
  array['first_event', 'night_owl'], 'going to a 10 PM event earns "First night out" and "Night owl"');
select is((select count(*)::int from public.notifications where user_id = 'f1000000-0000-0000-0000-000000000002' and type = 'badge'), 2,
  'each new badge is an Activity item');
select ok((select t.title like 'New badge: %' from public.notifications n
           cross join lateral public.notification_text(n.type, n.data, n.actor_type, n.actor_id, n.target_type, n.target_id) t
           where n.user_id = 'f1000000-0000-0000-0000-000000000002' and n.type = 'badge' limit 1),
  'it says which badge');
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select results_eq($$ select events, clubs, categories from public.city_passport('asha9') $$,
  $$ values (1, 1, array['music']::text[]) $$, 'the passport counts events, clubs and categories');
select is((select count(*)::int from jsonb_array_elements((select badges from public.city_passport('asha9'))) b where b ->> 'earned_at' is not null), 2,
  'and shows the earned badges among all of them');

-- Event views: one per device per day; numbers for the club only
select public.record_event_view((select ev from ids), 'device_aaaaaaaa', 'web');
select public.record_event_view((select ev from ids), 'device_aaaaaaaa', 'web');
select public.record_event_view((select ev from ids), 'device_bbbbbbbb', 'app');
select public.record_event_view((select ev from ids), 'bad id!', 'web');
set local role authenticated;
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select results_eq($$ select views, web_views, app_views, bookings, checked_in from public.event_stats((select ev from ids)) $$,
  $$ values (2, 1, 1, 1, 1) $$, 'views count each device once a day, next to bookings and check-ins');
set local request.jwt.claims to '{"sub": "f1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select throws_ok($$ select * from public.event_stats((select ev from ids)) $$, '42501', null, 'only the club sees its numbers');
select throws_ok($$ select * from public.event_views $$, '42501', null, 'the view log itself is private');

select * from finish();
rollback;
