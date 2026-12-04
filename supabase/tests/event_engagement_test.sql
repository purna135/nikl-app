-- Events are posts too (P51): likes and comments on events.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, phone, aud, role) values
  ('fa000000-0000-0000-0000-000000000001', '919000000131', 'authenticated', 'authenticated'),  -- organizer
  ('fa000000-0000-0000-0000-000000000002', '919000000132', 'authenticated', 'authenticated'),  -- asha
  ('fa000000-0000-0000-0000-000000000003', '919000000133', 'authenticated', 'authenticated'),  -- ravi
  ('fa000000-0000-0000-0000-000000000004', '919000000134', 'authenticated', 'authenticated'),  -- meena
  ('fa000000-0000-0000-0000-000000000009', '919000000139', 'authenticated', 'authenticated');  -- Nikl admin
update public.profiles set username = 'org12', name = 'Org' where id = 'fa000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha12', name = 'Asha' where id = 'fa000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi12', name = 'Ravi' where id = 'fa000000-0000-0000-0000-000000000003';
update public.profiles set username = 'meena12', name = 'Meena' where id = 'fa000000-0000-0000-0000-000000000004';
update public.profiles set username = 'admin12', name = 'Admin' where id = 'fa000000-0000-0000-0000-000000000009';
insert into public.platform_admins (user_id) values ('fa000000-0000-0000-0000-000000000009');

set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Like Club', 'like.club', 'music', 'Live music', 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'like.club';
set local role authenticated;
select public.create_event((select id from public.clubs where handle = 'like.club'), 'Like Gig', 'music',
  now() + interval '3 days', p_venue_name => 'Rooftop', p_publish => true);
select public.create_event((select id from public.clubs where handle = 'like.club'), 'Draft Gig', 'music',
  now() + interval '5 days', p_venue_name => 'Rooftop');
reset role;
create temp table ids as
select (select id from public.events where title = 'Like Gig') as ev,
       (select id from public.events where title = 'Draft Gig') as draft;
grant select on ids to authenticated, anon;

-- Likes
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select lives_ok($$ select public.set_event_like((select ev from ids), true) $$, 'people like an event');
select lives_ok($$ select public.set_event_like((select ev from ids), true) $$, 'liking twice is fine');
select is((select likes from public.event_engagement(array[(select ev from ids)])), 1, 'it counts once');
select is((select liked from public.event_engagement(array[(select ev from ids)])), true, 'and shows it''s liked by you');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is((select liked from public.event_engagement(array[(select ev from ids)])), false, 'but not by someone else');
select throws_ok($$ select public.set_event_like((select draft from ids), true) $$, '22023', null,
  'a draft can''t be liked');
select is((select count(*)::int from public.event_engagement(array[(select draft from ids)])), 0,
  'and isn''t counted for people outside the club');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_event_like((select ev from ids), false);
select is((select likes from public.event_engagement(array[(select ev from ids)])), 0, 'unliking takes it back');
select public.set_event_like((select ev from ids), true);
reset role;
set local role anon;
select throws_ok($$ select public.set_event_like((select ev from ids), true) $$, '42501', null, 'logged-out visitors can''t like');
select is((select likes from public.event_engagement(array[(select ev from ids)])), 1, 'but see the count');

-- Comments
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select lives_ok($$ select public.add_comment(null, null, 'Count me in!', (select ev from ids)) $$, 'people comment on an event');
select throws_ok($$ select public.add_comment(null, null, 'Secret?', (select draft from ids)) $$, '22023', null,
  'not on a draft');
select throws_ok($$ select public.add_comment((select ev from ids), null, 'Both', (select ev from ids)) $$, '22023', null,
  'a comment is on one thing only');
select is((select count(*)::int from public.comments_for(null, null, (select ev from ids))), 1, 'event comments are listed');
select is((select comments from public.event_engagement(array[(select ev from ids)])), 1, 'and counted');
reset role;
create temp table cmt as select id from public.comments where body = 'Count me in!';
grant select on cmt to authenticated;
select is((select count(*)::int from public.notifications where type = 'comment' and target_type = 'event'
  and user_id = 'fa000000-0000-0000-0000-000000000001' and actor_id = 'fa000000-0000-0000-0000-000000000003'), 1,
  'the event''s organizers are told about a comment');
select is((select body from public.notification_text('comment', '{"text": "Count me in!", "event": "Like Gig", "slug": "like-gig"}', 'user',
  'fa000000-0000-0000-0000-000000000003', 'event', (select ev from ids))), 'Ravi commented on Like Gig: Count me in!',
  'the notice names the event');
select is((select path from public.notification_text('comment', '{"text": "x", "slug": "like-gig"}', 'user',
  'fa000000-0000-0000-0000-000000000003', 'event', (select ev from ids))), '/event/like-gig?comments=1',
  'and opens the event''s comments');
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.add_comment(null, null, 'See you there!', (select ev from ids));
reset role;
select is((select count(*)::int from public.notifications where type = 'comment' and actor_id = 'fa000000-0000-0000-0000-000000000001'), 0,
  'organizers aren''t told about their own comments');
set local role authenticated;

set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select is((select can_delete from public.comments_for(null, null, (select ev from ids)) where body = 'Count me in!'), false, 'others aren''t offered to delete');
select throws_ok($$ select public.delete_comment((select id from cmt)) $$, '42501', null, 'and can''t');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is((select can_delete from public.comments_for(null, null, (select ev from ids)) where body = 'Count me in!'), true, 'the club''s organizers can delete');

-- Replies (P52): one level deep; the person replied to is told, once
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select lives_ok($$ select public.add_comment(null, null, 'Doors at 7!', (select ev from ids), (select id from cmt)) $$, 'people reply to a comment');
reset role;
create temp table reply as select id from public.comments where body = 'Doors at 7!';
grant select on reply to authenticated;
select is((select parent_id from public.comments where id = (select id from reply)), (select id from cmt), 'the reply is under the comment');
select is((select count(*)::int from public.notifications where type = 'comment' and data ->> 'reply' = 'true'
  and user_id = 'fa000000-0000-0000-0000-000000000003'), 1, 'the person replied to is told');
select is((select title from public.notification_text('comment', '{"text": "Doors at 7!", "reply": true}', 'user',
  'fa000000-0000-0000-0000-000000000002', 'event', (select ev from ids))), 'New reply', 'as a reply');
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.add_comment(null, null, 'Thanks both', (select ev from ids), (select id from reply));
reset role;
select is((select parent_id from public.comments where body = 'Thanks both'), (select id from cmt),
  'replying to a reply joins the same thread');
set local role authenticated;
select throws_ok($$ select public.add_comment((select id from cmt), null, 'Wrong place', null, (select id from cmt)) $$, '22023', null,
  'a reply must be on the same thing as its comment');

-- Someone an organizer blocked doesn't reach them
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.set_block('fa000000-0000-0000-0000-000000000004', true);
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.add_comment(null, null, 'Hello?', (select ev from ids));
reset role;
select is((select count(*)::int from public.notifications where type = 'comment' and actor_id = 'fa000000-0000-0000-0000-000000000004'
  and user_id = 'fa000000-0000-0000-0000-000000000001' and data ->> 'text' = 'Hello?'), 0,
  'organizers aren''t told about comments from people they blocked');
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.set_block('fa000000-0000-0000-0000-000000000004', false);

-- Reports reach the admin queue with the event's name
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.report_content('comment', (select id from cmt), 'spam');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000009", "role": "authenticated"}';
select is((select event_title from public.moderation_queue() where target_id = (select id from cmt)), 'Like Gig',
  'a reported event comment shows its event in the admin queue');

-- Friends going (D13): people you follow who follow you back, with a ticket, who share it
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_follow_user('fa000000-0000-0000-0000-000000000004', true);
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.set_follow_user('fa000000-0000-0000-0000-000000000002', true);
reset role;
insert into public.bookings (user_id, occurrence_id, status, idempotency_key)
values ('fa000000-0000-0000-0000-000000000004', (select o.id from public.event_occurrences o where o.event_id = (select ev from ids) limit 1),
        'confirmed', 'friends-going-test');
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is((select username from public.friends_going((select ev from ids))), 'meena12', 'a friend with a ticket shows as going');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is((select count(*)::int from public.friends_going((select ev from ids))), 0, 'people who aren''t friends don''t see them');
reset role;
update public.profiles_private set share_going = false where id = 'fa000000-0000-0000-0000-000000000004';
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is((select count(*)::int from public.friends_going((select ev from ids))), 0, 'nobody sees you if you don''t share that you''re going');
reset role;
set local role anon;
select throws_ok($$ select * from public.friends_going((select ev from ids)) $$, '42501', null, 'logged-out visitors can''t ask');
reset role;

-- Your data and deleting your account
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is(jsonb_array_length(public.my_data() -> 'event_likes'), 1, 'your data lists the events you liked');
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select is(public.my_data() -> 'comments' -> 0 ->> 'on', 'event', 'and says a comment was on an event');
reset role;
select ok((select club_logo_url is null and club_id is not null from public.explore_events() where event_id = (select ev from ids)),
  'the event list carries the club''s id and logo');
set local role authenticated;
set local request.jwt.claims to '{"sub": "fa000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.delete_my_account();
reset role;
select is((select count(*)::int from public.comments where user_id = 'fa000000-0000-0000-0000-000000000003'), 0,
  'deleting your account removes your event comments');

select is((select max_count from public.rate_limit('event_like')), 600, 'event likes have a rate limit');

select * from finish();
rollback;
