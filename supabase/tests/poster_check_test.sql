-- Event posters must be the person's own upload in Nikl's "posters" bucket (S11, checked by the
-- database now that the app creates events too, P47).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, phone, aud, role) values
  ('e8000000-0000-0000-0000-000000000001', '919000000111', 'authenticated', 'authenticated'),
  ('e8000000-0000-0000-0000-000000000002', '919000000112', 'authenticated', 'authenticated');
update public.profiles set username = 'poster.owner', name = 'Poster Owner' where id = 'e8000000-0000-0000-0000-000000000001';
update public.profiles set username = 'poster.other', name = 'Other' where id = 'e8000000-0000-0000-0000-000000000002';
insert into storage.objects (bucket_id, name, owner) values
  ('posters', 'e8000000-0000-0000-0000-000000000001/11111111-1111-1111-1111-111111111111.jpg', 'e8000000-0000-0000-0000-000000000001'),
  ('posters', 'e8000000-0000-0000-0000-000000000002/22222222-2222-2222-2222-222222222222.jpg', 'e8000000-0000-0000-0000-000000000002');

set local role authenticated;
set local request.jwt.claims to '{"sub": "e8000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.create_club('Poster Club', 'poster.club', 'music', null, 'Patia', null);
create temp table c as select id from public.clubs where handle = 'poster.club';

select lives_ok($$ select public.create_event((select id from c), 'Own Poster', 'music', now() + interval '3 days',
  p_venue_name => 'Hall',
  p_poster_url => 'http://127.0.0.1:54321/storage/v1/object/public/posters/e8000000-0000-0000-0000-000000000001/11111111-1111-1111-1111-111111111111.jpg') $$,
  'your own uploaded poster is accepted');
select throws_ok($$ select public.create_event((select id from c), 'Someone Else''s', 'music', now() + interval '3 days',
  p_venue_name => 'Hall',
  p_poster_url => 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/posters/e8000000-0000-0000-0000-000000000002/22222222-2222-2222-2222-222222222222.jpg') $$,
  '22023', 'Upload the poster again.', 'someone else''s poster isn''t');
select throws_ok($$ select public.create_event((select id from c), 'Tracking Pixel', 'music', now() + interval '3 days',
  p_venue_name => 'Hall', p_poster_url => 'https://example.com/pixel.png') $$,
  '22023', 'Upload the poster again.', 'nor an image from another website');
select throws_ok($$ select public.create_event((select id from c), 'Other Server', 'music', now() + interval '3 days',
  p_venue_name => 'Hall',
  p_poster_url => 'https://tracker.example/storage/v1/object/public/posters/e8000000-0000-0000-0000-000000000001/11111111-1111-1111-1111-111111111111.jpg') $$,
  '22023', 'Upload the poster again.', 'nor your own file addressed on another server');
select throws_ok($$ select public.create_event((select id from c), 'Missing File', 'music', now() + interval '3 days',
  p_venue_name => 'Hall',
  p_poster_url => 'http://127.0.0.1:54321/storage/v1/object/public/posters/e8000000-0000-0000-0000-000000000001/33333333-3333-3333-3333-333333333333.jpg') $$,
  '22023', 'Upload the poster again.', 'nor a file that was never uploaded');
select throws_ok($$ update public.events set poster_url = 'https://example.com/x.jpg' where title = 'Own Poster' $$,
  '22023', 'Upload the poster again.', 'changing a poster is checked too');
select lives_ok($$ update public.events set title = 'Own Poster Night' where title = 'Own Poster' $$,
  'other edits don''t re-check an existing poster');
select lives_ok($$ update public.events set poster_url = null where title = 'Own Poster Night' $$, 'removing the poster is fine');

select * from finish();
rollback;
