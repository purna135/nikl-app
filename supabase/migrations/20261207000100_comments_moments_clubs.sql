-- Week 10, founder's feedback (4 Dec 2026):
--
--   * P20 replaced by P48: people's posts, stories, profile photos and bios go live straight away.
--     Only new clubs are reviewed (P15). Reports still work: 3 people reporting a post, story,
--     comment or Moment hides it until a Nikl admin looks; reports about people, clubs and events
--     go to the admin's list. The admin "review switch" stays as an emergency lever.
--   * Comments on posts and Moments (P48).
--   * Moments: short vertical videos by clubs and people, hosted by a video service (Cloudflare
--     Stream; the `moments` Edge Function), with likes, comments and a Book button (P49).
--   * A directory of all clubs to explore and follow (P50).

-- -----------------------------------------------------------------------------
-- Moderation: publish straight away
-- -----------------------------------------------------------------------------

update public.app_settings set value = '"publish"' where key = 'moderation_mode';
update public.posts set moderation_status = 'approved' where moderation_status = 'pending';
update public.stories set moderation_status = 'approved' where moderation_status = 'pending' and expires_at > now();
update public.profiles p
set avatar_url = case when pp.profile_pending ? 'avatar' then pp.profile_pending ->> 'avatar' else p.avatar_url end,
    bio = case when pp.profile_pending ? 'bio' then pp.profile_pending ->> 'bio' else p.bio end
from public.profiles_private pp
where pp.id = p.id and pp.profile_pending is not null;
update public.profiles_private set profile_pending = null, profile_pending_at = null where profile_pending is not null;

-- -----------------------------------------------------------------------------
-- Moments
-- -----------------------------------------------------------------------------

create table public.moments (
  id                uuid primary key default gen_random_uuid(),
  author_type       public.author_type not null,
  author_id         uuid not null,
  event_id          uuid references public.events (id) on delete set null,
  caption           text check (char_length(caption) <= 300),
  provider          text not null default 'cloudflare' check (provider in ('cloudflare', 'sample')),
  video_id          text unique,
  status            text not null default 'uploading' check (status in ('uploading', 'processing', 'ready', 'failed')),
  playback_url      text,
  thumbnail_url     text,
  duration_seconds  numeric,
  moderation_status public.moderation_status not null default 'approved',
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  ready_at          timestamptz
);
create index moments_feed_idx on public.moments (created_at desc) where status = 'ready';
create index moments_author_idx on public.moments (author_type, author_id, created_at desc);
create index moments_created_by_idx on public.moments (created_by, created_at desc);
alter table public.moments enable row level security;
revoke all on public.moments from anon, authenticated;

create table public.moment_likes (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  moment_id  uuid not null references public.moments (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, moment_id)
);
create index moment_likes_moment_idx on public.moment_likes (moment_id);
alter table public.moment_likes enable row level security;
revoke all on public.moment_likes from anon, authenticated;

-- Who may see a Moment: ready, not hidden, from a live club or a person not blocked either way.
create function public.moment_visible(m public.moments)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select m.status = 'ready'
     and m.moderation_status <> 'rejected'
     and (m.moderation_status = 'approved' or m.created_by = auth.uid())
     and case m.author_type
           when 'club' then exists (select 1 from public.clubs c where c.id = m.author_id and c.review_status = 'approved')
                            or public.is_club_admin(m.author_id)
           else not public.blocked_with_me(m.author_id)
         end;
$$;

-- Comments (on posts and Moments); the functions that use them follow below.
create table public.comments (
  id                uuid primary key default gen_random_uuid(),
  post_id           uuid references public.posts (id) on delete cascade,
  moment_id         uuid references public.moments (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade,
  body              text not null check (char_length(body) between 1 and 1000),
  moderation_status public.moderation_status not null default 'approved',
  created_at        timestamptz not null default now(),
  check (num_nonnulls(post_id, moment_id) = 1)
);
create index comments_post_idx on public.comments (post_id, created_at) where post_id is not null;
create index comments_moment_idx on public.comments (moment_id, created_at) where moment_id is not null;
create index comments_user_idx on public.comments (user_id, created_at desc);
alter table public.comments enable row level security;
revoke all on public.comments from anon, authenticated;

-- Can the signed-in person see this post (and so comment on it)?
create function public.can_see_post(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (p.moderation_status = 'approved' or p.created_by = auth.uid())
      and case p.author_type
            when 'club' then exists (select 1 from public.clubs c where c.id = p.author_id and c.review_status = 'approved')
                             or public.is_club_admin(p.author_id)
            else p.author_id = auth.uid()
                 or (not public.blocked_with_me(p.author_id)
                     and (p.visibility = 'public' or public.is_my_friend(p.author_id)))
          end);
$$;

-- Start a Moment as yourself (p_club_id null) or as one of your clubs. The `moments` Edge Function
-- calls this as the person, then asks the video service for an upload address.
create function public.start_moment(p_club_id uuid default null, p_event_id uuid default null, p_caption text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then
    raise exception 'Log in to post a Moment.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid and p.username is not null) then
    raise exception 'Finish setting up your profile first.' using errcode = '22023';
  end if;
  if p_club_id is not null and not public.is_club_admin(p_club_id) then
    raise exception 'Only the club''s organizers can post as the club.' using errcode = '42501';
  end if;
  if p_event_id is not null and not exists (
       select 1 from public.events e join public.clubs c on c.id = e.club_id
       where e.id = p_event_id and e.status = 'published' and e.visibility = 'public' and c.review_status = 'approved'
         and (case when p_club_id is not null then e.club_id = p_club_id
                   else exists (select 1 from public.saves sv where sv.user_id = uid and sv.event_id = e.id)
                        or exists (select 1 from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
                                   where bk.user_id = uid and o.event_id = e.id and bk.status in ('confirmed', 'checked_in'))
              end)) then
    raise exception 'Pick a public event you saved or booked (or, as a club, one of its events).' using errcode = '22023';
  end if;
  if char_length(coalesce(p_caption, '')) > 300 then
    raise exception 'Keep the caption under 300 characters.' using errcode = '22023';
  end if;
  insert into public.moments (author_type, author_id, event_id, caption, created_by)
  values (case when p_club_id is null then 'user' else 'club' end::public.author_type, coalesce(p_club_id, uid), p_event_id,
          nullif(btrim(p_caption), ''), uid)
  returning id into new_id;
  return new_id;
end;
$$;

-- The video service's side (the Edge Function with the service key only).
create function public.moment_video(p_moment_id uuid, p_video_id text, p_status text,
  p_playback_url text default null, p_thumbnail_url text default null, p_duration numeric default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('uploading', 'processing', 'ready', 'failed') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  update public.moments m
  set video_id = coalesce(p_video_id, m.video_id),
      -- a late, slower status check never takes a finished video back to "processing"
      status = case when m.status in ('ready', 'failed') and p_status in ('uploading', 'processing') then m.status else p_status end,
      playback_url = coalesce(p_playback_url, m.playback_url),
      thumbnail_url = coalesce(p_thumbnail_url, m.thumbnail_url),
      duration_seconds = coalesce(p_duration, m.duration_seconds),
      ready_at = case when p_status = 'ready' then coalesce(m.ready_at, now()) else m.ready_at end
  where m.id = p_moment_id;
end;
$$;

-- Delete your Moment (or your club's, or any as a Nikl admin). Returns the video id so the Edge
-- Function removes the video from the service.
create function public.delete_moment(p_moment_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.moments;
begin
  select * into m from public.moments where id = p_moment_id;
  if not found then
    return null;
  end if;
  if not (m.created_by = auth.uid() or public.is_platform_admin()
          or (m.author_type = 'user' and m.author_id = auth.uid())
          or (m.author_type = 'club' and public.is_club_admin(m.author_id))) then
    raise exception 'You can''t delete this Moment.' using errcode = '42501';
  end if;
  delete from public.moments where id = p_moment_id;
  return m.video_id;
end;
$$;

-- The Moments page (P49, founder 4 Dec 2026): everything people and clubs post, photos (posts) and
-- short videos (Moments), newest first; `p_before` pages back. Home is for events.
create function public.moments_feed(p_limit integer default 20, p_before timestamptz default null)
returns table (
  kind text, item_id uuid, author_type text, author_id uuid, author_name text, author_handle text,
  author_avatar_url text, author_verified boolean, caption text, media_paths text[], playback_url text,
  thumbnail_url text, duration_seconds numeric, created_at timestamptz, like_count integer, liked boolean,
  comment_count integer, mine boolean, following boolean, event_id uuid, event_slug text, event_title text,
  poster_url text, starts_at timestamptz, area text, min_price_paise integer, is_free boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with items as (
    select 'video'::text as kind, m.id, m.author_type, m.author_id, m.caption, '{}'::text[] as media_paths,
           m.playback_url, m.thumbnail_url, m.duration_seconds, m.ready_at as at, m.event_id,
           (select count(*)::integer from public.moment_likes l where l.moment_id = m.id) as like_count,
           exists (select 1 from public.moment_likes l where l.moment_id = m.id and l.user_id = auth.uid()) as liked,
           (select count(*)::integer from public.comments cm join public.profiles cu on cu.id = cm.user_id and cu.username is not null
            where cm.moment_id = m.id and cm.moderation_status = 'approved'
              and (auth.uid() is null or not public.blocked_with_me(cm.user_id))) as comment_count,
           coalesce(m.created_by = auth.uid(), false) as mine
    from public.moments m
    where public.moment_visible(m) and (p_before is null or m.ready_at < p_before)
    union all
    select 'photo', p.id, p.author_type, p.author_id, p.caption,
           array(select pm.url from public.post_media pm where pm.post_id = p.id order by pm.position),
           null, null, null, p.created_at, p.event_id,
           (select count(*)::integer from public.likes l where l.post_id = p.id),
           exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()),
           (select count(*)::integer from public.comments cm join public.profiles cu on cu.id = cm.user_id and cu.username is not null
            where cm.post_id = p.id and cm.moderation_status = 'approved'
              and (auth.uid() is null or not public.blocked_with_me(cm.user_id))),
           coalesce(p.created_by = auth.uid() or (p.author_type = 'user' and p.author_id = auth.uid()), false)
    from public.posts p
    where p.moderation_status = 'approved' and public.can_see_post(p.id)
      and (p_before is null or p.created_at < p_before)
  )
  select i.kind, i.id, i.author_type::text, i.author_id,
         coalesce(c.name, u.name, u.username), coalesce(c.handle, u.username), coalesce(c.logo_url, u.avatar_url),
         coalesce(c.verified, false), i.caption, i.media_paths, i.playback_url, i.thumbnail_url, i.duration_seconds,
         i.at, i.like_count, i.liked, i.comment_count, i.mine,
         exists (select 1 from public.follows f where f.follower_id = auth.uid()
                   and f.target_type = i.author_type::text::public.follow_target and f.target_id = i.author_id),
         e.id, e.slug, e.title, e.poster_url, nx.starts_at, coalesce(v.area, c2.area), nx.min_price, nx.min_price = 0
  from items i
  left join public.clubs c on i.author_type = 'club' and c.id = i.author_id
  left join public.profiles u on i.author_type = 'user' and u.id = i.author_id
  left join public.events e on e.id = i.event_id and e.status = 'published' and e.visibility = 'public'
    and exists (select 1 from public.clubs cl where cl.id = e.club_id and cl.review_status = 'approved')
  left join public.clubs c2 on c2.id = e.club_id
  left join public.venues v on v.id = e.venue_id
  left join lateral (
    select o.starts_at, (select min(t.price_paise) from public.ticket_tiers t where t.occurrence_id = o.id) as min_price
    from public.event_occurrences o
    where o.event_id = e.id and o.status = 'scheduled' and o.starts_at > now()
    order by o.starts_at limit 1
  ) nx on true
  where i.author_type = 'club' or u.username is not null
  order by i.at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create function public.set_moment_like(p_moment_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.moments;
begin
  if auth.uid() is null then
    raise exception 'Log in to like Moments.' using errcode = '42501';
  end if;
  select * into m from public.moments where id = p_moment_id;
  if not found or not public.moment_visible(m) then
    raise exception 'That Moment isn''t available.' using errcode = '22023';
  end if;
  if p_on then
    insert into public.moment_likes (user_id, moment_id) values (auth.uid(), p_moment_id) on conflict do nothing;
  else
    delete from public.moment_likes where user_id = auth.uid() and moment_id = p_moment_id;
  end if;
end;
$$;

-- Your own Moments (any status), for your profile and to see uploads in progress.
create function public.my_moments()
returns table (moment_id uuid, author_type text, author_id uuid, status text, caption text, thumbnail_url text,
               playback_url text, created_at timestamptz, moderation_status text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.author_type::text, m.author_id, m.status, m.caption, m.thumbnail_url, m.playback_url, m.created_at,
         m.moderation_status::text
  from public.moments m
  where m.created_by = auth.uid()
  order by m.created_at desc
  limit 100;
$$;

-- -----------------------------------------------------------------------------
-- Comments (on posts and Moments)
-- -----------------------------------------------------------------------------

create function public.add_comment(p_post_id uuid, p_moment_id uuid, p_body text)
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
  if num_nonnulls(p_post_id, p_moment_id) <> 1 then
    raise exception 'Comment on one post or Moment.' using errcode = '22023';
  end if;
  if p_post_id is not null then
    if not public.can_see_post(p_post_id) then
      raise exception 'That post isn''t available.' using errcode = '22023';
    end if;
    select p.author_type, p.author_id into owner_t, owner from public.posts p where p.id = p_post_id;
  else
    select * into m from public.moments where id = p_moment_id;
    if not found or not public.moment_visible(m) then
      raise exception 'That Moment isn''t available.' using errcode = '22023';
    end if;
    owner_t := m.author_type;
    owner := m.author_id;
  end if;
  insert into public.comments (post_id, moment_id, user_id, body, moderation_status)
  values (p_post_id, p_moment_id, uid, body, public.moderation_default())
  returning id into new_id;
  -- Tell the person whose post or Moment it is (clubs see comments on their posts in the app).
  if owner_t = 'user' and owner <> uid then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    values (owner, 'comment', 'user', uid, case when p_post_id is not null then 'post' else 'moment' end,
            coalesce(p_post_id, p_moment_id), jsonb_build_object('text', left(body, 120)));
  end if;
  return new_id;
end;
$$;

-- Delete a comment: your own, any on your post or Moment, any on your club's, or as a Nikl admin.
create function public.delete_comment(p_comment_id uuid)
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
  else
    select mo.author_type, mo.author_id into owner_t, owner from public.moments mo where mo.id = cm.moment_id;
  end if;
  if not (cm.user_id = auth.uid() or public.is_platform_admin()
          or (owner_t = 'user' and owner = auth.uid())
          or (owner_t = 'club' and public.is_club_admin(owner))) then
    raise exception 'You can''t delete this comment.' using errcode = '42501';
  end if;
  delete from public.comments where id = p_comment_id;
end;
$$;

-- The comments on one post or Moment, oldest first (up to 200), leaving out people who blocked
-- each other with you and hidden comments (except your own).
create function public.comments_for(p_post_id uuid, p_moment_id uuid)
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
  if num_nonnulls(p_post_id, p_moment_id) <> 1 then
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
    return;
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
  where (cm.post_id = p_post_id or cm.moment_id = p_moment_id)
    and u.username is not null
    and (cm.moderation_status = 'approved' or cm.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_with_me(cm.user_id))
  order by cm.created_at
  limit 200;
end;
$$;

-- Comment counts for a page of posts (the feed asks once for all of them).
create function public.comment_counts(p_post_ids uuid[])
returns table (post_id uuid, comments integer)
language sql
stable
security definer
set search_path = ''
as $$
  select cm.post_id, count(*)::integer
  from public.comments cm
  join public.profiles u on u.id = cm.user_id and u.username is not null
  where cm.post_id = any(p_post_ids) and cm.moderation_status = 'approved'
    and public.can_see_post(cm.post_id)
    and (auth.uid() is null or not public.blocked_with_me(cm.user_id))
  group by cm.post_id;
$$;

-- -----------------------------------------------------------------------------
-- Rate limits for the new things (S14)
-- -----------------------------------------------------------------------------

create or replace function public.rate_limit(p_kind text)
returns table (max_count integer, per interval)
language sql
immutable
set search_path = ''
as $$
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
    ('moment_like', 600, interval '1 hour')
  ) v(kind, n, t)
  where v.kind = p_kind;
$$;

create or replace function public.enforce_rate_limit()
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
    when 'comment' then
      select count(*) into used from public.comments cm where cm.user_id = uid and cm.created_at > now() - lim.per;
    when 'moment' then
      select count(*) into used from public.moments mo where mo.created_by = uid and mo.created_at > now() - lim.per;
    when 'moment_like' then
      select count(*) into used from public.moment_likes ml where ml.user_id = uid and ml.created_at > now() - lim.per;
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

create trigger comments_rate_limit before insert on public.comments
  for each row execute function public.enforce_rate_limit('comment');
create trigger moments_rate_limit before insert on public.moments
  for each row execute function public.enforce_rate_limit('moment');
create trigger moment_likes_rate_limit before insert on public.moment_likes
  for each row execute function public.enforce_rate_limit('moment_like');

-- -----------------------------------------------------------------------------
-- All clubs, to explore and follow (P50)
-- -----------------------------------------------------------------------------

create function public.club_directory(p_query text default null, p_category text default null,
  p_limit integer default 30, p_offset integer default 0)
returns table (club_id uuid, name text, handle text, kind text, category text, area text, bio text, verified boolean,
               logo_url text, followers integer, following boolean, upcoming_events integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.handle, c.kind, c.category, c.area, c.bio, c.verified, c.logo_url,
         public.follower_count('club', c.id),
         exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.target_type = 'club' and f.target_id = c.id),
         (select count(distinct e.id)::integer from public.events e join public.event_occurrences o on o.event_id = e.id
          where e.club_id = c.id and e.status = 'published' and e.visibility = 'public'
            and o.status = 'scheduled' and o.starts_at > now())
  from public.clubs c
  where c.review_status = 'approved'
    and (p_category is null or c.category = p_category)
    and (nullif(btrim(coalesce(p_query, '')), '') is null
         or c.name ilike '%' || btrim(p_query) || '%' or c.handle ilike '%' || btrim(p_query) || '%'
         or coalesce(c.kind, '') ilike '%' || btrim(p_query) || '%' or coalesce(c.area, '') ilike '%' || btrim(p_query) || '%')
  order by public.follower_count('club', c.id) desc, c.name
  limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- -----------------------------------------------------------------------------
-- Reports, the admin queue and Activity know comments and Moments
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.report_content(p_target_type report_target, p_target_id uuid, p_reason text, p_details text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid       uuid := auth.uid();
  reporters integer;
begin
  if uid is null then
    raise exception 'Log in to report.' using errcode = '42501';
  end if;
  if p_reason not in ('spam', 'nudity', 'violence', 'harassment', 'hate', 'scam', 'false_info', 'other') then
    raise exception 'Pick a reason.' using errcode = '22023';
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason, details)
  values (uid, p_target_type, p_target_id, p_reason, nullif(trim(p_details), ''))
  on conflict (reporter_id, target_type, target_id) where status = 'open'
  do update set reason = excluded.reason, details = excluded.details, updated_at = now();

  -- Three different people reporting a post or story hides it until a Nikl admin looks.
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  where r.target_type = p_target_type and r.target_id = p_target_id and r.status = 'open';
  if reporters >= 3 then
    if p_target_type = 'post' then
      update public.posts set moderation_status = 'flagged' where id = p_target_id and moderation_status = 'approved';
    elsif p_target_type = 'story' then
      update public.stories set moderation_status = 'flagged' where id = p_target_id and moderation_status = 'approved';
    elsif p_target_type = 'comment' then
      update public.comments set moderation_status = 'flagged' where id = p_target_id and moderation_status = 'approved';
    elsif p_target_type = 'moment' then
      update public.moments set moderation_status = 'flagged' where id = p_target_id and moderation_status = 'approved';
    end if;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.moderate_content(p_target_type text, p_target_id uuid, p_decision moderation_status, p_note text DEFAULT NULL::text)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  author_t  public.author_type;
  author    uuid;
  old_status public.moderation_status;
  note      text := nullif(trim(p_note), '');
  paths     text[] := '{}';
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can review content.' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Approve or remove.' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and note is null then
    raise exception 'Add a short reason for the person who posted it.' using errcode = '22023';
  end if;

  if p_target_type = 'post' then
    select p.author_type, p.author_id, p.moderation_status into author_t, author, old_status from public.posts p where p.id = p_target_id;
    if not found then raise exception 'That post is gone.' using errcode = '22023'; end if;
    update public.posts set moderation_status = p_decision,
           moderation_note = case when p_decision = 'rejected' then note end
    where id = p_target_id;
    if p_decision = 'rejected' then
      paths := array(select m.url from public.post_media m where m.post_id = p_target_id);
    end if;
  elsif p_target_type = 'story' then
    select s.author_type, s.author_id, s.moderation_status into author_t, author, old_status from public.stories s where s.id = p_target_id;
    if not found then raise exception 'That story is gone.' using errcode = '22023'; end if;
    update public.stories set moderation_status = p_decision,
           moderation_note = case when p_decision = 'rejected' then note end
    where id = p_target_id;
    if p_decision = 'rejected' then
      paths := array(select s.media_url from public.stories s where s.id = p_target_id and s.media_url is not null);
    end if;
  elsif p_target_type = 'comment' then
    select 'user'::public.author_type, cm.user_id, cm.moderation_status into author_t, author, old_status from public.comments cm where cm.id = p_target_id;
    if not found then raise exception 'That comment is gone.' using errcode = '22023'; end if;
    update public.comments set moderation_status = p_decision where id = p_target_id;
  elsif p_target_type = 'moment' then
    select mo.author_type, mo.author_id, mo.moderation_status into author_t, author, old_status from public.moments mo where mo.id = p_target_id;
    if not found then raise exception 'That Moment is gone.' using errcode = '22023'; end if;
    update public.moments set moderation_status = p_decision where id = p_target_id;
    if p_decision = 'rejected' then
      paths := array(select 'cloudflare:' || mo.video_id from public.moments mo
                     where mo.id = p_target_id and mo.video_id is not null and mo.provider = 'cloudflare');
    end if;
  else
    raise exception 'Unknown content type.' using errcode = '22023';
  end if;

  update public.reports
  set status = case when p_decision = 'rejected' then 'actioned'::public.report_status else 'dismissed'::public.report_status end,
      reviewed_by = auth.uid(), action = p_decision::text, updated_at = now()
  where target_type = p_target_type::public.report_target and target_id = p_target_id and status = 'open';

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (auth.uid(), 'content.moderate', p_target_type, p_target_id::text,
          jsonb_build_object('moderation_status', old_status),
          jsonb_strip_nulls(jsonb_build_object('moderation_status', p_decision, 'note', note)));

  -- Tell the person, or the club's owners and admins (their activity screen arrives in week 8).
  if old_status is distinct from p_decision then
    insert into public.notifications (user_id, type, target_type, target_id, data)
    select x.user_id, 'moderation', p_target_type, p_target_id,
           jsonb_strip_nulls(jsonb_build_object('decision', p_decision, 'note', note))
    from (
      select author as user_id where author_t = 'user'
      union
      select m.user_id from public.club_members m
      where author_t = 'club' and m.club_id = author and m.role in ('owner', 'admin') and m.status = 'active'
    ) x;
  end if;
  return paths;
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
         coalesce(u.name, u.username), u.username, cm.body, '{}'::text[], null::text, cm.created_at,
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
    when 'comment' then
      title := 'New comment';
      body := who || ' commented: ' || left(coalesce(p_data ->> 'text', ''), 80);
      path := case when p_target_type = 'moment' then '/moments?id=' || p_target_id else '/post/' || p_target_id end;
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

CREATE OR REPLACE FUNCTION public.notification_push_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  prefs     jsonb;
  pref_key  text;
  ist       timestamp := now() at time zone 'Asia/Kolkata';
  ist_hour  integer := extract(hour from (now() at time zone 'Asia/Kolkata'))::integer;
begin
  if new.push_after is not null or new.push_sent_at is not null then
    return new;
  end if;
  if new.type not in ('follow', 'like', 'comment', 'friend_going', 'new_event', 'reminder_day', 'reminder_soon', 'waitlist_open',
                      'booking_confirmed', 'booking_refunded', 'booking_cancelled', 'event_cancelled', 'refund_processed',
                      'moderation', 'club_team', 'badge') then
    return new;   -- anything else: Activity only
  end if;

  -- The person's own settings (ticket, money and safety messages can't be switched off).
  pref_key := case new.type
                when 'follow' then 'follows'
                when 'like' then 'likes'
                when 'comment' then 'likes'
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
$function$;


-- -----------------------------------------------------------------------------
-- Deleting an account and downloading your data know comments and Moments (P41)
-- -----------------------------------------------------------------------------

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
    'comments', coalesce((select jsonb_agg(jsonb_build_object('on', case when cm.post_id is not null then 'post' else 'moment' end,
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

-- The clubs you follow that are live (Home puts their events first; not capped like following_list).
create function public.my_followed_clubs()
returns table (club_id uuid, handle text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.handle
  from public.follows f join public.clubs c on c.id = f.target_id
  where f.follower_id = auth.uid() and f.target_type = 'club' and c.review_status = 'approved';
$$;
revoke execute on function public.my_followed_clubs() from public, anon;
grant execute on function public.my_followed_clubs() to authenticated;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------

revoke execute on function public.moment_visible(public.moments) from public, anon, authenticated;
revoke execute on function public.can_see_post(uuid) from public, anon, authenticated;
revoke execute on function public.start_moment(uuid, uuid, text) from public, anon;
revoke execute on function public.moment_video(uuid, text, text, text, text, numeric) from public, anon, authenticated;
revoke execute on function public.delete_moment(uuid) from public, anon;
revoke execute on function public.moments_feed(integer, timestamptz) from public;
revoke execute on function public.set_moment_like(uuid, boolean) from public, anon;
revoke execute on function public.my_moments() from public, anon;
revoke execute on function public.add_comment(uuid, uuid, text) from public, anon;
revoke execute on function public.delete_comment(uuid) from public, anon;
revoke execute on function public.comments_for(uuid, uuid) from public;
revoke execute on function public.comment_counts(uuid[]) from public;
revoke execute on function public.club_directory(text, text, integer, integer) from public;
grant execute on function public.start_moment(uuid, uuid, text) to authenticated;
grant execute on function public.moment_video(uuid, text, text, text, text, numeric) to service_role;
grant execute on function public.delete_moment(uuid) to authenticated;
grant execute on function public.moments_feed(integer, timestamptz) to anon, authenticated;
grant execute on function public.set_moment_like(uuid, boolean) to authenticated;
grant execute on function public.my_moments() to authenticated;
grant execute on function public.add_comment(uuid, uuid, text) to authenticated;
grant execute on function public.delete_comment(uuid) to authenticated;
grant execute on function public.comments_for(uuid, uuid) to anon, authenticated;
grant execute on function public.comment_counts(uuid[]) to anon, authenticated;
grant execute on function public.club_directory(text, text, integer, integer) to anon, authenticated;
