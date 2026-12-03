-- Three kinds of account (DECISIONS.md P45): user, organizer and Nikl admin.
--
-- To host, a person creates a club (as before) and becomes its organizer. Every organizer of a club
-- can do everything: events, tickets, money, refunds, posts, stories and check-in at the door. The
-- old owner / admin / door staff roles become one: door staff become organizers. The person who
-- created the club keeps the `owner` value only so nobody can remove them; people never see it.

update public.club_members set role = 'admin' where role = 'checkin';
alter table public.club_members
  add constraint club_members_organizers check (role in ('owner', 'admin'));

-- Any organizer adds another organizer by username.
drop function public.add_club_member(uuid, text, public.club_role);

create function public.add_club_member(p_club_id uuid, p_username text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'Only the club''s organizers can add people.' using errcode = '42501';
  end if;
  select p.id into who from public.profiles p
  where lower(p.username) = lower(ltrim(btrim(coalesce(p_username, '')), '@'));
  if who is null then
    raise exception 'No one on Nikl has that username.' using errcode = '22023';
  end if;
  if exists (select 1 from public.club_members m where m.club_id = p_club_id and m.user_id = who and m.status = 'active') then
    raise exception 'They''re already an organizer.' using errcode = '22023';
  end if;
  if (select count(*) from public.club_members m where m.club_id = p_club_id and m.status = 'active') >= 20 then
    raise exception 'A club can have up to 20 organizers.' using errcode = '22023';
  end if;
  insert into public.club_members (club_id, user_id, role, status)
  values (p_club_id, who, 'admin', 'active')
  on conflict (club_id, user_id) do update set role = 'admin', status = 'active';
  insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
  values (who, 'club_team', 'club', p_club_id, 'club', p_club_id, jsonb_build_object('role', 'organizer'));
  return who;
end;
$$;

-- Any organizer removes another, anyone can leave; the person who created the club stays.
create or replace function public.remove_club_member(p_club_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  their_role public.club_role;
begin
  select m.role into their_role from public.club_members m
  where m.club_id = p_club_id and m.user_id = p_user_id;
  if their_role is null then
    return;
  end if;
  if their_role = 'owner' then
    raise exception 'The person who created the club can''t be removed.' using errcode = '22023';
  end if;
  if not (p_user_id = auth.uid() or public.is_club_admin(p_club_id)) then
    raise exception 'Only the club''s organizers can remove people.' using errcode = '42501';
  end if;
  delete from public.club_members m where m.club_id = p_club_id and m.user_id = p_user_id;
end;
$$;

-- "You're now an organizer of …" instead of team roles.
CREATE OR REPLACE FUNCTION public.notification_text(p_type text, p_data jsonb, p_actor_type author_type, p_actor_id uuid, p_target_type text, p_target_id uuid)
 RETURNS TABLE(title text, body text, path text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who     text;
  handle  text;
  ev      text := coalesce(p_data ->> 'event', 'your event');
  slug    text := p_data ->> 'slug';
  at_text text := case when coalesce(p_data ->> 'starts_at', '') <> '' then public.ist_when((p_data ->> 'starts_at')::timestamptz) end;
  amount  text := case when (p_data ->> 'amount_paise') ~ '^\d+$' then public.rupees((p_data ->> 'amount_paise')::integer) end;
  refund  integer := case when (p_data ->> 'refund_paise') ~ '^\d+$' then (p_data ->> 'refund_paise')::integer else 0 end;
  likes   integer := case when (p_data ->> 'count') ~ '^\d+$' then (p_data ->> 'count')::integer else 1 end;
  event_path text := case when slug is not null then '/event/' || slug else '/tickets' end;
begin
  if p_actor_type = 'user' then
    select coalesce(p.name, p.username), p.username into who, handle from public.profiles p where p.id = p_actor_id;
  elsif p_actor_type = 'club' then
    select c.name, c.handle into who, handle from public.clubs c where c.id = p_actor_id;
  end if;
  who := coalesce(who, 'Someone');

  case p_type
    when 'follow' then
      title := 'New follower';
      body := who || coalesce(' (@' || handle || ')', '') || ' started following you.';
      path := case when handle is not null then '/u/' || handle else '/profile' end;
    when 'like' then
      title := 'New like';
      body := who || case when likes > 2 then ' and ' || (likes - 1) || ' others' when likes = 2 then ' and 1 other' else '' end
              || ' liked your post.';
      path := '/post/' || p_target_id;
    when 'new_event' then
      title := who;
      body := 'New event: ' || ev || coalesce(' · ' || at_text, '');
      path := event_path;
    when 'friend_going' then
      title := 'A friend is going';
      body := who || ' is going to ' || ev || coalesce(' · ' || at_text, '') || '.';
      path := event_path;
    when 'reminder_day' then
      title := 'Tomorrow: ' || ev;
      body := coalesce(at_text, 'Tomorrow') || coalesce(' at ' || (p_data ->> 'venue'), '') || '. Your ticket is in Tickets.';
      path := '/tickets';
    when 'reminder_soon' then
      title := 'Starting soon: ' || ev;
      body := coalesce(at_text, 'Soon') || coalesce(' at ' || (p_data ->> 'venue'), '') || '. Have your QR code ready.';
      path := '/tickets';
    when 'waitlist_open' then
      title := 'A spot opened up';
      body := ev || coalesce(' · ' || at_text, '') || '. Book it before someone else does.';
      path := event_path;
    when 'booking_confirmed' then
      title := 'You''re going!';
      body := ev || coalesce(' · ' || at_text, '') || '. Your tickets are in Tickets.';
      path := '/tickets';
    when 'booking_refunded' then
      title := 'Booking refunded';
      body := ev || ': ' || coalesce(amount, 'your money') || ' comes back to you in 5–7 working days.';
      path := '/tickets';
    when 'booking_cancelled' then
      title := 'RSVP cancelled';
      body := 'The club cancelled your RSVP for ' || ev || '.';
      path := '/tickets';
    when 'event_cancelled' then
      title := 'Event cancelled';
      body := ev || coalesce(' on ' || at_text, '') || ' was cancelled.'
              || case when refund > 0 then ' A full refund of ' || public.rupees(refund) || ' is on its way.' else '' end;
      path := '/tickets';
    when 'refund_processed' then
      title := 'Refund sent';
      body := coalesce(amount, 'Your refund') || ' for ' || ev || ' is on its way to your account.';
      path := '/tickets';
    when 'moderation' then
      if p_data ->> 'decision' = 'rejected' then
        title := 'Your ' || coalesce(p_target_type, 'post') || ' was removed';
        body := coalesce(nullif(p_data ->> 'note', ''), 'It didn''t follow Nikl''s community rules.');
      else
        title := 'Your ' || coalesce(p_target_type, 'post') || ' is live';
        body := 'Nikl checked it and everyone can see it now.';
      end if;
      path := '/profile';
    when 'club_team' then
      title := 'You''re now an organizer of ' || who;
      body := 'You can create and run its events: tickets, money, refunds and check-in at the door.';
      path := case when p_data ->> 'role' = 'admin' then '/profile' else '/checkin' end;
    when 'badge' then
      title := 'New badge: ' || coalesce(p_data ->> 'name', 'City Passport') || coalesce(' ' || (p_data ->> 'icon'), '');
      body := coalesce(p_data ->> 'description', 'See it in your City Passport.') || ' See it in your City Passport.';
      path := '/profile';
    else
      title := 'Nikl';
      body := 'Something new for you.';
      path := '/';
  end case;
  return next;
end;
$function$;

-- Deleting an account (P41) with one organizer role: refuse only when you're a live club's ONLY
-- organizer; otherwise another organizer takes over as the club's creator.
create or replace function public.delete_my_account()
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  paths  text[] := '{}';
  n      integer;
  club   text;
  b      record;
begin
  if uid is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  perform 1 from public.profiles p where p.id = uid for update;
  if not found then
    raise exception 'Log in first.' using errcode = '42501';
  end if;

  if exists (select 1 from public.bookings bk
             where bk.user_id = uid and bk.status in ('held', 'payment_pending')
               and bk.hold_expires_at > now()) then
    raise exception 'You''re in the middle of a booking. Finish it or try again in 10 minutes.' using errcode = '22023';
  end if;

  select count(*) into n
  from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
  where bk.user_id = uid and bk.status = 'confirmed' and bk.total_paise > 0
    and coalesce(o.ends_at, o.starts_at + interval '4 hours') > now()
    and o.status <> 'cancelled';
  if n > 0 then
    raise exception 'You have paid tickets for % upcoming event%. Delete your account after they''re over, or ask the club for a refund first.',
      n, case when n = 1 then '' else 's' end using errcode = '22023';
  end if;

  -- Clubs this person is the only organizer of. One that was never approved (so never sold a ticket)
  -- goes with the account; a live one needs another organizer first (P45). Clubs with other organizers
  -- simply carry on (the longest-serving one takes over as the club's creator).
  create temp table if not exists _sole_clubs (id uuid, name text, live boolean) on commit drop;
  delete from _sole_clubs;
  insert into _sole_clubs
  select c.id, c.name,
         c.review_status not in ('pending', 'rejected')
         or exists (select 1 from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
                    join public.events e on e.id = o.event_id where e.club_id = c.id)
  from public.club_members m join public.clubs c on c.id = m.club_id
  where m.user_id = uid and m.status = 'active'
    and not exists (select 1 from public.club_members o
                    where o.club_id = m.club_id and o.user_id <> uid and o.status = 'active');
  select sc.name into club from _sole_clubs sc where sc.live limit 1;
  if club is not null then
    raise exception 'You''re the only organizer of %. Add another organizer first, or write to Nikl to close the club.', club
      using errcode = '22023';
  end if;

  -- Upcoming free RSVPs: cancel them so the spots go to others.
  for b in
    select bk.id
    from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
    where bk.user_id = uid and bk.status = 'confirmed' and bk.total_paise = 0 and o.starts_at > now()
  loop
    perform public.void_booking(b.id, 'Account deleted');
  end loop;

  -- Photo files to remove: personal posts and stories, the profile photo and one waiting for a check.
  select coalesce(array_agg(distinct x.path), '{}') into paths
  from (
    select pm.url as path
    from public.post_media pm join public.posts p on p.id = pm.post_id
    where p.author_type = 'user' and p.author_id = uid
    union all
    select s.media_url from public.stories s
    where s.author_type = 'user' and s.author_id = uid and s.media_url is not null
    union all
    select p.avatar_url from public.profiles p where p.id = uid and p.avatar_url is not null
    union all
    select pp.profile_pending ->> 'avatar' from public.profiles_private pp
    where pp.id = uid and pp.profile_pending ? 'avatar'
  ) x
  -- only files in the person's own folder, and not ones a club post or story also uses
  where x.path like uid::text || '/%'
    and not exists (select 1 from public.post_media pm2 join public.posts p2 on p2.id = pm2.post_id
                    where pm2.url = x.path and p2.author_type = 'club')
    and not exists (select 1 from public.stories s2 where s2.media_url = x.path and s2.author_type = 'club');

  delete from public.posts p where p.author_type = 'user' and p.author_id = uid;
  delete from public.stories s where s.author_type = 'user' and s.author_id = uid;
  delete from public.follows f where f.follower_id = uid or (f.target_type = 'user' and f.target_id = uid);
  delete from public.likes l where l.user_id = uid;
  delete from public.saves s where s.user_id = uid;
  delete from public.story_views v where v.user_id = uid;
  delete from public.post_tags t where t.tagged_user_id = uid;
  delete from public.waitlist w where w.user_id = uid;
  delete from public.user_badges ub where ub.user_id = uid;
  delete from public.push_tokens t where t.user_id = uid;
  delete from public.blocks bl where bl.user_id = uid or bl.blocked_user_id = uid;
  -- Clubs this person created that have other organizers: the longest-serving one takes over.
  update public.club_members m set role = 'owner'
  where (m.club_id, m.user_id) in (
    select distinct on (o.club_id) o.club_id, o.user_id
    from public.club_members mine
    join public.club_members o on o.club_id = mine.club_id and o.user_id <> uid and o.status = 'active'
    where mine.user_id = uid and mine.role = 'owner'
    order by o.club_id, o.created_at, o.user_id);
  delete from public.club_members m where m.user_id = uid;
  delete from public.clubs c where c.id in (select sc.id from _sole_clubs sc where not sc.live);
  delete from public.platform_admins a where a.user_id = uid;
  delete from public.poster_ai_usage u where u.user_id = uid;
  delete from public.notifications nt where nt.user_id = uid or (nt.actor_type = 'user' and nt.actor_id = uid);

  -- No username: the profile can't be found, followed or searched; past guest lists say "Deleted account".
  update public.profiles
  set name = 'Deleted account', username = null, avatar_url = null, bio = null, area = null,
      interests = '{}', is_private = true
  where id = uid;
  update public.profiles_private
  set phone = null, dob_year = null, share_going = false, profile_pending = null, profile_pending_at = null,
      notification_prefs = '{}'::jsonb, deleted_at = coalesce(deleted_at, now())
  where id = uid;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, after)
  values (uid, 'account.delete', 'profile', uid::text, jsonb_build_object('files', cardinality(paths)));
  return paths;
end;
$$;

revoke execute on function public.add_club_member(uuid, text) from public, anon;
grant execute on function public.add_club_member(uuid, text) to authenticated;
