-- Moments on everyone's profile (founder, 4 Dec 2026; D19), and any Moment opens by its id.
-- moments_feed takes p_item_id: just that one item (a profile tile or a notification opens it,
-- however old). person_moments: a person's ready, visible videos for their profile.

drop function public.moments_feed(integer, timestamptz);
CREATE FUNCTION public.moments_feed(p_limit integer DEFAULT 20, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_item_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(kind text, item_id uuid, author_type text, author_id uuid, author_name text, author_handle text, author_avatar_url text, author_verified boolean, caption text, media_paths text[], playback_url text, thumbnail_url text, duration_seconds numeric, created_at timestamp with time zone, like_count integer, liked boolean, comment_count integer, mine boolean, following boolean, event_id uuid, event_slug text, event_title text, poster_url text, starts_at timestamp with time zone, area text, min_price_paise integer, is_free boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where public.moment_visible(m) and (p_before is null or m.ready_at < p_before) and (p_item_id is null or m.id = p_item_id)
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
      and (p_before is null or p.created_at < p_before) and (p_item_id is null or p.id = p_item_id)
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
$function$;

create function public.person_moments(p_username text)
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
  join public.profiles u on u.id = m.author_id and lower(u.username) = lower(p_username)
  where m.author_type = 'user' and public.moment_visible(m)
  order by m.ready_at desc
  limit 60;
$$;

revoke execute on function public.moments_feed(integer, timestamptz, uuid) from public;
grant execute on function public.moments_feed(integer, timestamptz, uuid) to anon, authenticated;
revoke execute on function public.person_moments(text) from public;
grant execute on function public.person_moments(text) to anon, authenticated;
