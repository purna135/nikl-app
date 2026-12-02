-- Week 8: Activity, push rules and queue, reminders, friends going, new events, waitlist, auto stories.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, phone, aud, role) values
  ('e1000000-0000-0000-0000-000000000001', '919000000081', 'authenticated', 'authenticated'),  -- club owner
  ('e1000000-0000-0000-0000-000000000002', '919000000082', 'authenticated', 'authenticated'),  -- asha
  ('e1000000-0000-0000-0000-000000000003', '919000000083', 'authenticated', 'authenticated'),  -- ravi (asha's friend)
  ('e1000000-0000-0000-0000-000000000004', '919000000084', 'authenticated', 'authenticated');  -- meera
update public.profiles set username = 'owner8', name = 'Owner' where id = 'e1000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha8', name = 'Asha' where id = 'e1000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi8', name = 'Ravi' where id = 'e1000000-0000-0000-0000-000000000003';
update public.profiles set username = 'meera8', name = 'Meera' where id = 'e1000000-0000-0000-0000-000000000004';
update public.profiles_private set dob_year = 1998
where id in ('e1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-000000000004');

-- Club (approved) that Asha follows
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Activity Testers', 'activity.testers', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'activity.testers';
create temp table ids as select (select id from public.clubs where handle = 'activity.testers') as club;
grant select on ids to authenticated, service_role;
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_follow_club((select club from ids), true);

-- Follows: Ravi follows Asha (she's told once a day), they become friends
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.set_follow_user('e1000000-0000-0000-0000-000000000002', true);
select public.set_follow_user('e1000000-0000-0000-0000-000000000002', false);
select public.set_follow_user('e1000000-0000-0000-0000-000000000002', true);
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_follow_user('e1000000-0000-0000-0000-000000000003', true);
select is((select count(*)::int from public.notifications where user_id = 'e1000000-0000-0000-0000-000000000002' and type = 'follow'), 1,
  'a follow notifies once, even after unfollow and follow again');
select results_eq(
  $$ select title, body, path from public.my_activity() where type = 'follow' $$,
  $$ values ('New follower'::text, 'Ravi (@ravi8) started following you.'::text, '/u/ravi8'::text) $$,
  'Activity says who followed and links to their profile');
select ok((select push_after is not null from public.notifications where user_id = 'e1000000-0000-0000-0000-000000000002' and type = 'follow'),
  'a follow is pushed (now, or at 8 AM in quiet hours)');
select is((select i_follow_actor from public.my_activity() where type = 'follow'), true, 'Activity knows Asha follows Ravi back');

-- Settings: Asha turns follow pushes off; Meera's follow stays in Activity only
select lives_ok($$ select public.set_notification_settings('{"follows": false}'::jsonb, null) $$, 'people can switch a push type off');
select throws_ok($$ select public.set_notification_settings('{"tickets": false}'::jsonb, null) $$, '22023', null,
  'ticket messages can''t be switched off');
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.set_follow_user('e1000000-0000-0000-0000-000000000002', true);
reset role;
select ok((select push_after is null from public.notifications
           where user_id = 'e1000000-0000-0000-0000-000000000002' and type = 'follow' and actor_id = 'e1000000-0000-0000-0000-000000000004'),
  'with follows switched off, a follow shows in Activity without a push');

-- Likes on one post gather into one item
insert into public.posts (id, author_type, author_id, kind, caption, moderation_status, visibility)
values ('e2000000-0000-0000-0000-000000000001', 'user', 'e1000000-0000-0000-0000-000000000002', 'photo', 'Sunset', 'approved', 'public');
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.set_like('e2000000-0000-0000-0000-000000000001', true);
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.set_like('e2000000-0000-0000-0000-000000000001', true);
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is((select count(*)::int from public.my_activity() where type = 'like'), 1, 'two likes make one Activity item');
select is((select body from public.my_activity() where type = 'like'), 'Meera and 1 other liked your post.', 'it says who and how many');
select public.set_like('e2000000-0000-0000-0000-000000000001', true);
select is((select count(*)::int from public.my_activity() where type = 'like'), 1, 'liking your own post tells nobody');

-- New event from a followed club (deferred until the dates exist)
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_event((select club from ids), 'Tomorrow Gig', 'music', now() + interval '24 hours',
  p_venue_name => 'Hall', p_capacity => 1, p_publish => true);
select public.create_event((select club from ids), 'Soon Run', 'fitness', now() + interval '2 hours',
  p_venue_name => 'Track', p_publish => true);
select public.create_event((select club from ids), 'Paid Show', 'music', now() + interval '3 days',
  p_venue_name => 'Stage', p_capacity => 10, p_publish => true, p_tiers => '[{"name": "Entry", "price_paise": 20000}]');
set constraints all immediate;
set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where user_id = 'e1000000-0000-0000-0000-000000000002' and type = 'new_event'), 3,
  'followers hear about a club''s new events');
select is((select count(*)::int from public.notifications where user_id = 'e1000000-0000-0000-0000-000000000002' and type = 'new_event'
           and push_after is not null), 2, 'but a club reaches their phone at most twice a week (P10)');
select ok((select bool_and(data ->> 'starts_at' is not null) from public.notifications where type = 'new_event' and user_id = 'e1000000-0000-0000-0000-000000000002'),
  'the notification knows the first date');
create temp table occ as
select (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Tomorrow Gig') as gig,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Soon Run') as run,
       (select o.id from public.event_occurrences o join public.events e on e.id = o.event_id where e.title = 'Paid Show') as show,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Tomorrow Gig') as gig_tier,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Soon Run') as run_tier,
       (select t.id from public.ticket_tiers t join public.event_occurrences o on o.id = t.occurrence_id join public.events e on e.id = o.event_id
         where e.title = 'Paid Show') as show_tier;
grant select on occ to authenticated, service_role;

-- Friends going: Ravi takes the only spot at the gig; his friend Asha hears, Meera (not a friend) doesn't
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select * from public.hold_booking((select gig from occ), jsonb_build_array(jsonb_build_object('tier_id', (select gig_tier from occ), 'qty', 1)));
reset role;
select is((select count(*)::int from public.notifications where type = 'friend_going' and actor_id = 'e1000000-0000-0000-0000-000000000003'), 1,
  'a friend hears when you''re going');
select is((select user_id from public.notifications where type = 'friend_going' and actor_id = 'e1000000-0000-0000-0000-000000000003'),
  'e1000000-0000-0000-0000-000000000002'::uuid, 'only friends (people who follow each other)');

-- Waitlist: the gig is full; Meera and Asha join
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is(public.join_waitlist((select gig from occ)), 1, 'Meera is first on the waitlist');
select is(public.join_waitlist((select gig from occ)), 1, 'joining again keeps the same place');
select throws_ok($$ select public.join_waitlist((select run from occ)) $$, '22023', 'There are still spots. Book now.',
  'a date with spots has no waitlist');
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is(public.join_waitlist((select gig from occ)), 2, 'Asha is second');
select results_eq($$ select waiting, my_position, free from public.waitlist_status((select gig from occ)) $$,
  $$ values (2, 2, 0) $$, 'waitlist_status shows the line and your place');

-- Ravi cancels his RSVP: one spot, so only Meera is told
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.cancel_rsvp((select b.id from public.bookings b where b.occurrence_id = (select gig from occ)
                            and b.user_id = 'e1000000-0000-0000-0000-000000000003'));
set constraints all immediate;
set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where type = 'waitlist_open' and target_id = (select gig from occ)), 1,
  'one spot opens: one person is told');
select is((select user_id from public.notifications where type = 'waitlist_open' and target_id = (select gig from occ)),
  'e1000000-0000-0000-0000-000000000004'::uuid,
  'the first in line');
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select * from public.hold_booking((select gig from occ), jsonb_build_array(jsonb_build_object('tier_id', (select gig_tier from occ), 'qty', 1)));
reset role;
select is((select count(*)::int from public.waitlist where occurrence_id = (select gig from occ)), 1,
  'booking takes you off the waitlist');

-- Asha doesn't share that she's going: Ravi isn't told
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_notification_settings(null, false);
select * from public.hold_booking((select run from occ), jsonb_build_array(jsonb_build_object('tier_id', (select run_tier from occ), 'qty', 1)));
reset role;
select is((select count(*)::int from public.notifications where type = 'friend_going' and actor_id = 'e1000000-0000-0000-0000-000000000002'), 0,
  'people can keep their plans from friends');

-- A paid booking confirmed (by the server) is announced to the buyer
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
create temp table paid as
select * from public.hold_booking((select show from occ), jsonb_build_array(jsonb_build_object('tier_id', (select show_tier from occ), 'qty', 1)));
reset role;
select public.start_payment((select pay_token from paid), 'mock', 'order_w8');
select public.payment_captured('order_w8', 'pay_w8', 'upi', (select total_paise from paid));
select is((select title from public.notifications n
           cross join lateral public.notification_text(n.type, n.data, n.actor_type, n.actor_id, n.target_type, n.target_id)
           where n.type = 'booking_confirmed' and n.user_id = 'e1000000-0000-0000-0000-000000000004'),
  'You''re going!', 'a paid booking that goes through is announced');

-- Reminders: the day before (Meera's gig) and 2 hours before (Asha's run); not twice
update public.bookings set confirmed_at = now() - interval '3 hours'
where user_id in ('e1000000-0000-0000-0000-000000000004', 'e1000000-0000-0000-0000-000000000002');
select is(public.send_reminders(), 2, 'reminders go out the day before and 2 hours before');
select is(public.send_reminders(), 0, 'and only once');
select results_eq(
  $$ select type from public.notifications where type like 'reminder%'
     and user_id in ('e1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000004') order by type $$,
  $$ values ('reminder_day'::text), ('reminder_soon'::text) $$,
  'one of each');

-- Push tokens and the queue
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select throws_ok($$ select public.register_push_token('not-a-token', 'android') $$, '23514', null, 'only Expo push tokens are accepted');
select public.register_push_token('ExponentPushToken[meeraAAAAAAAAAAAAAAAAA]', 'android');
select throws_ok($$ select * from public.claim_pushes() $$, '42501', null, 'apps can''t read the push queue');
reset role;
update public.notifications set push_after = now() - interval '1 minute' where user_id = 'e1000000-0000-0000-0000-000000000004' and push_after is not null;
set local role service_role;
select ok((select count(*) > 0 and bool_and(tokens = array['ExponentPushToken[meeraAAAAAAAAAAAAAAAAA]']) from public.claim_pushes()),
  'the server function gets due pushes with the person''s tokens');
select is((select count(*)::int from public.claim_pushes()), 0, 'and never the same push twice in a row');
select public.push_result((select id from public.notifications where type = 'booking_confirmed'
                            and user_id = 'e1000000-0000-0000-0000-000000000004'), false, 'DeviceNotRegistered',
  array['ExponentPushToken[meeraAAAAAAAAAAAAAAAAA]']);
reset role;
select is((select count(*)::int from public.push_tokens where user_id = 'e1000000-0000-0000-0000-000000000004'), 0,
  'a token Expo says is dead is removed');
select lives_ok($$ select public.kick_push() $$, 'the push timer does nothing without its settings');

-- "Last few spots": 9 of 10 taken within a week
update public.event_occurrences set seats_taken = 9 where id = (select show from occ);
select ok(public.auto_stories() >= 1, 'a nearly full date gets a "Last few spots" story');
select is((select count(*)::int from public.stories where template ->> 'kicker' = 'Last few spots'
           and template ->> 'occurrence' = (select show from occ)::text), 1, 'once');
select public.auto_stories();
select is((select count(*)::int from public.stories where template ->> 'kicker' = 'Last few spots'
           and template ->> 'occurrence' = (select show from occ)::text), 1, 'and not again');

-- Reading Activity
set local role authenticated;
set local request.jwt.claims to '{"sub": "e1000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select ok(public.unread_activity_count() > 0, 'unread items are counted');
select public.mark_activity_read();
select is(public.unread_activity_count(), 0, 'marking all read clears the count');

select * from finish();
rollback;
