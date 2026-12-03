-- Week 10: your data and your account (DPDP Act basics, DEV_PLAN §8; Google Play's account deletion
-- rule) and limits against spam (DECISIONS.md P41–P42, T38).
--
--   * delete_my_account(): removes what a person shared (posts, stories, likes, follows, saves, badges,
--     notifications, push tokens, blocks, club roles) and blanks their profile. Bookings, tickets and
--     payments stay (money records the law asks us to keep), shown as "Deleted account". The
--     `account` Edge Function calls it, deletes the photo files it returns, then removes the login.
--   * my_data(): everything Nikl keeps about you, as one JSON document ("Download my data").
--   * Rate limits: friendly "slow down" errors when someone posts, follows, likes, reports or books
--     far more than a person would.

alter table public.profiles_private
  add column deleted_at timestamptz;

-- -----------------------------------------------------------------------------
-- Delete my account
-- -----------------------------------------------------------------------------

-- Returns the post-media paths (personal posts, stories, profile photos) for the caller to delete.
-- Refuses while something needs the person: an upcoming paid ticket, a booking being paid for, or a
-- club they're the only owner of. Upcoming free RSVPs are cancelled (their spots go to the waitlist).
-- Safe to run again (an earlier run that couldn't remove the login finishes the job).
create function public.delete_my_account()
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

  -- Clubs only this person owns. One that was never approved (so never sold a ticket) goes with the
  -- account; a live club needs a new owner first.
  create temp table if not exists _sole_clubs (id uuid, name text, live boolean) on commit drop;
  delete from _sole_clubs;
  insert into _sole_clubs
  select c.id, c.name,
         c.review_status not in ('pending', 'rejected')
         or exists (select 1 from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
                    join public.events e on e.id = o.event_id where e.club_id = c.id)
  from public.club_members m join public.clubs c on c.id = m.club_id
  where m.user_id = uid and m.role = 'owner' and m.status = 'active'
    and not exists (select 1 from public.club_members o
                    where o.club_id = m.club_id and o.user_id <> uid and o.role = 'owner' and o.status = 'active');
  select sc.name into club from _sole_clubs sc where sc.live limit 1;
  if club is not null then
    raise exception 'You''re the only owner of %. Make someone else an owner first, or write to Nikl to close the club.', club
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

-- Tokens issued before the deletion stay valid until they expire (up to an hour). A deleted profile
-- can't be given a username again, so it can't come back through profile set-up on another device.
create function public.profiles_stay_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.username is not null
     and exists (select 1 from public.profiles_private pp where pp.id = new.id and pp.deleted_at is not null) then
    raise exception 'This account was deleted.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_stay_deleted before update of username on public.profiles
  for each row execute function public.profiles_stay_deleted();

-- -----------------------------------------------------------------------------
-- Download my data
-- -----------------------------------------------------------------------------

create function public.my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'about', 'Everything Nikl keeps about you, made on ' || to_char(now() at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI') || ' IST.',
    'profile', (select to_jsonb(x) from (
        select p.name, p.username, p.avatar_url, p.bio, p.area, p.interests, p.is_private, p.created_at
        from public.profiles p where p.id = uid) x),
    'private', (select to_jsonb(x) from (
        select pp.phone, pp.dob_year, pp.notification_prefs, pp.share_going, pp.profile_pending
        from public.profiles_private pp where pp.id = uid) x),
    'following', coalesce((select jsonb_agg(jsonb_build_object(
        'type', f.target_type,
        'who', case when f.target_type = 'user' then (select p.username from public.profiles p where p.id = f.target_id)
                    else (select c.handle from public.clubs c where c.id = f.target_id) end,
        'since', f.created_at) order by f.created_at)
      from public.follows f where f.follower_id = uid), '[]'),
    'followers', (select count(*) from public.follows f where f.target_type = 'user' and f.target_id = uid),
    'saved_events', coalesce((select jsonb_agg(jsonb_build_object('event', e.title, 'slug', e.slug, 'saved_at', s.created_at) order by s.created_at)
      from public.saves s join public.events e on e.id = s.event_id where s.user_id = uid), '[]'),
    'likes', coalesce((select jsonb_agg(jsonb_build_object('post', l.post_id, 'at', l.created_at) order by l.created_at)
      from public.likes l where l.user_id = uid), '[]'),
    'posts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'caption', p.caption, 'status', p.moderation_status, 'created_at', p.created_at,
        'photos', (select coalesce(jsonb_agg(pm.url order by pm.position), '[]') from public.post_media pm where pm.post_id = p.id))
        order by p.created_at)
      from public.posts p where p.author_type = 'user' and p.author_id = uid), '[]'),
    'stories', coalesce((select jsonb_agg(jsonb_build_object('kind', s.kind, 'photo', s.media_url, 'status', s.moderation_status,
        'created_at', s.created_at, 'expires_at', s.expires_at) order by s.created_at)
      from public.stories s where s.author_type = 'user' and s.author_id = uid), '[]'),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'event', e.title, 'starts_at', o.starts_at, 'status', bk.status, 'total_paise', bk.total_paise,
        'booked_at', bk.created_at, 'women_only_declared', bk.women_only_declared,
        'tickets', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'status', t.status, 'checked_in_at', t.checked_in_at)), '[]')
                    from public.tickets t where t.booking_id = bk.id),
        'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount_paise', pay.amount_paise, 'status', pay.status,
                        'method', pay.method, 'at', pay.created_at)), '[]')
                     from public.payments pay where pay.booking_id = bk.id))
        order by bk.created_at)
      from public.bookings bk
      join public.event_occurrences o on o.id = bk.occurrence_id
      join public.events e on e.id = o.event_id
      where bk.user_id = uid), '[]'),
    'waitlists', coalesce((select jsonb_agg(jsonb_build_object('event', e.title, 'starts_at', o.starts_at, 'joined_at', w.created_at))
      from public.waitlist w join public.event_occurrences o on o.id = w.occurrence_id join public.events e on e.id = o.event_id
      where w.user_id = uid), '[]'),
    'badges', coalesce((select jsonb_agg(jsonb_build_object('badge', bd.name, 'earned_at', ub.earned_at) order by ub.earned_at)
      from public.user_badges ub join public.badges bd on bd.id = ub.badge_id where ub.user_id = uid), '[]'),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('club', c.name, 'role', m.role, 'since', m.created_at))
      from public.club_members m join public.clubs c on c.id = m.club_id where m.user_id = uid), '[]'),
    'blocked', coalesce((select jsonb_agg((select p.username from public.profiles p where p.id = bl.blocked_user_id))
      from public.blocks bl where bl.user_id = uid), '[]'),
    'reports_made', coalesce((select jsonb_agg(jsonb_build_object('about', r.target_type, 'reason', r.reason, 'details', r.details,
        'status', r.status, 'at', r.created_at) order by r.created_at)
      from public.reports r where r.reporter_id = uid), '[]'),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('type', nt.type, 'at', nt.created_at, 'read_at', nt.read_at) order by nt.created_at desc)
      from (select * from public.notifications n2 where n2.user_id = uid order by n2.created_at desc limit 500) nt), '[]'),
    'phones_with_push', (select count(*) from public.push_tokens t where t.user_id = uid)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Rate limits (T38): generous for people, tight enough to stop scripts and spam.
-- Counted from the rows themselves; only actions by a signed-in person count (timers don't).
-- -----------------------------------------------------------------------------

create index if not exists posts_created_by_idx on public.posts (created_by, created_at desc);
create index if not exists stories_created_by_idx on public.stories (created_by, created_at desc);
create index if not exists follows_follower_time_idx on public.follows (follower_id, created_at desc);
create index if not exists likes_user_time_idx on public.likes (user_id, created_at desc);
create index if not exists saves_user_time_idx on public.saves (user_id, created_at desc);
create index if not exists reports_reporter_time_idx on public.reports (reporter_id, created_at desc);
create index if not exists bookings_user_time_idx on public.bookings (user_id, created_at desc);
create index if not exists waitlist_user_time_idx on public.waitlist (user_id, created_at desc);

-- The limits, in one place: (what, how many, per how long).
create function public.rate_limit(p_kind text)
returns table (max_count integer, per interval)
language sql
immutable
set search_path = ''
as $$
  select v.n, v.t from (values
    ('post',     30,  interval '1 day'),
    ('story',    40,  interval '1 day'),
    ('follow',   200, interval '1 hour'),
    ('like',     600, interval '1 hour'),
    ('save',     300, interval '1 hour'),
    ('report',   20,  interval '1 day'),
    ('booking',  30,  interval '1 hour'),
    ('waitlist', 30,  interval '1 day')
  ) v(kind, n, t)
  where v.kind = p_kind;
$$;

create function public.enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  kind  text := tg_argv[0];
  lim   record;
  used  bigint;
begin
  if uid is null then
    return new;  -- timers, service tasks and the database itself
  end if;
  select * into lim from public.rate_limit(kind);
  case kind
    when 'post' then
      select count(*) into used from public.posts p where p.created_by = uid and p.created_at > now() - lim.per;
    when 'story' then
      if new.kind = 'event_auto' then return new; end if;
      select count(*) into used from public.stories s where s.created_by = uid and s.kind <> 'event_auto' and s.created_at > now() - lim.per;
    when 'follow' then
      if new.follower_id <> uid then return new; end if;
      select count(*) into used from public.follows f where f.follower_id = uid and f.created_at > now() - lim.per;
    when 'like' then
      select count(*) into used from public.likes l where l.user_id = uid and l.created_at > now() - lim.per;
    when 'save' then
      select count(*) into used from public.saves s where s.user_id = uid and s.created_at > now() - lim.per;
    when 'report' then
      select count(*) into used from public.reports r where r.reporter_id = uid and r.created_at > now() - lim.per;
    when 'booking' then
      if new.user_id <> uid then return new; end if;
      select count(*) into used from public.bookings bk where bk.user_id = uid and bk.created_at > now() - lim.per;
    when 'waitlist' then
      if new.user_id <> uid then return new; end if;
      select count(*) into used from public.waitlist w where w.user_id = uid and w.created_at > now() - lim.per;
    else
      return new;
  end case;
  if used >= lim.max_count then
    raise exception 'You''re doing that a lot. Take a break and try again a bit later.' using errcode = 'P0001',
      hint = 'rate_limited';
  end if;
  return new;
end;
$$;

create trigger posts_rate_limit before insert on public.posts
  for each row execute function public.enforce_rate_limit('post');
create trigger stories_rate_limit before insert on public.stories
  for each row execute function public.enforce_rate_limit('story');
create trigger follows_rate_limit before insert on public.follows
  for each row execute function public.enforce_rate_limit('follow');
create trigger likes_rate_limit before insert on public.likes
  for each row execute function public.enforce_rate_limit('like');
create trigger saves_rate_limit before insert on public.saves
  for each row execute function public.enforce_rate_limit('save');
create trigger reports_rate_limit before insert on public.reports
  for each row execute function public.enforce_rate_limit('report');
create trigger bookings_rate_limit before insert on public.bookings
  for each row execute function public.enforce_rate_limit('booking');
create trigger waitlist_rate_limit before insert on public.waitlist
  for each row execute function public.enforce_rate_limit('waitlist');

-- -----------------------------------------------------------------------------
-- A full event says "Sold out" instead of "Only 0 spots left" (found by the overselling test).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.price_selection(p_occurrence_id uuid, p_items jsonb, p_promo_code text, p_user_id uuid)
 RETURNS TABLE(subtotal_paise integer, discount_paise integer, fee_paise integer, total_paise integer, seats integer, tickets integer, promo_code_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  occ        record;
  item       jsonb;
  tier       record;
  qty        integer;
  sub        integer := 0;
  seat_count integer := 0;
  ticket_count integer := 0;
  promo      record;
  promo_id   uuid;
  discount   integer := 0;
  wanted     text := upper(nullif(trim(p_promo_code), ''));
  seen_tiers uuid[] := '{}';
begin
  select o.id, o.event_id, o.starts_at, o.ends_at, o.status, o.capacity, o.seats_taken,
         e.status as event_status, e.visibility, e.club_id, e.age_limit
    into occ
  from public.event_occurrences o join public.events e on e.id = o.event_id
  where o.id = p_occurrence_id;
  if not found or occ.event_status <> 'published' or occ.visibility not in ('public', 'unlisted')
     or not public.club_is_live(occ.club_id) then
    raise exception 'This event isn''t open for booking.' using errcode = '22023';
  end if;
  if occ.status <> 'scheduled' then
    raise exception 'This date was cancelled.' using errcode = '22023';
  end if;
  if coalesce(occ.ends_at, occ.starts_at + interval '2 hours') <= now() then
    raise exception 'This date is over.' using errcode = '22023';
  end if;
  if occ.age_limit is not null and p_user_id is not null and exists (
    select 1 from public.profiles_private pp
    where pp.id = p_user_id and pp.dob_year is not null
      and extract(year from now())::integer - pp.dob_year < occ.age_limit
  ) then
    raise exception 'This event is %+ only.', occ.age_limit using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Pick at least one ticket.' using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(p_items) loop
    qty := nullif(item ->> 'qty', '')::integer;
    if qty is null or qty < 1 or qty > 10 then
      raise exception 'Pick 1 to 10 of each ticket.' using errcode = '22023';
    end if;
    select t.id, t.name, t.price_paise, t.quantity, t.sold, t.seats_per_ticket, t.sale_starts_at, t.sale_ends_at
      into tier
    from public.ticket_tiers t
    where t.id = (item ->> 'tier_id')::uuid and t.occurrence_id = p_occurrence_id;
    if not found then
      raise exception 'That ticket type isn''t available any more.' using errcode = '22023';
    end if;
    if tier.id = any (seen_tiers) then
      raise exception 'Each ticket type can only be listed once.' using errcode = '22023';
    end if;
    seen_tiers := seen_tiers || tier.id;
    if (tier.sale_starts_at is not null and tier.sale_starts_at > now())
       or (tier.sale_ends_at is not null and tier.sale_ends_at <= now()) then
      raise exception '% isn''t on sale right now.', tier.name using errcode = '22023';
    end if;
    if tier.quantity is not null and tier.sold + qty > tier.quantity then
      if tier.quantity - tier.sold <= 0 then
        raise exception '% is sold out.', tier.name using errcode = '22023';
      end if;
      raise exception 'Only % % left.', tier.quantity - tier.sold, tier.name using errcode = '22023';
    end if;
    sub := sub + tier.price_paise * qty;
    seat_count := seat_count + tier.seats_per_ticket * qty;
    ticket_count := ticket_count + qty;
  end loop;

  if ticket_count > 10 then
    raise exception 'Up to 10 tickets per booking.' using errcode = '22023';
  end if;
  if occ.capacity is not null and occ.seats_taken + seat_count > occ.capacity then
    if occ.capacity - occ.seats_taken <= 0 then
      raise exception 'Sold out. Join the waitlist to hear if a spot opens.' using errcode = '22023';
    end if;
    raise exception 'Only % % left.', occ.capacity - occ.seats_taken,
      case when occ.capacity - occ.seats_taken = 1 then 'spot' else 'spots' end using errcode = '22023';
  end if;

  if wanted is not null then
    select pc.* into promo
    from public.promo_codes pc
    where pc.club_id = occ.club_id and pc.code = wanted and pc.active
      and (pc.event_id is null or pc.event_id = occ.event_id)
      and (pc.valid_from is null or pc.valid_from <= now())
      and (pc.valid_until is null or pc.valid_until > now());
    if not found then
      raise exception 'That code doesn''t work for this event.' using errcode = '22023';
    end if;
    if promo.max_uses is not null and promo.used + (
         select count(*) from public.bookings b
         where b.promo_code_id = promo.id and b.status in ('held', 'payment_pending', 'failed')
           and b.hold_expires_at > now() and b.user_id is distinct from p_user_id
       ) >= promo.max_uses then
      raise exception 'That code has been used up.' using errcode = '22023';
    end if;
    if p_user_id is not null and exists (
      select 1 from public.bookings b
      where b.user_id = p_user_id and b.promo_code_id = promo.id
        and b.status in ('paid', 'confirmed', 'checked_in', 'late_paid')
    ) then
      raise exception 'You''ve already used that code.' using errcode = '22023';
    end if;
    promo_id := promo.id;
    discount := case when promo.percent_off is not null then (sub * promo.percent_off / 100)
                     else least(promo.amount_off_paise, sub) end;
  end if;

  return query select sub, discount, public.booking_fee_paise(sub - discount),
                      sub - discount + public.booking_fee_paise(sub - discount),
                      seat_count, ticket_count, promo_id;
end;
$function$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------

revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.my_data() from public, anon;
revoke execute on function public.rate_limit(text) from public, anon, authenticated;
revoke execute on function public.enforce_rate_limit() from public, anon, authenticated;
revoke execute on function public.profiles_stay_deleted() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.my_data() to authenticated;
