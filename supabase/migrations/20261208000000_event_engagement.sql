-- Events are posts too (founder, 4 Dec 2026; DECISIONS.md P51): people can like an event and
-- comment on it, like they do with posts and Moments. Comments on an event belong to its club
-- (its organizers can delete them); they go live straight away and three reports hide one (P48).

-- -----------------------------------------------------------------------------
-- Likes and comments on events
-- -----------------------------------------------------------------------------

create table public.event_likes (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  event_id   uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create index event_likes_event_idx on public.event_likes (event_id);
alter table public.event_likes enable row level security;
revoke all on public.event_likes from anon, authenticated;

alter table public.comments add column event_id uuid references public.events (id) on delete cascade;
alter table public.comments drop constraint comments_check;
alter table public.comments add constraint comments_one_target check (num_nonnulls(post_id, moment_id, event_id) = 1);
create index comments_event_idx on public.comments (event_id, created_at) where event_id is not null;

create trigger event_likes_rate_limit before insert on public.event_likes
  for each row execute function public.enforce_rate_limit('event_like');

-- Can the signed-in person like or comment on this event? It's published and they can see it.
create function public.event_open_for_comments(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.event_visible(p_event_id)
     and exists (select 1 from public.events e where e.id = p_event_id and e.status = 'published');
$$;

create function public.set_event_like(p_event_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in to like events.' using errcode = '42501';
  end if;
  if not public.event_open_for_comments(p_event_id) then
    raise exception 'That event isn''t available.' using errcode = '22023';
  end if;
  if p_on then
    insert into public.event_likes (user_id, event_id) values (auth.uid(), p_event_id) on conflict do nothing;
  else
    delete from public.event_likes where user_id = auth.uid() and event_id = p_event_id;
  end if;
end;
$$;

-- Likes and comments for a page of events (Home and the event screen ask once for all of them).
-- Events you can't see are left out; at most 300 at a time.
create function public.event_engagement(p_event_ids uuid[])
returns table (event_id uuid, likes integer, liked boolean, comments integer)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id,
         (select count(*)::integer from public.event_likes el where el.event_id = e.id),
         coalesce(exists (select 1 from public.event_likes el where el.event_id = e.id and el.user_id = auth.uid()), false),
         (select count(*)::integer from public.comments cm join public.profiles cu on cu.id = cm.user_id and cu.username is not null
          where cm.event_id = e.id and cm.moderation_status = 'approved'
            and (auth.uid() is null or not public.blocked_with_me(cm.user_id)))
  from public.events e
  where e.id = any(p_event_ids[1:300]) and public.event_visible(e.id);
$$;

-- add_comment, delete_comment and comments_for learn events (p_event_id, last so older calls work).
drop function public.add_comment(uuid, uuid, text);
create function public.add_comment(p_post_id uuid, p_moment_id uuid, p_body text, p_event_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  body    text := btrim(coalesce(p_body, ''));
  owner_t public.author_type;
  owner   uuid;
  m       public.moments;
  new_id  uuid;
begin
  if uid is null then
    raise exception 'Log in to comment.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid and p.username is not null) then
    raise exception 'Finish setting up your profile first.' using errcode = '22023';
  end if;
  if char_length(body) = 0 then
    raise exception 'Write something first.' using errcode = '22023';
  end if;
  if char_length(body) > 1000 then
    raise exception 'Keep comments under 1,000 characters.' using errcode = '22023';
  end if;
  if num_nonnulls(p_post_id, p_moment_id, p_event_id) <> 1 then
    raise exception 'Comment on one post, Moment or event.' using errcode = '22023';
  end if;
  if p_post_id is not null then
    if not public.can_see_post(p_post_id) then
      raise exception 'That post isn''t available.' using errcode = '22023';
    end if;
    select p.author_type, p.author_id into owner_t, owner from public.posts p where p.id = p_post_id;
  elsif p_moment_id is not null then
    select * into m from public.moments where id = p_moment_id;
    if not found or not public.moment_visible(m) then
      raise exception 'That Moment isn''t available.' using errcode = '22023';
    end if;
    owner_t := m.author_type;
    owner := m.author_id;
  else
    if not public.event_open_for_comments(p_event_id) then
      raise exception 'That event isn''t available.' using errcode = '22023';
    end if;
    owner_t := 'club';
    select e.club_id into owner from public.events e where e.id = p_event_id;
  end if;
  insert into public.comments (post_id, moment_id, event_id, user_id, body, moderation_status)
  values (p_post_id, p_moment_id, p_event_id, uid, body, public.moderation_default())
  returning id into new_id;
  -- Tell the person whose post or Moment it is (clubs see comments on their posts and events in the app).
  if owner_t = 'user' and owner <> uid then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    values (owner, 'comment', 'user', uid, case when p_post_id is not null then 'post' else 'moment' end,
            coalesce(p_post_id, p_moment_id), jsonb_build_object('text', left(body, 120)));
  end if;
  return new_id;
end;
$$;

-- Delete a comment: your own, any on your post or Moment, any on your club's posts, Moments and
-- events, or as a Nikl admin.
create or replace function public.delete_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cm public.comments;
  owner_t public.author_type;
  owner uuid;
begin
  select * into cm from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if cm.post_id is not null then
    select p.author_type, p.author_id into owner_t, owner from public.posts p where p.id = cm.post_id;
  elsif cm.moment_id is not null then
    select mo.author_type, mo.author_id into owner_t, owner from public.moments mo where mo.id = cm.moment_id;
  else
    owner_t := 'club';
    select e.club_id into owner from public.events e where e.id = cm.event_id;
  end if;
  if not (cm.user_id = auth.uid() or public.is_platform_admin()
          or (owner_t = 'user' and owner = auth.uid())
          or (owner_t = 'club' and public.is_club_admin(owner))) then
    raise exception 'You can''t delete this comment.' using errcode = '42501';
  end if;
  delete from public.comments where id = p_comment_id;
end;
$$;

-- The comments on one post, Moment or event, oldest first (up to 200), leaving out people who
-- blocked each other with you and hidden comments (except your own).
drop function public.comments_for(uuid, uuid);
create function public.comments_for(p_post_id uuid, p_moment_id uuid, p_event_id uuid default null)
returns table (comment_id uuid, body text, created_at timestamptz, user_id uuid, name text, username text,
               avatar_url text, mine boolean, can_delete boolean, hidden boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_t public.author_type;
  owner uuid;
  m public.moments;
begin
  if num_nonnulls(p_post_id, p_moment_id, p_event_id) <> 1 then
    return;
  end if;
  if p_post_id is not null then
    if not public.can_see_post(p_post_id) then
      return;
    end if;
    select p.author_type, p.author_id into owner_t, owner from public.posts p where p.id = p_post_id;
  elsif p_moment_id is not null then
    select * into m from public.moments where id = p_moment_id;
    if not found or not public.moment_visible(m) then
      return;
    end if;
    owner_t := m.author_type;
    owner := m.author_id;
  else
    if not public.event_visible(p_event_id) then
      return;
    end if;
    owner_t := 'club';
    select e.club_id into owner from public.events e where e.id = p_event_id;
  end if;
  return query
  select cm.id, cm.body, cm.created_at, cm.user_id, coalesce(u.name, u.username), u.username, u.avatar_url,
         coalesce(cm.user_id = auth.uid(), false),
         coalesce(cm.user_id = auth.uid() or public.is_platform_admin()
                  or (owner_t = 'user' and owner = auth.uid())
                  or (owner_t = 'club' and public.is_club_admin(owner)), false),
         cm.moderation_status <> 'approved'
  from public.comments cm
  join public.profiles u on u.id = cm.user_id
  where (cm.post_id = p_post_id or cm.moment_id = p_moment_id or cm.event_id = p_event_id)
    and u.username is not null
    and (cm.moderation_status = 'approved' or cm.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_with_me(cm.user_id))
  order by cm.created_at
  limit 200;
end;
$$;

-- -----------------------------------------------------------------------------
-- Rate limits, the admin queue, deleting an account and your data know event likes and comments
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.rate_limit(p_kind text)
 RETURNS TABLE(max_count integer, per interval)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select v.n, v.t from (values
    ('post',        30,  interval '1 day'),
    ('story',       40,  interval '1 day'),
    ('follow',      200, interval '1 hour'),
    ('like',        600, interval '1 hour'),
    ('save',        300, interval '1 hour'),
    ('report',      20,  interval '1 day'),
    ('booking',     30,  interval '1 hour'),
    ('waitlist',    30,  interval '1 day'),
    ('comment',     60,  interval '1 hour'),
    ('moment',      10,  interval '1 day'),
    ('moment_like', 600, interval '1 hour'),
    ('event_like',  600, interval '1 hour')
  ) v(kind, n, t)
  where v.kind = p_kind;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_rate_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    when 'comment' then
      select count(*) into used from public.comments cm where cm.user_id = uid and cm.created_at > now() - lim.per;
    when 'moment' then
      select count(*) into used from public.moments mo where mo.created_by = uid and mo.created_at > now() - lim.per;
    when 'moment_like' then
      select count(*) into used from public.moment_likes ml where ml.user_id = uid and ml.created_at > now() - lim.per;
    when 'event_like' then
      select count(*) into used from public.event_likes el where el.user_id = uid and el.created_at > now() - lim.per;
    else
      return new;
  end case;
  if used >= lim.max_count then
    raise exception 'You''re doing that a lot. Take a break and try again a bit later.' using errcode = 'P0001',
      hint = 'rate_limited';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.moderation_queue()
 RETURNS TABLE(target_type text, target_id uuid, status text, author_type text, author_id uuid, author_name text, author_handle text, caption text, media_paths text[], event_title text, created_at timestamp with time zone, report_count integer, reasons text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can review content.' using errcode = '42501';
  end if;
  return query
  select 'post'::text, p.id, p.moderation_status::text, p.author_type::text, p.author_id,
         coalesce(c.name, u.name, u.username), coalesce(c.handle, u.username),
         p.caption,
         array(select m.url from public.post_media m where m.post_id = p.id order by m.position),
         e.title, p.created_at,
         (select count(*)::integer from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open'),
         array(select distinct r.reason from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open')
  from public.posts p
  left join public.clubs c on p.author_type = 'club' and c.id = p.author_id
  left join public.profiles u on p.author_type = 'user' and u.id = p.author_id
  left join public.events e on e.id = p.event_id
  where p.moderation_status in ('pending', 'flagged')
     or exists (select 1 from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open')
  union all
  select 'story'::text, s.id, s.moderation_status::text, s.author_type::text, s.author_id,
         coalesce(c.name, u.name, u.username), coalesce(c.handle, u.username),
         s.template ->> 'note',
         case when s.media_url is null then '{}'::text[] else array[s.media_url] end,
         e.title, s.created_at,
         (select count(*)::integer from public.reports r where r.target_type = 'story' and r.target_id = s.id and r.status = 'open'),
         array(select distinct r.reason from public.reports r where r.target_type = 'story' and r.target_id = s.id and r.status = 'open')
  from public.stories s
  left join public.clubs c on s.author_type = 'club' and c.id = s.author_id
  left join public.profiles u on s.author_type = 'user' and u.id = s.author_id
  left join public.events e on e.id = s.event_id
  where s.expires_at > now()
    and (s.moderation_status in ('pending', 'flagged')
         or exists (select 1 from public.reports r where r.target_type = 'story' and r.target_id = s.id and r.status = 'open'))
  union all
  select 'comment'::text, cm.id, cm.moderation_status::text, 'user'::text, cm.user_id,
         coalesce(u.name, u.username), u.username, cm.body, '{}'::text[], (select ev.title from public.events ev where ev.id = cm.event_id), cm.created_at,
         (select count(*)::integer from public.reports r where r.target_type = 'comment' and r.target_id = cm.id and r.status = 'open'),
         array(select distinct r.reason from public.reports r where r.target_type = 'comment' and r.target_id = cm.id and r.status = 'open')
  from public.comments cm
  left join public.profiles u on u.id = cm.user_id
  where cm.moderation_status in ('pending', 'flagged')
     or exists (select 1 from public.reports r where r.target_type = 'comment' and r.target_id = cm.id and r.status = 'open')
  union all
  select 'moment'::text, mo.id, mo.moderation_status::text, mo.author_type::text, mo.author_id,
         coalesce(c.name, u.name, u.username), coalesce(c.handle, u.username), mo.caption,
         case when mo.thumbnail_url is null then '{}'::text[] else array[mo.thumbnail_url] end,
         e.title, mo.created_at,
         (select count(*)::integer from public.reports r where r.target_type = 'moment' and r.target_id = mo.id and r.status = 'open'),
         array(select distinct r.reason from public.reports r where r.target_type = 'moment' and r.target_id = mo.id and r.status = 'open')
  from public.moments mo
  left join public.clubs c on mo.author_type = 'club' and c.id = mo.author_id
  left join public.profiles u on mo.author_type = 'user' and u.id = mo.author_id
  left join public.events e on e.id = mo.event_id
  where mo.moderation_status in ('pending', 'flagged')
     or exists (select 1 from public.reports r where r.target_type = 'moment' and r.target_id = mo.id and r.status = 'open')
  order by 11;
end;
$function$;

CREATE OR REPLACE FUNCTION public.my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'event_likes', coalesce((select jsonb_agg(jsonb_build_object('event', e.title, 'at', el.created_at) order by el.created_at)
      from public.event_likes el join public.events e on e.id = el.event_id where el.user_id = uid), '[]'),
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
    'comments', coalesce((select jsonb_agg(jsonb_build_object('on', case when cm.post_id is not null then 'post' when cm.event_id is not null then 'event' else 'moment' end,
        'text', cm.body, 'at', cm.created_at) order by cm.created_at)
      from public.comments cm where cm.user_id = uid), '[]'),
    'moments', coalesce((select jsonb_agg(jsonb_build_object('caption', mo.caption, 'status', mo.status, 'video', mo.playback_url,
        'at', mo.created_at) order by mo.created_at)
      from public.moments mo where mo.author_type = 'user' and mo.author_id = uid), '[]'),
    'reports_made', coalesce((select jsonb_agg(jsonb_build_object('about', r.target_type, 'reason', r.reason, 'details', r.details,
        'status', r.status, 'at', r.created_at) order by r.created_at)
      from public.reports r where r.reporter_id = uid), '[]'),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('type', nt.type, 'at', nt.created_at, 'read_at', nt.read_at) order by nt.created_at desc)
      from (select * from public.notifications n2 where n2.user_id = uid order by n2.created_at desc limit 500) nt), '[]'),
    'phones_with_push', (select count(*) from public.push_tokens t where t.user_id = uid)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Personal Moments' videos are removed from the video service by the account function.
  paths := paths || array(select 'cloudflare:' || mo.video_id from public.moments mo
                          where mo.author_type = 'user' and mo.author_id = uid and mo.video_id is not null and mo.provider = 'cloudflare');
  delete from public.moments mo where mo.author_type = 'user' and mo.author_id = uid;
  delete from public.comments cm where cm.user_id = uid;
  delete from public.moment_likes ml where ml.user_id = uid;
  delete from public.event_likes el where el.user_id = uid;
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
$function$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------

revoke execute on function public.event_open_for_comments(uuid) from public, anon, authenticated;
revoke execute on function public.set_event_like(uuid, boolean) from public, anon;
revoke execute on function public.event_engagement(uuid[]) from public;
revoke execute on function public.add_comment(uuid, uuid, text, uuid) from public, anon;
revoke execute on function public.comments_for(uuid, uuid, uuid) from public;
grant execute on function public.set_event_like(uuid, boolean) to authenticated;
grant execute on function public.event_engagement(uuid[]) to anon, authenticated;
grant execute on function public.add_comment(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.comments_for(uuid, uuid, uuid) to anon, authenticated;
