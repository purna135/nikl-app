-- Replies to comments (founder, 4 Dec 2026; P52): anyone who can comment can reply to a comment,
-- one level deep like Instagram. The person you replied to is told ("New reply"); deleting a
-- comment deletes its replies.

alter table public.comments add column parent_id uuid references public.comments (id) on delete cascade;
create index comments_parent_idx on public.comments (parent_id) where parent_id is not null;

drop function public.add_comment(uuid, uuid, text, uuid);
CREATE FUNCTION public.add_comment(p_post_id uuid, p_moment_id uuid, p_body text, p_event_id uuid DEFAULT NULL::uuid, p_parent_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid     uuid := auth.uid();
  body    text := btrim(coalesce(p_body, ''));
  owner_t public.author_type;
  owner   uuid;
  m       public.moments;
  new_id  uuid;
  parent  public.comments;
  replied uuid;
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
  -- A reply belongs to a comment on the same post, Moment or event that you can see. Replies are one
  -- level deep, like Instagram: replying to a reply joins the thread of the comment it's under.
  if p_parent_id is not null then
    select * into parent from public.comments c where c.id = p_parent_id;
    if not found
       or parent.post_id is distinct from p_post_id or parent.moment_id is distinct from p_moment_id
       or parent.event_id is distinct from p_event_id
       or not (parent.moderation_status = 'approved' or parent.user_id = uid)
       or public.is_blocked_between(parent.user_id, uid) then
      raise exception 'That comment isn''t available.' using errcode = '22023';
    end if;
    if parent.parent_id is not null then
      select * into parent from public.comments c where c.id = parent.parent_id;
    end if;
  end if;
  insert into public.comments (post_id, moment_id, event_id, user_id, body, moderation_status, parent_id)
  values (p_post_id, p_moment_id, p_event_id, uid, body, public.moderation_default(), parent.id)
  returning id into new_id;
  -- Tell the person you replied to (they aren't told twice below).
  if parent.id is not null and parent.user_id <> uid and not public.is_blocked_between(parent.user_id, uid) then
    replied := parent.user_id;
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    select replied, 'comment', 'user', uid,
           case when p_post_id is not null then 'post' when p_moment_id is not null then 'moment' else 'event' end,
           coalesce(p_post_id, p_moment_id, p_event_id),
           jsonb_strip_nulls(jsonb_build_object('text', left(body, 120), 'reply', true, 'event', e.title, 'slug', e.slug, 'poster_url', e.poster_url))
    from (select 1) one
    left join public.events e on e.id = p_event_id;
  end if;
  -- An event's organizers are told about every comment on it (except their own).
  if p_event_id is not null then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    select cm2.user_id, 'comment', 'user', uid, 'event', p_event_id,
           jsonb_strip_nulls(jsonb_build_object('text', left(body, 120), 'event', e.title, 'slug', e.slug, 'poster_url', e.poster_url))
    from public.club_members cm2
    join public.events e on e.id = p_event_id
    where cm2.club_id = owner and cm2.status = 'active' and cm2.user_id <> uid
      and cm2.user_id is distinct from replied
      and not public.is_blocked_between(cm2.user_id, uid);
  end if;
  -- Tell the person whose post or Moment it is.
  if owner_t = 'user' and owner <> uid and owner is distinct from replied then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    values (owner, 'comment', 'user', uid, case when p_post_id is not null then 'post' else 'moment' end,
            coalesce(p_post_id, p_moment_id), jsonb_build_object('text', left(body, 120)));
  end if;
  return new_id;
end;
$function$;

drop function public.comments_for(uuid, uuid, uuid);
CREATE FUNCTION public.comments_for(p_post_id uuid, p_moment_id uuid, p_event_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(comment_id uuid, body text, created_at timestamp with time zone, user_id uuid, name text, username text, avatar_url text, mine boolean, can_delete boolean, hidden boolean, parent_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
         cm.moderation_status <> 'approved',
         cm.parent_id
  from public.comments cm
  join public.profiles u on u.id = cm.user_id
  where (cm.post_id = p_post_id or cm.moment_id = p_moment_id or cm.event_id = p_event_id)
    and u.username is not null
    and (cm.moderation_status = 'approved' or cm.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_with_me(cm.user_id))
  order by cm.created_at
  limit 200;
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
      title := case when p_data ->> 'reply' = 'true' then 'New reply' else 'New comment' end;
      body := who || case when p_data ->> 'reply' = 'true' then ' replied to your comment' else ' commented' end || case when p_target_type = 'event' then ' on ' || ev else '' end
              || ': ' || left(coalesce(p_data ->> 'text', ''), 80);
      path := case p_target_type
                when 'moment' then '/moments?id=' || p_target_id
                when 'event' then case when slug is not null then '/event/' || slug || '?comments=1' else '/profile' end
                else '/post/' || p_target_id
              end;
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

revoke execute on function public.add_comment(uuid, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.add_comment(uuid, uuid, text, uuid, uuid) to authenticated;
revoke execute on function public.comments_for(uuid, uuid, uuid) from public;
grant execute on function public.comments_for(uuid, uuid, uuid) to anon, authenticated;
