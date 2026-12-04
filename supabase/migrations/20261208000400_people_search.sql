-- Finding people (founder, 4 Dec 2026; P53): Explore → People searches people by name or
-- @username (never by phone number) and suggests people you may know. Logged-in people only, so
-- the whole list can't be scraped. Anyone can stay out of both with "Let people find me"
-- (profiles_private.discoverable, on by default). Blocked people never show up, either way.

alter table public.profiles_private add column discoverable boolean not null default true;

-- -----------------------------------------------------------------------------
-- Search
-- -----------------------------------------------------------------------------
create function public.search_people(p_query text, p_limit integer default 20)
returns table (user_id uuid, name text, username text, avatar_url text, area text,
               i_follow boolean, follows_me boolean, mutuals integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  q   text := lower(btrim(coalesce(p_query, '')));
  pat text;
begin
  if uid is null then
    raise exception 'Log in to find people.' using errcode = '42501';
  end if;
  q := ltrim(q, '@');
  if char_length(q) < 2 or char_length(q) > 40 then
    return;
  end if;
  -- The search text is matched as plain text: % and _ mean themselves.
  pat := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  with found as (
    select p.id, p.name, p.username, p.avatar_url, p.area
    from public.profiles p
    join public.profiles_private pp on pp.id = p.id
    where p.id <> uid
      and p.username is not null
      and pp.deleted_at is null
      and pp.discoverable
      and (p.username ilike pat || '%' or p.name ilike '%' || pat || '%')
      and not public.is_blocked_between(uid, p.id)
  )
  select f.id, coalesce(f.name, f.username), f.username, f.avatar_url, f.area,
         exists (select 1 from public.follows x where x.follower_id = uid and x.target_type = 'user' and x.target_id = f.id),
         exists (select 1 from public.follows x where x.follower_id = f.id and x.target_type = 'user' and x.target_id = uid),
         (select count(*)::integer from public.follows a
          join public.follows b on b.follower_id = a.target_id and b.target_type = 'user' and b.target_id = f.id
          where a.follower_id = uid and a.target_type = 'user')
  from found f
  order by (lower(f.username) = q) desc,
           (f.username ilike pat || '%') desc,
           (select count(*) from public.follows c where c.target_type = 'user' and c.target_id = f.id) desc,
           f.username
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- -----------------------------------------------------------------------------
-- People you may know
-- -----------------------------------------------------------------------------
-- Each suggestion says why: "Follows you", "Followed by Riya + 2", "Went to Rooftop Indie Night",
-- "Also into music". People you already follow aren't suggested.
create function public.suggested_people(p_limit integer default 20)
returns table (user_id uuid, name text, username text, avatar_url text, area text, follows_me boolean, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  me  public.profiles;
begin
  if uid is null then
    raise exception 'Log in to find people.' using errcode = '42501';
  end if;
  select * into me from public.profiles where id = uid;
  return query
  with mine_follow as (
    select x.target_id as id from public.follows x where x.follower_id = uid and x.target_type = 'user'
  ),
  candidates as (
    -- 1. People who follow you, but you don't follow back
    select x.follower_id as id, 100 as score, 1 as prio, 'Follows you'::text as why
    from public.follows x
    where x.target_type = 'user' and x.target_id = uid
    union all
    -- 2. Friends of friends: followed by people you follow
    select b.target_id, 10 * count(*)::integer, 2,
           'Followed by ' || split_part(min(coalesce(fp.name, fp.username)), ' ', 1)
             || case when count(*) > 1 then ' + ' || (count(*) - 1)::text else '' end
    from mine_follow a
    join public.follows b on b.follower_id = a.id and b.target_type = 'user'
    join public.profiles fp on fp.id = a.id
    group by b.target_id
    union all
    -- 3. Going to the same public events (only people who share that they're going)
    select other.user_id, 20, 3, 'Went to ' || min(e.title)
    from public.bookings mine
    join public.event_occurrences o on o.id = mine.occurrence_id
    join public.events e on e.id = o.event_id and e.visibility = 'public'
    join public.bookings other on other.occurrence_id = mine.occurrence_id and other.user_id <> uid
                              and other.status in ('confirmed', 'checked_in')
    join public.profiles_private opp on opp.id = other.user_id and opp.share_going
    where mine.user_id = uid and mine.status in ('confirmed', 'checked_in')
    group by other.user_id
    union all
    -- 4. The same interests, in your area
    select p.id, 3 * cardinality(array(select unnest(p.interests) intersect select unnest(me.interests))), 4,
           'Also into ' || (select i from unnest(p.interests) i where i = any(me.interests) limit 1)
    from public.profiles p
    where me.area is not null and p.area = me.area and p.interests && me.interests
  ),
  scored as (
    select c.id, sum(c.score)::integer as score,
           (array_agg(c.why order by c.prio))[1] as why
    from candidates c
    group by c.id
  )
  select p.id, coalesce(p.name, p.username), p.username, p.avatar_url, p.area,
         exists (select 1 from public.follows x where x.follower_id = p.id and x.target_type = 'user' and x.target_id = uid),
         s.why
  from scored s
  join public.profiles p on p.id = s.id
  join public.profiles_private pp on pp.id = p.id
  where p.id <> uid
    and p.username is not null
    and pp.deleted_at is null
    and pp.discoverable
    and not exists (select 1 from mine_follow f where f.id = p.id)
    and not public.is_blocked_between(uid, p.id)
  order by s.score desc, p.username
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- -----------------------------------------------------------------------------
-- "Let people find me" joins the privacy settings
-- -----------------------------------------------------------------------------
drop function public.my_notification_settings();
create function public.my_notification_settings()
returns table (prefs jsonb, share_going boolean, discoverable boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.notification_prefs, pp.share_going, pp.discoverable from public.profiles_private pp where pp.id = auth.uid();
$$;

drop function public.set_notification_settings(jsonb, boolean);
create function public.set_notification_settings(p_prefs jsonb, p_share_going boolean default null, p_discoverable boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v jsonb;
begin
  if auth.uid() is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if p_prefs is not null then
    if jsonb_typeof(p_prefs) <> 'object' then
      raise exception 'Settings must be a list of switches.' using errcode = '22023';
    end if;
    for k, v in select * from jsonb_each(p_prefs) loop
      if k not in ('reminders', 'friends_going', 'new_events', 'follows', 'likes') or jsonb_typeof(v) <> 'boolean' then
        raise exception 'Unknown setting %.', k using errcode = '22023';
      end if;
    end loop;
  end if;
  update public.profiles_private pp
  set notification_prefs = case when p_prefs is null then pp.notification_prefs else pp.notification_prefs || p_prefs end,
      share_going = coalesce(p_share_going, pp.share_going),
      discoverable = coalesce(p_discoverable, pp.discoverable)
  where pp.id = auth.uid();
end;
$$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
revoke execute on function public.search_people(text, integer) from public, anon;
revoke execute on function public.suggested_people(integer) from public, anon;
revoke execute on function public.my_notification_settings() from public, anon;
revoke execute on function public.set_notification_settings(jsonb, boolean, boolean) from public, anon;
grant execute on function public.search_people(text, integer) to authenticated;
grant execute on function public.suggested_people(integer) to authenticated;
grant execute on function public.my_notification_settings() to authenticated;
grant execute on function public.set_notification_settings(jsonb, boolean, boolean) to authenticated;
