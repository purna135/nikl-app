-- =============================================================================
-- Week 9: featured events, profiles (photo, bio, follower lists), City Passport, event views
-- (DEV_PLAN week 9; DECISIONS.md P38–P40, T36–T37)
--
-- * Nikl admins feature events for a number of days (an admin-only table: club admins can edit
--   every column of their events, so featuring can't be one of them).
-- * Profiles are edited through update_profile() and set_profile_photo() (a photo in your own
--   post-media folder); direct updates are closed.
-- * Follower and following lists (public, P19).
-- * City Passport: badges earned by going to events (a ticket checked in at the door), category
--   stamps and counts on your profile; a new badge is an Activity item.
-- * Event views: one count per device per day, so organizers see views → saves → bookings.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Featured events (P38)
-- -----------------------------------------------------------------------------
create table public.featured_events (
  event_id    uuid primary key references public.events (id) on delete cascade,
  until       timestamptz not null,
  note        text check (char_length(note) <= 200),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.featured_events enable row level security;
create policy "featured events are public" on public.featured_events
  for select to anon, authenticated using (until > now());
revoke insert, update, delete on public.featured_events from anon, authenticated;

-- Events featured right now that anyone can see (published, public, live club, a date ahead).
create function public.featured_event_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.event_id
  from public.featured_events f
  join public.events e on e.id = f.event_id
  join public.clubs c on c.id = e.club_id
  where f.until > now() and e.status = 'published' and e.visibility = 'public' and c.review_status = 'approved'
    and exists (select 1 from public.event_occurrences o
                where o.event_id = e.id and o.status = 'scheduled'
                  and coalesce(o.ends_at, o.starts_at + interval '2 hours') > now())
  order by f.created_at desc;
$$;

create function public.feature_event(p_event_id uuid, p_days integer, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can feature events.' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Feature an event for 1 to 30 days.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'published' and e.visibility = 'public') then
    raise exception 'Only published, public events can be featured.' using errcode = '22023';
  end if;
  insert into public.featured_events (event_id, until, note, created_by)
  values (p_event_id, now() + make_interval(days => p_days), nullif(btrim(p_note), ''), auth.uid())
  on conflict (event_id) do update set until = excluded.until, note = excluded.note, created_by = excluded.created_by, created_at = now();
  insert into public.audit_log (actor_id, action, entity_type, entity_id, after)
  values (auth.uid(), 'event.feature', 'event', p_event_id::text, jsonb_build_object('days', p_days, 'note', p_note));
end;
$$;

create function public.unfeature_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can change featured events.' using errcode = '42501';
  end if;
  delete from public.featured_events f where f.event_id = p_event_id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'event.unfeature', 'event', p_event_id::text);
end;
$$;

-- The admin page: what's featured (also expired, for the record).
create function public.admin_featured()
returns table (event_id uuid, title text, slug text, club_name text, until timestamptz, note text, live boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can see this.' using errcode = '42501';
  end if;
  return query
  select f.event_id, e.title, e.slug, c.name, f.until, f.note, f.until > now()
  from public.featured_events f
  join public.events e on e.id = f.event_id
  join public.clubs c on c.id = e.club_id
  order by (f.until > now()) desc, f.until desc
  limit 100;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profiles (P39)
-- -----------------------------------------------------------------------------
-- Photos and words people add to their profile are checked like their posts (P20): while the review
-- switch is on, a new photo or bio waits in profiles_private.profile_pending (only the person sees it)
-- until a Nikl admin approves it. Removing a photo or bio is never held back.
alter table public.profiles_private
  add column profile_pending     jsonb,          -- {"avatar": "<path>", "bio": "<text>"}: either key
  add column profile_pending_at  timestamptz;

-- Edit your profile. The same rules as setting it up, plus a bio of up to 300 characters.
-- Returns 'live', or 'pending' when the new bio waits for Nikl's check.
create function public.update_profile(p_name text, p_username text, p_bio text, p_area text, p_interests text[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  uname    text := lower(btrim(coalesce(p_username, '')));
  new_bio  text := nullif(btrim(coalesce(p_bio, '')), '');
  old_bio  text;
  held     boolean := false;
begin
  if uid is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 60 then
    raise exception 'Enter your name.' using errcode = '22023';
  end if;
  if uname !~ '^[a-z0-9._]{3,24}$' or uname like '.%' or uname like '%.' or uname like '%..%' then
    raise exception 'Use 3–24 letters, numbers, dots or underscores for your username.' using errcode = '22023';
  end if;
  if char_length(coalesce(new_bio, '')) > 300 then
    raise exception 'Keep your bio under 300 characters.' using errcode = '22023';
  end if;
  if (select count(distinct i) from unnest(coalesce(p_interests, '{}')) i) < 3 or cardinality(p_interests) > 12 then
    raise exception 'Pick at least 3 things you''re into.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_interests) i where not public.is_valid_category(i)) then
    raise exception 'Pick your interests from the list.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_area, '')) > 40 then
    raise exception 'Pick an area from the list.' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles p where lower(p.username) = uname and p.id <> uid) then
    raise exception 'That username is taken. Try another one.' using errcode = '23505';
  end if;

  select p.bio into old_bio from public.profiles p where p.id = uid;
  held := new_bio is not null and new_bio is distinct from old_bio and public.moderation_default() = 'pending';
  update public.profiles
  set name = btrim(p_name), username = uname, area = nullif(btrim(p_area), ''),
      interests = (select array_agg(distinct i) from unnest(p_interests) i),
      bio = case when held then old_bio else new_bio end
  where id = uid;
  update public.profiles_private pp
  set profile_pending = nullif(case when held then coalesce(pp.profile_pending, '{}'::jsonb) || jsonb_build_object('bio', new_bio)
                                    else coalesce(pp.profile_pending, '{}'::jsonb) - 'bio' end, '{}'::jsonb),
      profile_pending_at = case when held then now() else pp.profile_pending_at end
  where pp.id = uid;
  return case when held then 'pending' else 'live' end;
end;
$$;

-- Your profile photo: a photo you uploaded to your own post-media folder (S13), or null to remove it.
-- Returns 'live', or 'pending' when it waits for Nikl's check (P20).
create function public.set_profile_photo(p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if p_path is not null and not public.valid_media_path(p_path, auth.uid()) then
    raise exception 'That photo isn''t in your uploads. Try again.' using errcode = '22023';
  end if;
  if p_path is not null and public.moderation_default() = 'pending' then
    update public.profiles_private pp
    set profile_pending = coalesce(pp.profile_pending, '{}'::jsonb) || jsonb_build_object('avatar', p_path),
        profile_pending_at = now()
    where pp.id = auth.uid();
    return 'pending';
  end if;
  update public.profiles set avatar_url = p_path where id = auth.uid();
  update public.profiles_private pp
  set profile_pending = nullif(coalesce(pp.profile_pending, '{}'::jsonb) - 'avatar', '{}'::jsonb)
  where pp.id = auth.uid();
  return 'live';
end;
$$;

-- Nikl admins: profile photos and bios waiting for a check, oldest first.
create function public.pending_profiles()
returns table (user_id uuid, username text, name text, avatar_url text, bio text, new_avatar text, new_bio text, since timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can see this.' using errcode = '42501';
  end if;
  return query
  select p.id, p.username, p.name, p.avatar_url, p.bio, pp.profile_pending ->> 'avatar', pp.profile_pending ->> 'bio', pp.profile_pending_at
  from public.profiles_private pp join public.profiles p on p.id = pp.id
  where pp.profile_pending is not null
  order by pp.profile_pending_at
  limit 100;
end;
$$;

-- Approve (the new photo or bio goes live) or decline (it's dropped; the person is told why). Returns
-- the declined photo's path so the caller deletes the file.
create function public.moderate_profile(p_user_id uuid, p_decision text, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending jsonb;
  note    text := left(nullif(btrim(p_note), ''), 300);
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can check profiles.' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Approve or decline.' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and note is null then
    raise exception 'Add a short reason for the person.' using errcode = '22023';
  end if;
  select pp.profile_pending into pending from public.profiles_private pp where pp.id = p_user_id for update;
  if pending is null then
    return null;
  end if;
  if p_decision = 'approved' then
    update public.profiles p
    set avatar_url = case when pending ? 'avatar' then pending ->> 'avatar' else p.avatar_url end,
        bio = case when pending ? 'bio' then pending ->> 'bio' else p.bio end
    where p.id = p_user_id;
  end if;
  update public.profiles_private pp set profile_pending = null, profile_pending_at = null where pp.id = p_user_id;
  insert into public.notifications (user_id, type, target_type, target_id, data)
  values (p_user_id, 'moderation', 'profile update', p_user_id,
          jsonb_strip_nulls(jsonb_build_object('decision', p_decision, 'note', case when p_decision = 'rejected' then note end)));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, after)
  values (auth.uid(), 'profile.moderate', 'profile', p_user_id::text,
          jsonb_strip_nulls(jsonb_build_object('decision', p_decision, 'note', note, 'pending', pending)));
  return case when p_decision = 'rejected' then pending ->> 'avatar' end;
end;
$$;

-- Profiles are changed only through the functions above (and complete_profile).
revoke update on public.profiles from anon, authenticated;
grant update (is_private) on public.profiles to authenticated;

-- People who follow a person or a club (newest first), with whether you follow them back.
create function public.follower_list(p_target_type public.follow_target, p_target_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table (user_id uuid, name text, username text, avatar_url text, i_follow boolean, is_me boolean, followed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.username, p.avatar_url,
         exists (select 1 from public.follows g where g.follower_id = auth.uid() and g.target_type = 'user' and g.target_id = p.id),
         coalesce(p.id = auth.uid(), false), f.created_at
  from public.follows f
  join public.profiles p on p.id = f.follower_id
  where f.target_type = p_target_type and f.target_id = p_target_id and p.username is not null
    and not public.is_blocked_between(coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid), p.id)
  order by f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Who and which clubs a person follows (newest first).
create function public.following_list(p_user_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table (target_type text, target_id uuid, name text, handle text, avatar_url text, category text, i_follow boolean, is_me boolean, followed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.target_type::text, f.target_id,
         case f.target_type when 'user' then coalesce(p.name, p.username) else c.name end,
         case f.target_type when 'user' then p.username else c.handle end,
         case f.target_type when 'user' then p.avatar_url else c.logo_url end,
         c.category,
         exists (select 1 from public.follows g where g.follower_id = auth.uid() and g.target_type = f.target_type and g.target_id = f.target_id),
         coalesce(f.target_type = 'user' and f.target_id = auth.uid(), false),
         f.created_at
  from public.follows f
  left join public.profiles p on f.target_type = 'user' and p.id = f.target_id
  left join public.clubs c on f.target_type = 'club' and c.id = f.target_id
  where f.follower_id = p_user_id
    and (f.target_type = 'club' and c.review_status = 'approved'
         or f.target_type = 'user' and p.username is not null
            and not public.is_blocked_between(coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid), p.id))
    and not public.is_blocked_between(coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid), p_user_id)
  order by f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- -----------------------------------------------------------------------------
-- City Passport (P40)
-- -----------------------------------------------------------------------------
-- Early sample badges that nothing awards go; these eight are the real set.
delete from public.badges
where id not in ('first_event', 'regular', 'explorer', 'all_rounder', 'club_hopper', 'early_bird', 'night_owl', 'weekend_warrior');
insert into public.badges (id, name, description, icon) values
  ('first_event',     'First night out',  'Went to your first event on Nikl.', '🎟️'),
  ('regular',         'Regular',          'Went to 5 events.', '🔁'),
  ('explorer',        'Explorer',         'Tried 3 different kinds of events.', '🧭'),
  ('all_rounder',     'All-rounder',      'Tried 6 different kinds of events.', '🌈'),
  ('club_hopper',     'Club hopper',      'Went to events by 3 different clubs.', '🦘'),
  ('early_bird',      'Early bird',       'Went to an event that started before 8 AM.', '🌅'),
  ('night_owl',       'Night owl',        'Went to an event that started at 9 PM or later.', '🌙'),
  ('weekend_warrior', 'Weekend warrior',  'Went to 2 events in one weekend.', '🎉')
on conflict (id) do update set name = excluded.name, description = excluded.description, icon = excluded.icon;

-- Gives the badges a person has earned and not got yet; each new one is an Activity item.
-- Going to an event means a ticket checked in at the door.
create function public.award_badges(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  stats   record;
  weekend boolean;
  b       record;
  n       integer := 0;
begin
  select count(distinct t.occurrence_id)::integer as events,
         count(distinct e.category)::integer as categories,
         count(distinct e.club_id)::integer as clubs,
         coalesce(bool_or(extract(hour from (o.starts_at at time zone 'Asia/Kolkata')) < 8), false) as early,
         coalesce(bool_or(extract(hour from (o.starts_at at time zone 'Asia/Kolkata')) >= 21), false) as late
    into stats
  from public.tickets t
  join public.event_occurrences o on o.id = t.occurrence_id
  join public.events e on e.id = o.event_id
  where t.user_id = p_user_id and t.status = 'used';

  select exists (
    select 1
    from public.tickets t join public.event_occurrences o on o.id = t.occurrence_id
    where t.user_id = p_user_id and t.status = 'used'
      and extract(isodow from (o.starts_at at time zone 'Asia/Kolkata')) in (6, 7)
    group by date_trunc('week', o.starts_at at time zone 'Asia/Kolkata')
    having count(distinct o.id) >= 2) into weekend;

  for b in
    select x.id, x.name, x.description, x.icon from public.badges x
    where ((x.id = 'first_event' and stats.events >= 1)
        or (x.id = 'regular' and stats.events >= 5)
        or (x.id = 'explorer' and stats.categories >= 3)
        or (x.id = 'all_rounder' and stats.categories >= 6)
        or (x.id = 'club_hopper' and stats.clubs >= 3)
        or (x.id = 'early_bird' and stats.early)
        or (x.id = 'night_owl' and stats.late)
        or (x.id = 'weekend_warrior' and weekend))
      and not exists (select 1 from public.user_badges u where u.user_id = p_user_id and u.badge_id = x.id)
  loop
    insert into public.user_badges (user_id, badge_id) values (p_user_id, b.id) on conflict do nothing;
    insert into public.notifications (user_id, type, target_type, data)
    values (p_user_id, 'badge', 'badge', jsonb_build_object('badge', b.id, 'name', b.name, 'description', b.description, 'icon', b.icon));
    n := n + 1;
  end loop;
  return n;
end;
$$;

create function public.ticket_used_badges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.award_badges(new.user_id);
  return new;
end;
$$;

create trigger tickets_used_badges
  after update of status on public.tickets
  for each row
  when (new.status = 'used' and old.status is distinct from 'used')
  execute function public.ticket_used_badges();

-- A person's City Passport: events and clubs gone to, the kinds of events tried (stamps), and every
-- badge with when it was earned (null: not yet). Public like the rest of a profile, except between
-- people who blocked each other.
create function public.city_passport(p_username text)
returns table (events integer, clubs integer, categories text[], badges jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with person as (
    select p.id from public.profiles p
    where lower(p.username) = lower(p_username)
      and not public.is_blocked_between(coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid), p.id)
  ), went as (
    select distinct o.id as occurrence_id, e.category, e.club_id
    from person
    join public.tickets t on t.user_id = person.id and t.status = 'used'
    join public.event_occurrences o on o.id = t.occurrence_id
    join public.events e on e.id = o.event_id
  )
  select (select count(*)::integer from went),
         (select count(distinct club_id)::integer from went),
         coalesce((select array_agg(distinct category order by category) from went), '{}'),
         (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'description', b.description, 'icon', b.icon,
                                                       'earned_at', u.earned_at)
                                    order by u.earned_at nulls last, b.created_at, b.id), '[]'::jsonb)
          from public.badges b
          left join public.user_badges u on u.badge_id = b.id and u.user_id = (select id from person))
  from person;
$$;

-- -----------------------------------------------------------------------------
-- Event views (T37): one per device per day, for organizers' views → saves → bookings
-- -----------------------------------------------------------------------------
create table public.event_views (
  event_id  uuid not null references public.events (id) on delete cascade,
  day       date not null default (now() at time zone 'Asia/Kolkata')::date,
  viewer    text not null check (viewer ~ '^[A-Za-z0-9_-]{8,64}$'),
  source    text not null check (source in ('web', 'app')),
  primary key (event_id, day, viewer)
);
alter table public.event_views enable row level security;   -- no policies: functions only
revoke all on public.event_views from anon, authenticated;

-- `p_viewer` is a random id the browser or phone made up (not the person): it only stops one device
-- counting twice in a day.
create function public.record_event_view(p_event_id uuid, p_viewer text, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_viewer !~ '^[A-Za-z0-9_-]{8,64}$' or p_source not in ('web', 'app') then
    return;
  end if;
  if not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'published') then
    return;
  end if;
  insert into public.event_views (event_id, viewer, source) values (p_event_id, p_viewer, p_source)
  on conflict do nothing;
end;
$$;

-- For the club's owners and admins: views (devices per day, all time and the last 7 days), saves,
-- bookings and tickets, check-ins.
create function public.event_stats(p_event_id uuid)
returns table (views integer, views_7d integer, web_views integer, app_views integer, saves integer, bookings integer,
               tickets integer, checked_in integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.can_manage_event(p_event_id) or public.is_platform_admin()) then
    raise exception 'Only the club''s owners and admins can see these numbers.' using errcode = '42501';
  end if;
  return query
  select (select count(*)::integer from public.event_views v where v.event_id = p_event_id),
         (select count(*)::integer from public.event_views v
          where v.event_id = p_event_id and v.day > (now() at time zone 'Asia/Kolkata')::date - 7),
         (select count(*)::integer from public.event_views v where v.event_id = p_event_id and v.source = 'web'),
         (select count(*)::integer from public.event_views v where v.event_id = p_event_id and v.source = 'app'),
         (select count(*)::integer from public.saves s where s.event_id = p_event_id),
         (select count(*)::integer from public.bookings b join public.event_occurrences o on o.id = b.occurrence_id
          where o.event_id = p_event_id and b.status in ('confirmed', 'checked_in')),
         (select count(*)::integer from public.tickets t join public.event_occurrences o on o.id = t.occurrence_id
          where o.event_id = p_event_id and t.status <> 'void'),
         (select count(*)::integer from public.tickets t join public.event_occurrences o on o.id = t.occurrence_id
          where o.event_id = p_event_id and t.status = 'used');
end;
$$;

-- Nightly clean-up now also drops views older than 180 days.
create or replace function public.cleanup_old()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notifications n where n.created_at < now() - interval '90 days';
  delete from public.push_tokens t where t.updated_at < now() - interval '180 days';
  delete from public.event_views v where v.day < (now() at time zone 'Asia/Kolkata')::date - 180;
$$;

-- New Activity type: a City Passport badge (pushed, like the others, outside quiet hours).
create or replace function public.notification_text(
  p_type         text,
  p_data         jsonb,
  p_actor_type   public.author_type,
  p_actor_id     uuid,
  p_target_type  text,
  p_target_id    uuid
)
returns table (title text, body text, path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      title := 'You''re on ' || who || '''s team';
      body := case p_data ->> 'role'
                when 'admin' then 'You can now manage its events, refunds and money.'
                else 'You can check guests in at the door: You → Door check-in.' end;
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
$$;

create or replace function public.notification_push_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefs     jsonb;
  pref_key  text;
  ist       timestamp := now() at time zone 'Asia/Kolkata';
  ist_hour  integer := extract(hour from (now() at time zone 'Asia/Kolkata'))::integer;
begin
  if new.push_after is not null or new.push_sent_at is not null then
    return new;
  end if;
  if new.type not in ('follow', 'like', 'friend_going', 'new_event', 'reminder_day', 'reminder_soon', 'waitlist_open',
                      'booking_confirmed', 'booking_refunded', 'booking_cancelled', 'event_cancelled', 'refund_processed',
                      'moderation', 'club_team', 'badge') then
    return new;   -- anything else: Activity only
  end if;

  -- The person's own settings (ticket, money and safety messages can't be switched off).
  pref_key := case new.type
                when 'follow' then 'follows'
                when 'like' then 'likes'
                when 'friend_going' then 'friends_going'
                when 'new_event' then 'new_events'
                when 'reminder_day' then 'reminders'
                when 'reminder_soon' then 'reminders'
              end;
  if pref_key is not null then
    select pp.notification_prefs into prefs from public.profiles_private pp where pp.id = new.user_id;
    if coalesce((prefs ->> pref_key)::boolean, true) = false then
      return new;
    end if;
  end if;

  -- Limits: at most 3 "friends going" pushes a day; a club's new events reach a follower's phone at
  -- most twice a week (P10); the rest stay in Activity.
  if new.type = 'friend_going' and (
       select count(*) from public.notifications x
       where x.user_id = new.user_id and x.type = 'friend_going' and x.push_after is not null
         and x.created_at > now() - interval '24 hours') >= 3 then
    return new;
  end if;
  if new.type = 'new_event' and (
       select count(*) from public.notifications x
       where x.user_id = new.user_id and x.type = 'new_event' and x.actor_id = new.actor_id and x.push_after is not null
         and x.created_at > now() - interval '7 days') >= 2 then
    return new;
  end if;

  -- Quiet hours, 10 PM to 8 AM India time: held until 8 AM, except what can't wait.
  if (ist_hour >= 22 or ist_hour < 8) and new.type not in ('reminder_soon', 'waitlist_open', 'event_cancelled') then
    new.push_after := (date_trunc('day', ist) + case when ist_hour >= 22 then interval '1 day' else interval '0' end
                       + interval '8 hours') at time zone 'Asia/Kolkata';
  else
    new.push_after := now();
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
revoke execute on function public.award_badges(uuid) from public, anon, authenticated;
revoke execute on function public.ticket_used_badges() from public, anon, authenticated;

revoke execute on function public.featured_event_ids() from public;
revoke execute on function public.feature_event(uuid, integer, text) from public, anon;
revoke execute on function public.unfeature_event(uuid) from public, anon;
revoke execute on function public.admin_featured() from public, anon;
revoke execute on function public.update_profile(text, text, text, text, text[]) from public, anon;
revoke execute on function public.set_profile_photo(text) from public, anon;
revoke execute on function public.pending_profiles() from public, anon;
revoke execute on function public.moderate_profile(uuid, text, text) from public, anon;
revoke execute on function public.follower_list(public.follow_target, uuid, integer, integer) from public;
revoke execute on function public.following_list(uuid, integer, integer) from public;
revoke execute on function public.city_passport(text) from public;
revoke execute on function public.record_event_view(uuid, text, text) from public;
revoke execute on function public.event_stats(uuid) from public, anon;
grant execute on function public.featured_event_ids() to anon, authenticated;
grant execute on function public.feature_event(uuid, integer, text) to authenticated;
grant execute on function public.unfeature_event(uuid) to authenticated;
grant execute on function public.admin_featured() to authenticated;
grant execute on function public.update_profile(text, text, text, text, text[]) to authenticated;
grant execute on function public.set_profile_photo(text) to authenticated;
grant execute on function public.pending_profiles() to authenticated;
grant execute on function public.moderate_profile(uuid, text, text) to authenticated;
grant execute on function public.follower_list(public.follow_target, uuid, integer, integer) to anon, authenticated;
grant execute on function public.following_list(uuid, integer, integer) to anon, authenticated;
grant execute on function public.city_passport(text) to anon, authenticated;
grant execute on function public.record_event_view(uuid, text, text) to anon, authenticated;
grant execute on function public.event_stats(uuid) to authenticated;
