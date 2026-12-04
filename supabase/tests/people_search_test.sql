-- Finding people (P53): search by name or @username, people you may know, "Let people find me".
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, phone, aud, role) values
  ('fb000000-0000-0000-0000-000000000001', '919000000141', 'authenticated', 'authenticated'),  -- me (Asha)
  ('fb000000-0000-0000-0000-000000000002', '919000000142', 'authenticated', 'authenticated'),  -- Riya, a friend
  ('fb000000-0000-0000-0000-000000000003', '919000000143', 'authenticated', 'authenticated'),  -- Ravi, Riya's friend
  ('fb000000-0000-0000-0000-000000000004', '919000000144', 'authenticated', 'authenticated'),  -- Meena, follows me
  ('fb000000-0000-0000-0000-000000000005', '919000000145', 'authenticated', 'authenticated');  -- Omar, hidden
update public.profiles set username = 'asha13', name = 'Asha Das', area = 'Patia', interests = '{music,food}' where id = 'fb000000-0000-0000-0000-000000000001';
update public.profiles set username = 'riya13', name = 'Riya Sen', area = 'Saheed Nagar' where id = 'fb000000-0000-0000-0000-000000000002';
update public.profiles set username = 'ravi13', name = 'Ravi Kumar', area = 'Patia', interests = '{music}' where id = 'fb000000-0000-0000-0000-000000000003';
update public.profiles set username = 'meena13', name = 'Meena Rao' where id = 'fb000000-0000-0000-0000-000000000004';
update public.profiles set username = 'omar13', name = 'Omar Khan' where id = 'fb000000-0000-0000-0000-000000000005';

set local role authenticated;
-- Asha follows Riya; Riya follows Ravi; Meena follows Asha
set local request.jwt.claims to '{"sub": "fb000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select public.set_follow_user('fb000000-0000-0000-0000-000000000002', true);
set local request.jwt.claims to '{"sub": "fb000000-0000-0000-0000-000000000002", "role": "authenticated"}';
select public.set_follow_user('fb000000-0000-0000-0000-000000000003', true);
set local request.jwt.claims to '{"sub": "fb000000-0000-0000-0000-000000000004", "role": "authenticated"}';
select public.set_follow_user('fb000000-0000-0000-0000-000000000001', true);
-- Omar turns "Let people find me" off
set local request.jwt.claims to '{"sub": "fb000000-0000-0000-0000-000000000005", "role": "authenticated"}';
select public.set_notification_settings('{}'::jsonb, null, false);
select is((select discoverable from public.my_notification_settings()), false, 'people can switch off being found');

-- Search
set local request.jwt.claims to '{"sub": "fb000000-0000-0000-0000-000000000001", "role": "authenticated"}';
select is((select username from public.search_people('riya13') where username like '%13'), 'riya13', 'search finds a username');
select is((select username from public.search_people('@riya') where username like '%13'), 'riya13', 'with or without the @');
select is((select count(*)::int from public.search_people('kumar') where username like '%13'), 1, 'and names');
select is((select i_follow from public.search_people('riya') where username like '%13'), true, 'and says who you follow');
select is((select follows_me from public.search_people('meena') where username like '%13'), true, 'and who follows you');
select is((select mutuals from public.search_people('ravi') where username like '%13'), 1, 'and how many people you follow follow them');
select is((select count(*)::int from public.search_people('omar') where username like '%13'), 0, 'people who switched it off aren''t found');
select is((select count(*)::int from public.search_people('asha') where username like '%13'), 0, 'you aren''t in your own results');
select is((select count(*)::int from public.search_people('r') where username like '%13'), 0, 'one letter is too short');
select is((select count(*)::int from public.search_people('%') where username like '%13'), 0, 'and wildcards are plain text');
select is((select count(*)::int from public.search_people('919000000143') where username like '%13'), 0, 'phone numbers never match');

-- People you may know
select is((select reason from public.suggested_people() where username = 'meena13'), 'Follows you', 'someone who follows you is suggested first');
select is((select reason from public.suggested_people() where username = 'ravi13'), 'Followed by Riya', 'and friends of friends');
select is((select count(*)::int from public.suggested_people() where username in ('riya13', 'omar13')), 0,
  'not people you follow, or who switched it off');

-- Blocks
select public.set_block('fb000000-0000-0000-0000-000000000003', true);
select is((select count(*)::int from public.search_people('ravi') where username like '%13'), 0, 'blocked people never show up');

select * from finish();
rollback;
