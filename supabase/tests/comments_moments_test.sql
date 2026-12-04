-- Founder feedback, 4 Dec 2026: posts go live straight away (P48), comments (P48), Moments (P49),
-- the club directory (P50).
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, phone, aud, role) values
  ('f9000000-0000-0000-0000-000000000001', '919000000121', 'authenticated', 'authenticated'),  -- organizer
  ('f9000000-0000-0000-0000-000000000002', '919000000122', 'authenticated', 'authenticated'),  -- asha
  ('f9000000-0000-0000-0000-000000000003', '919000000123', 'authenticated', 'authenticated'),  -- ravi
  ('f9000000-0000-0000-0000-000000000004', '919000000124', 'authenticated', 'authenticated'),  -- meena
  ('f9000000-0000-0000-0000-000000000005', '919000000125', 'authenticated', 'authenticated');  -- omar
update public.profiles set username = 'org11', name = 'Org' where id = 'f9000000-0000-0000-0000-000000000001';
update public.profiles set username = 'asha11', name = 'Asha' where id = 'f9000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi11', name = 'Ravi' where id = 'f9000000-0000-0000-0000-000000000003';
update public.profiles set username = 'meena11', name = 'Meena' where id = 'f9000000-0000-0000-0000-000000000004';
update public.profiles set username = 'omar11', name = 'Omar' where id = 'f9000000-0000-0000-0000-000000000005';
insert into storage.objects (bucket_id, name, owner) values
  ('post-media', 'f9000000-0000-0000-0000-000000000002/a9999999-9999-9999-9999-999999999999.jpg', 'f9000000-0000-0000-0000-000000000002');

set local role authenticated;
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Moment Club', 'moment.club', 'music', 'Live music', 'Patia', null);
select public.create_club('Hidden Club', 'hidden.club', 'music', null, 'Patia', null);
reset role;
update public.clubs set review_status = 'approved' where handle = 'moment.club';
set local role authenticated;
select public.create_event((select id from public.clubs where handle = 'moment.club'), 'Moment Gig', 'music',
  now() + interval '3 days', p_venue_name => 'Rooftop', p_publish => true);
reset role;
create temp table ids as
select (select id from public.clubs where handle = 'moment.club') as club,
       (select id from public.events where title = 'Moment Gig') as ev;
grant select on ids to authenticated, service_role;

-- Posts go live straight away (P48)
set local role authenticated;
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000002", "role": "authenticated"}';
create temp table asha_post as
select public.create_user_post(array['f9000000-0000-0000-0000-000000000002/a9999999-9999-9999-9999-999999999999.jpg'], 'Sunset run') as id;
grant select on asha_post to authenticated, service_role;
select is((select moderation_status::text from public.posts where id = (select id from asha_post)), 'approved',
  'a person''s post is live straight away');

-- Comments
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select lives_ok($$ select public.add_comment((select id from asha_post), null, 'Looks great!') $$, 'people comment on a post');
reset role;
create temp table cmt as select id from public.comments where body = 'Looks great!';
grant select on cmt to authenticated;
set local role authenticated;
select throws_ok($$ select public.add_comment((select id from asha_post), null, '   ') $$, '22023', 'Write something first.',
  'empty comments are refused');
select throws_ok($$ select public.add_comment((select id from asha_post), null, repeat('x', 1001)) $$, '22023', null,
  'so are very long ones');
select is((select count(*)::int from public.comments_for((select id from asha_post), null)), 1, 'comments are listed');
select is((select comments from public.comment_counts(array[(select id from asha_post)])), 1, 'and counted');
reset role;
select ok(exists (select 1 from public.notifications where user_id = 'f9000000-0000-0000-0000-000000000002' and type = 'comment'),
  'the person who posted is told');
select is((select title from public.notification_text('comment', '{"text": "Looks great!"}', 'user',
  'f9000000-0000-0000-0000-000000000003', 'post', (select id from asha_post))), 'New comment', 'with a plain title');
set local role authenticated;

set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select throws_ok($$ select public.delete_comment((select id from cmt)) $$, '42501', null,
  'others can''t delete a comment');
select is((select can_delete from public.comments_for((select id from asha_post), null)), false, 'and aren''t offered to');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select is((select can_delete from public.comments_for((select id from asha_post), null)), true, 'the post''s author can delete comments on it');

-- Blocking hides comments both ways
select public.set_block('f9000000-0000-0000-0000-000000000003', true);
select is((select count(*)::int from public.comments_for((select id from asha_post), null)), 0, 'blocked people''s comments are hidden');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select throws_ok($$ select public.add_comment((select id from asha_post), null, 'Hello?') $$, '22023', null,
  'and they can''t comment any more');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_block('f9000000-0000-0000-0000-000000000003', false);

-- Three reports hide a comment
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.report_content('comment', (select id from cmt), 'spam');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.report_content('comment', (select id from cmt), 'spam');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select public.report_content('comment', (select id from cmt), 'spam');
select is((select count(*)::int from public.comments_for((select id from asha_post), null)), 0,
  'three reports hide a comment until a Nikl admin looks');

-- Moments
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select throws_ok($$ select public.start_moment((select club from ids), null, 'Not mine') $$, '42501', null,
  'only a club''s organizers post Moments as the club');
select throws_ok($$ select public.start_moment(null, (select ev from ids), 'Tagging') $$, '22023', null,
  'a personal Moment can only point at an event you saved or booked');
select public.set_save((select ev from ids), true);
create temp table meena_moment as select public.start_moment(null, (select ev from ids), 'See you there') as id;
grant select on meena_moment to authenticated, service_role;
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000001", "role": "authenticated"}';
create temp table club_moment as select public.start_moment((select club from ids), (select ev from ids), 'Doors at 7') as id;
grant select on club_moment to authenticated, service_role;
select ok(not exists (select 1 from public.moments_feed(50, null) where item_id = (select id from club_moment)),
  'a Moment shows only once its video is ready');
select throws_ok($$ select public.moment_video((select id from club_moment), 'vid_1', 'ready', 'https://x/hls.m3u8') $$, '42501', null,
  'apps can''t mark a video ready');
reset role;
set local role service_role;
select public.moment_video((select id from club_moment), 'vid_club', 'ready', 'https://videodelivery.example/club.m3u8', 'https://videodelivery.example/club.jpg', 18);
select public.moment_video((select id from meena_moment), 'vid_meena', 'ready', 'https://videodelivery.example/meena.m3u8', null, 9);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select ok((select count(*) from public.moments_feed(50, null) where item_id in ((select id from club_moment), (select id from meena_moment))) = 2,
  'ready Moments from clubs and people show on the Moments page');
select ok(exists (select 1 from public.moments_feed(50, null) where kind = 'photo' and item_id = (select id from asha_post)),
  'and so do photo posts');
select is((select event_title from public.moments_feed(50, null) where item_id = (select id from club_moment)), 'Moment Gig',
  'with the event to book');
select is((select count(*)::int from public.moments_feed(1, null, (select id from meena_moment))), 1,
  'one Moment opens by its id, however old');
select is((select caption from public.person_moments('meena11')), 'See you there', 'a person''s Moments show on their profile');
select is((select count(*)::int from public.person_moments('asha11')), 0, 'and only theirs');
select is((select caption from public.club_moments('moment.club')), 'Doors at 7', 'a club''s Moments show on its page');
select lives_ok($$ select public.set_moment_like((select id from club_moment), true) $$, 'people like Moments');
select lives_ok($$ select public.add_comment(null, (select id from club_moment), 'Can''t wait!') $$, 'and comment on them');
select results_eq($$ select like_count, liked, comment_count from public.moments_feed(50, null) where item_id = (select id from club_moment) $$,
  $$ values (1, true, 1) $$, 'counts and your like come back with the feed');
select is((select count(*)::int from public.comments_for((select id from asha_post), (select id from club_moment))), 0,
  'comments are only listed for one post or Moment at a time');
select throws_ok($$ select public.delete_moment((select id from club_moment)) $$, '42501', null, 'others can''t delete a Moment');
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is(public.delete_moment((select id from club_moment)), 'vid_club', 'the club''s organizers can (and get the video to remove)');
reset role;
set local role service_role;
select public.moment_video((select id from meena_moment), null, 'processing');
reset role;
select is((select status from public.moments where id = (select id from meena_moment)), 'ready',
  'a late status check never takes a ready Moment back');
set local role authenticated;

-- The club directory (P50)
set local request.jwt.claims to '{"sub": "f9000000-0000-0000-0000-000000000003", "role": "authenticated"}';
select public.set_follow_club((select club from ids), true);
select results_eq($$ select name, following, upcoming_events from public.club_directory('moment', null, 10, 0) $$,
  $$ values ('Moment Club'::text, true, 1) $$, 'the directory finds clubs, with whether you follow and what''s coming up');
select is((select count(*)::int from public.club_directory('hidden', null, 10, 0)), 0, 'clubs waiting for approval aren''t listed');

select * from finish();
rollback;
