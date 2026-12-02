-- =============================================================================
-- Week 8: Activity, push notifications, reminders, the waitlist and timed auto stories
-- (DEV_PLAN week 8; DECISIONS.md P33–P37, T33)
--
-- * Every notification row is an Activity item. A trigger decides whether it is also pushed to the
--   phone (the person's settings, quiet hours 10 PM–8 AM IST, limits), and when.
-- * The "push" server function sends due pushes through Expo's push service. A pg_cron job pokes it
--   every minute through pg_net, using two Vault secrets (the functions URL and a shared secret).
--   Without those secrets nothing is sent, and Activity still works.
-- * New notifications: follows, likes, new events from clubs you follow, friends going, reminders
--   (the day before and 2 hours before), a waitlist spot, and a paid booking confirmed.
-- * Waitlist: join when a date is full; when spots open, the next people in line are told (as many as
--   there are spots); booking stays first come, first served.
-- * "Today" and "Last few spots" club stories, made by the timer.
-- =============================================================================

create extension if not exists pg_net;

-- -----------------------------------------------------------------------------
-- Columns and tables
-- -----------------------------------------------------------------------------
alter table public.notifications
  add column push_after       timestamptz,          -- null: Activity only, no push
  add column push_claimed_at  timestamptz,
  add column push_attempts    smallint not null default 0,
  add column push_error       text;
create index notifications_push_due_idx on public.notifications (push_after)
  where push_sent_at is null and push_after is not null;
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- What people want pushed (missing keys mean on), and whether friends see when they're going (P34).
alter table public.profiles_private
  add column notification_prefs  jsonb not null default '{}'::jsonb,
  add column share_going         boolean not null default true;

alter table public.bookings
  add column reminded_day_at   timestamptz,
  add column reminded_soon_at  timestamptz;

-- Expo push tokens, one per installed app. Written only through the functions below.
create table public.push_tokens (
  token       text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$'),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  platform    text not null check (platform in ('android', 'ios')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy "people see their own push tokens" on public.push_tokens
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.push_tokens from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Small helpers
-- -----------------------------------------------------------------------------
-- "Sat, 6 Dec · 7:00 PM" in India time.
create function public.ist_when(t timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(t at time zone 'Asia/Kolkata', 'Dy, FMDD Mon · FMHH12:MI AM');
$$;

-- "₹1,038" (paise in, rupees out).
create function public.rupees(p integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select '₹' || case when p % 100 = 0 then to_char(p / 100, 'FM999,999,990')
                     else to_char(p / 100.0, 'FM999,999,990.00') end;
$$;

-- Spots that can still be booked on a date: the smaller of the date's free capacity and what its
-- on-sale ticket types have left (a type without a limit counts as plenty).
create function public.free_spots(p_occurrence_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    case when o.capacity is null then 100000 else greatest(o.capacity - o.seats_taken, 0) end,
    coalesce((
      select case when bool_or(t.quantity is null) then 100000 else sum(greatest(t.quantity - t.sold, 0))::integer end
      from public.ticket_tiers t
      where t.occurrence_id = o.id
        and (t.sale_starts_at is null or t.sale_starts_at <= now())
        and (t.sale_ends_at is null or t.sale_ends_at > now())
    ), 0))
  from public.event_occurrences o
  where o.id = p_occurrence_id;
$$;

-- -----------------------------------------------------------------------------
-- What each notification says, and where tapping it goes (app routes)
-- -----------------------------------------------------------------------------
create function public.notification_text(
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
    else
      title := 'Nikl';
      body := 'Something new for you.';
      path := '/';
  end case;
  return next;
end;
$$;

-- -----------------------------------------------------------------------------
-- Push rules (P33): runs for every new notification
-- -----------------------------------------------------------------------------
create function public.notification_push_rules()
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
                      'moderation', 'club_team') then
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

create trigger notifications_push_rules
  before insert on public.notifications
  for each row execute function public.notification_push_rules();

-- -----------------------------------------------------------------------------
-- Activity for the app
-- -----------------------------------------------------------------------------
create function public.my_activity(p_before timestamptz default null, p_limit integer default 40)
returns table (
  id              uuid,
  type            text,
  created_at      timestamptz,
  is_read         boolean,
  title           text,
  body            text,
  path            text,
  actor_type      text,
  actor_id        uuid,
  actor_name      text,
  actor_handle    text,
  actor_avatar    text,
  actor_category  text,
  i_follow_actor  boolean,
  image_url       text
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.type, n.created_at, n.read_at is not null, m.title, m.body, m.path,
         n.actor_type::text, n.actor_id,
         case n.actor_type when 'user' then coalesce(p.name, p.username) when 'club' then c.name end,
         case n.actor_type when 'user' then p.username when 'club' then c.handle end,
         case n.actor_type when 'user' then p.avatar_url when 'club' then c.logo_url end,
         c.category,
         n.actor_id is not null and exists (
           select 1 from public.follows f
           where f.follower_id = auth.uid() and f.target_type::text = n.actor_type::text and f.target_id = n.actor_id),
         n.data ->> 'poster_url'
  from public.notifications n
  cross join lateral public.notification_text(n.type, n.data, n.actor_type, n.actor_id, n.target_type, n.target_id) m
  left join public.profiles p on n.actor_type = 'user' and p.id = n.actor_id
  left join public.clubs c on n.actor_type = 'club' and c.id = n.actor_id
  where n.user_id = auth.uid()
    and (p_before is null or n.created_at < p_before)
    and not (n.actor_type = 'user' and public.is_blocked_between(auth.uid(), n.actor_id))
  order by n.created_at desc
  limit least(greatest(coalesce(p_limit, 40), 1), 100);
$$;

create function public.unread_activity_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.notifications n where n.user_id = auth.uid() and n.read_at is null;
$$;

-- Marks your Activity read: the given items, or everything when p_ids is null.
create function public.mark_activity_read(p_ids uuid[] default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications n
  set read_at = now()
  where n.user_id = auth.uid() and n.read_at is null and (p_ids is null or n.id = any (p_ids));
$$;

-- -----------------------------------------------------------------------------
-- Settings (P33, P34)
-- -----------------------------------------------------------------------------
create function public.my_notification_settings()
returns table (prefs jsonb, share_going boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.notification_prefs, pp.share_going from public.profiles_private pp where pp.id = auth.uid();
$$;

create function public.set_notification_settings(p_prefs jsonb, p_share_going boolean default null)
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
      share_going = coalesce(p_share_going, pp.share_going)
  where pp.id = auth.uid();
end;
$$;

-- -----------------------------------------------------------------------------
-- Push tokens
-- -----------------------------------------------------------------------------
-- A phone's token belongs to whoever is logged in on it now.
create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens t where t.token = p_token and t.user_id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- The push queue (the "push" server function only)
-- -----------------------------------------------------------------------------
-- Due pushes with the person's tokens and the words to show. Each is marked as claimed so two runs
-- don't send it twice; one that wasn't confirmed is tried again after 5 minutes, at most 3 times.
-- Pushes more than 6 hours late are dropped (still in Activity).
create function public.claim_pushes(p_limit integer default 100)
returns table (notification_id uuid, tokens text[], title text, body text, path text, badge integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select n.id
    from public.notifications n
    where n.push_sent_at is null and n.push_after is not null
      and n.push_after <= now() and n.push_after > now() - interval '6 hours'
      and n.push_attempts < 3
      and (n.push_claimed_at is null or n.push_claimed_at < now() - interval '5 minutes')
      and exists (select 1 from public.push_tokens t where t.user_id = n.user_id)
    order by n.push_after
    limit greatest(least(coalesce(p_limit, 100), 500), 1)
    for update skip locked
  ), marked as (
    update public.notifications n
    set push_claimed_at = now(), push_attempts = n.push_attempts + 1
    from picked
    where n.id = picked.id
    returning n.id, n.user_id, n.type, n.data, n.actor_type, n.actor_id, n.target_type, n.target_id
  )
  select m.id,
         (select array_agg(t.token order by t.updated_at desc) from public.push_tokens t where t.user_id = m.user_id),
         x.title, x.body, x.path,
         (select count(*)::integer from public.notifications u where u.user_id = m.user_id and u.read_at is null)
  from marked m
  cross join lateral public.notification_text(m.type, m.data, m.actor_type, m.actor_id, m.target_type, m.target_id) x;
end;
$$;

-- What happened to one push. Tokens Expo says are dead (app removed) are deleted.
create function public.push_result(p_notification_id uuid, p_ok boolean, p_error text default null, p_dead_tokens text[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications n
  set push_sent_at = case when p_ok then now() else n.push_sent_at end,
      push_error = case when p_ok then null else left(p_error, 300) end
  where n.id = p_notification_id;
  if p_dead_tokens is not null then
    delete from public.push_tokens t where t.token = any (p_dead_tokens);
  end if;
end;
$$;

-- Every minute (pg_cron): if pushes are due, poke the "push" function. Needs two Vault secrets:
-- nikl_functions_url (e.g. https://<project>.supabase.co/functions/v1) and nikl_cron_secret (the same
-- value as the function's CRON_SECRET). Without them it does nothing.
create function public.kick_push()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  base   text;
  secret text;
begin
  if not exists (
    select 1 from public.notifications n
    where n.push_sent_at is null and n.push_after is not null
      and n.push_after <= now() and n.push_after > now() - interval '6 hours' and n.push_attempts < 3
      and (n.push_claimed_at is null or n.push_claimed_at < now() - interval '5 minutes')
      and exists (select 1 from public.push_tokens t where t.user_id = n.user_id)) then
    return;
  end if;
  begin
    select s.decrypted_secret into base from vault.decrypted_secrets s where s.name = 'nikl_functions_url';
    select s.decrypted_secret into secret from vault.decrypted_secrets s where s.name = 'nikl_cron_secret';
  exception when others then
    return;   -- no Vault here
  end;
  if base is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := rtrim(base, '/') || '/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := '{}'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- What creates notifications
-- -----------------------------------------------------------------------------
-- Someone follows you (once a day per person, so unfollow/follow doesn't spam).
create function public.follow_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.target_type = 'user' and new.target_id <> new.follower_id
     and not exists (
       select 1 from public.notifications x
       where x.user_id = new.target_id and x.type = 'follow' and x.actor_id = new.follower_id
         and x.created_at > now() - interval '24 hours') then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id)
    values (new.target_id, 'follow', 'user', new.follower_id, 'user', new.follower_id);
  end if;
  return new;
end;
$$;

create trigger follows_notify
  after insert on public.follows
  for each row execute function public.follow_notify();

-- Someone likes your post. Likes on one post gather into one unread item ("Asha and 3 others").
create function public.like_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author   uuid;
  existing uuid;
begin
  select p.author_id into author from public.posts p where p.id = new.post_id and p.author_type = 'user';
  if author is null or author = new.user_id then
    return new;
  end if;
  select x.id into existing
  from public.notifications x
  where x.user_id = author and x.type = 'like' and x.target_id = new.post_id and x.read_at is null
    and x.created_at > now() - interval '24 hours'
  order by x.created_at desc
  limit 1;
  if existing is not null then
    update public.notifications x
    set actor_id = new.user_id,
        -- Counted from the likes themselves, so unliking and liking again doesn't add up.
        data = jsonb_set(x.data, '{count}', to_jsonb((
          select count(*) from public.likes l
          where l.post_id = new.post_id and l.user_id <> author
            and l.created_at >= coalesce((x.data ->> 'since')::timestamptz, x.created_at)))),
        created_at = now()
    where x.id = existing;
  else
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    values (author, 'like', 'user', new.user_id, 'post', new.post_id,
            jsonb_build_object('count', 1, 'since', new.created_at));
  end if;
  return new;
end;
$$;

create trigger likes_notify
  after insert on public.likes
  for each row execute function public.like_notify();

-- A club you follow publishes an event (first publish only). Deferred to the end of the transaction
-- so the event's dates exist.
create function public.event_published_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and new.visibility = 'public'
     and (tg_op = 'INSERT' or (old.status is distinct from 'published' and old.published_at is null))
     and exists (select 1 from public.clubs c where c.id = new.club_id and c.review_status = 'approved') then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    select f.follower_id, 'new_event', 'club', new.club_id, 'event', new.id,
           jsonb_strip_nulls(jsonb_build_object(
             'event', new.title, 'slug', new.slug, 'poster_url', new.poster_url,
             'starts_at', (select min(o.starts_at) from public.event_occurrences o
                           where o.event_id = new.id and o.status = 'scheduled' and o.starts_at > now())))
    from public.follows f
    where f.target_type = 'club' and f.target_id = new.club_id
      and not exists (select 1 from public.club_members m
                      where m.club_id = new.club_id and m.user_id = f.follower_id and m.status = 'active');
  end if;
  return null;
end;
$$;

create constraint trigger events_published_notify
  after insert or update of status on public.events
  deferrable initially deferred
  for each row execute function public.event_published_notify();

-- A booking is confirmed: leave the waitlist; for paid bookings tell the person (the pay page may
-- have been closed); tell friends (people who follow each other) unless they switched that off (P34).
create function public.booking_confirmed_effects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev record;
begin
  if new.status <> 'confirmed' or old.status in ('confirmed', 'checked_in') then
    return new;
  end if;
  delete from public.waitlist w where w.occurrence_id = new.occurrence_id and w.user_id = new.user_id;

  select e.title, e.slug, e.poster_url, e.visibility, o.starts_at into ev
  from public.event_occurrences o join public.events e on e.id = o.event_id
  where o.id = new.occurrence_id;

  if new.total_paise > 0 then
    insert into public.notifications (user_id, type, target_type, target_id, data)
    values (new.user_id, 'booking_confirmed', 'booking', new.id,
            jsonb_build_object('event', ev.title, 'slug', ev.slug, 'starts_at', ev.starts_at, 'poster_url', ev.poster_url));
  end if;

  if ev.visibility = 'public'
     and coalesce((select pp.share_going from public.profiles_private pp where pp.id = new.user_id), true) then
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    select f.follower_id, 'friend_going', 'user', new.user_id, 'occurrence', new.occurrence_id,
           jsonb_build_object('event', ev.title, 'slug', ev.slug, 'starts_at', ev.starts_at, 'poster_url', ev.poster_url)
    from public.follows f
    where f.target_type = 'user' and f.target_id = new.user_id
      and exists (select 1 from public.follows g
                  where g.follower_id = new.user_id and g.target_type = 'user' and g.target_id = f.follower_id)
      and not public.is_blocked_between(f.follower_id, new.user_id)
      and not exists (select 1 from public.notifications x
                      where x.user_id = f.follower_id and x.type = 'friend_going'
                        and x.actor_id = new.user_id and x.target_id = new.occurrence_id);
  end if;
  return new;
end;
$$;

create trigger bookings_confirmed_effects
  after update of status on public.bookings
  for each row execute function public.booking_confirmed_effects();

-- -----------------------------------------------------------------------------
-- Waitlist (P36)
-- -----------------------------------------------------------------------------
create function public.waitlist_status(p_occurrence_id uuid)
returns table (waiting integer, my_position integer, offered_at timestamptz, free integer)
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*)::integer from public.waitlist w where w.occurrence_id = p_occurrence_id),
         (select 1 + (select count(*)::integer from public.waitlist w
                      where w.occurrence_id = p_occurrence_id and w.position < mine.position)
          from public.waitlist mine where mine.occurrence_id = p_occurrence_id and mine.user_id = auth.uid()),
         (select mine.notified_at from public.waitlist mine where mine.occurrence_id = p_occurrence_id and mine.user_id = auth.uid()),
         public.free_spots(p_occurrence_id)
  where public.occurrence_visible(p_occurrence_id);
$$;

create function public.join_waitlist(p_occurrence_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  occ  record;
  pos  integer;
begin
  if auth.uid() is null then
    raise exception 'Log in to join the waitlist.' using errcode = '42501';
  end if;
  select o.id, o.status, o.starts_at, o.ends_at, e.status as event_status, e.visibility, e.women_only
    into occ
  from public.event_occurrences o join public.events e on e.id = o.event_id
  where o.id = p_occurrence_id
  for update of o;
  if not found or occ.event_status <> 'published' or occ.visibility not in ('public', 'unlisted')
     or not public.occurrence_visible(p_occurrence_id) then
    raise exception 'This event isn''t open for booking.' using errcode = '22023';
  end if;
  if occ.status <> 'scheduled' or coalesce(occ.ends_at, occ.starts_at + interval '2 hours') <= now() then
    raise exception 'This date isn''t on any more.' using errcode = '22023';
  end if;
  if exists (select 1 from public.bookings b where b.occurrence_id = p_occurrence_id and b.user_id = auth.uid()
             and b.status in ('confirmed', 'checked_in')) then
    raise exception 'You already have tickets for this date.' using errcode = '22023';
  end if;
  select w.position into pos from public.waitlist w where w.occurrence_id = p_occurrence_id and w.user_id = auth.uid();
  if found then
    return pos;
  end if;
  if public.free_spots(p_occurrence_id) > 0 then
    raise exception 'There are still spots. Book now.' using errcode = '22023';
  end if;
  -- Not full, just not on sale yet: no waitlist (it would jump the queue when the sale opens).
  if not exists (select 1 from public.ticket_tiers t
                 where t.occurrence_id = p_occurrence_id
                   and (t.sale_starts_at is null or t.sale_starts_at <= now())
                   and (t.sale_ends_at is null or t.sale_ends_at > now()))
     and not exists (select 1 from public.event_occurrences o
                     where o.id = p_occurrence_id and o.capacity is not null and o.seats_taken >= o.capacity) then
    raise exception 'Tickets aren''t on sale right now.' using errcode = '22023';
  end if;
  select coalesce(max(w.position), 0) + 1 into pos from public.waitlist w where w.occurrence_id = p_occurrence_id;
  insert into public.waitlist (occurrence_id, user_id, position) values (p_occurrence_id, auth.uid(), pos);
  return pos;
end;
$$;

create function public.leave_waitlist(p_occurrence_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.waitlist w where w.occurrence_id = p_occurrence_id and w.user_id = auth.uid();
$$;

-- Your waitlists, for the Tickets tab.
create function public.my_waitlist()
returns table (occurrence_id uuid, event_slug text, event_title text, poster_url text, category text, club_name text,
               starts_at timestamptz, my_position integer, offered_at timestamptz, free integer)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, e.slug, e.title, e.poster_url, e.category, c.name, o.starts_at,
         (select 1 + count(*)::integer from public.waitlist x where x.occurrence_id = w.occurrence_id and x.position < w.position),
         w.notified_at, public.free_spots(o.id)
  from public.waitlist w
  join public.event_occurrences o on o.id = w.occurrence_id
  join public.events e on e.id = o.event_id
  join public.clubs c on c.id = e.club_id
  where w.user_id = auth.uid() and o.status = 'scheduled' and coalesce(o.ends_at, o.starts_at + interval '2 hours') > now()
  order by o.starts_at;
$$;

-- Spots are free and people are waiting: tell the next ones in line, as many as there are spots
-- (minus offers made in the last 2 hours that weren't used yet). Booking stays first come, first served.
create function public.offer_waitlist(p_occurrence_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  occ          record;
  free         integer;
  outstanding  integer;
  w            record;
  n            integer := 0;
begin
  select o.id, o.status, o.starts_at, o.ends_at, e.status as event_status, e.title, e.slug, e.poster_url
    into occ
  from public.event_occurrences o join public.events e on e.id = o.event_id
  where o.id = p_occurrence_id;
  if not found or occ.status <> 'scheduled' or occ.event_status <> 'published'
     or coalesce(occ.ends_at, occ.starts_at + interval '2 hours') <= now() then
    return 0;
  end if;
  free := public.free_spots(p_occurrence_id);
  if free <= 0 then
    return 0;
  end if;
  select count(*) into outstanding from public.waitlist x
  where x.occurrence_id = p_occurrence_id and x.notified_at > now() - interval '2 hours';
  for w in
    select x.id, x.user_id from public.waitlist x
    where x.occurrence_id = p_occurrence_id and x.notified_at is null
    order by x.position
    limit greatest(least(free, 20) - outstanding, 0)
    for update skip locked
  loop
    update public.waitlist x set notified_at = now() where x.id = w.id;
    insert into public.notifications (user_id, type, target_type, target_id, data)
    values (w.user_id, 'waitlist_open', 'occurrence', p_occurrence_id,
            jsonb_build_object('event', occ.title, 'slug', occ.slug, 'starts_at', occ.starts_at, 'poster_url', occ.poster_url));
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Seats freed (a hold ran out, a refund, a cancelled RSVP) or capacity raised. Deferred to the end of
-- the transaction, so a hold that is replaced by a new one in the same step doesn't count.
create function public.seats_changed_offer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'ticket_tiers' then
    perform public.offer_waitlist(new.occurrence_id);
  else
    perform public.offer_waitlist(new.id);
  end if;
  return null;
end;
$$;

create constraint trigger occurrence_seats_freed
  after update of seats_taken, capacity on public.event_occurrences
  deferrable initially deferred
  for each row
  when (new.seats_taken < old.seats_taken or new.capacity is distinct from old.capacity)
  execute function public.seats_changed_offer();

create constraint trigger tier_seats_freed
  after update of sold, quantity on public.ticket_tiers
  deferrable initially deferred
  for each row
  when (new.sold < old.sold or new.quantity is distinct from old.quantity)
  execute function public.seats_changed_offer();

-- -----------------------------------------------------------------------------
-- The timer: reminders, waitlist offers, auto stories, clean-up
-- -----------------------------------------------------------------------------
-- Reminders (P35): the day before (20–28 hours ahead) and about 2 hours before (60–150 minutes).
-- Bookings made in the last hour (day) or 30 minutes (soon) are skipped: the person just booked.
create function public.send_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  day_count  integer;
  soon_count integer;
begin
  with due as (
    update public.bookings b
    set reminded_day_at = now()
    from public.event_occurrences o
    where o.id = b.occurrence_id and b.status = 'confirmed' and b.reminded_day_at is null and o.status = 'scheduled'
      and o.starts_at > now() + interval '20 hours' and o.starts_at <= now() + interval '28 hours'
      and coalesce(b.confirmed_at, b.created_at) < now() - interval '1 hour'
    returning b.id, b.user_id, b.occurrence_id
  ), sent as (
    insert into public.notifications (user_id, type, target_type, target_id, data)
    select d.user_id, 'reminder_day', 'booking', d.id,
           jsonb_strip_nulls(jsonb_build_object('event', e.title, 'slug', e.slug, 'starts_at', o.starts_at,
                                                'venue', v.name, 'poster_url', e.poster_url))
    from due d
    join public.event_occurrences o on o.id = d.occurrence_id
    join public.events e on e.id = o.event_id
    left join public.venues v on v.id = e.venue_id
    returning 1
  )
  select count(*) into day_count from sent;

  with due as (
    update public.bookings b
    set reminded_soon_at = now()
    from public.event_occurrences o
    where o.id = b.occurrence_id and b.status = 'confirmed' and b.reminded_soon_at is null and o.status = 'scheduled'
      and o.starts_at > now() + interval '60 minutes' and o.starts_at <= now() + interval '150 minutes'
      and coalesce(b.confirmed_at, b.created_at) < now() - interval '30 minutes'
    returning b.id, b.user_id, b.occurrence_id
  ), sent as (
    insert into public.notifications (user_id, type, target_type, target_id, data)
    select d.user_id, 'reminder_soon', 'booking', d.id,
           jsonb_strip_nulls(jsonb_build_object('event', e.title, 'slug', e.slug, 'starts_at', o.starts_at,
                                                'venue', v.name, 'poster_url', e.poster_url))
    from due d
    join public.event_occurrences o on o.id = d.occurrence_id
    join public.events e on e.id = o.event_id
    left join public.venues v on v.id = e.venue_id
    returning 1
  )
  select count(*) into soon_count from sent;
  return day_count + soon_count;
end;
$$;

-- Waiting people on dates with free spots (offers older than 2 hours have run out).
create function public.offer_waitlists()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  occ uuid;
  n   integer := 0;
begin
  for occ in select distinct w.occurrence_id from public.waitlist w where w.notified_at is null loop
    n := n + public.offer_waitlist(occ);
  end loop;
  return n;
end;
$$;

-- "Today" (from 8 AM India time, for dates later that day) and "Last few spots" (within 7 days, at
-- most max(3, 10%) of the capacity left) club stories, once per date each (P37).
create function public.auto_stories()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today_count integer;
  spots_count integer;
begin
  with made as (
    insert into public.stories (author_type, author_id, kind, event_id, template, moderation_status, created_by, expires_at)
    select 'club', e.club_id, 'event_auto', e.id, jsonb_build_object('kicker', 'Today', 'occurrence', o.id),
           'approved', null, least(o.starts_at + interval '2 hours', now() + interval '24 hours')
    from public.event_occurrences o
    join public.events e on e.id = o.event_id
    join public.clubs c on c.id = e.club_id
    where extract(hour from (now() at time zone 'Asia/Kolkata')) >= 8
      and (o.starts_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
      and o.starts_at > now() and o.status = 'scheduled'
      and e.status = 'published' and e.visibility = 'public' and c.review_status = 'approved'
      and not exists (select 1 from public.stories s
                      where s.template ->> 'occurrence' = o.id::text and s.template ->> 'kicker' = 'Today')
    returning 1
  )
  select count(*) into today_count from made;

  with made as (
    insert into public.stories (author_type, author_id, kind, event_id, template, moderation_status, created_by)
    select 'club', e.club_id, 'event_auto', e.id, jsonb_build_object('kicker', 'Last few spots', 'occurrence', o.id),
           'approved', null
    from public.event_occurrences o
    join public.events e on e.id = o.event_id
    join public.clubs c on c.id = e.club_id
    where o.capacity is not null and o.capacity >= 10
      and o.capacity - o.seats_taken > 0
      and o.capacity - o.seats_taken <= greatest(3, ceil(o.capacity * 0.1))
      and o.starts_at > now() and o.starts_at <= now() + interval '7 days' and o.status = 'scheduled'
      and e.status = 'published' and e.visibility = 'public' and c.review_status = 'approved'
      and not exists (select 1 from public.stories s
                      where s.template ->> 'occurrence' = o.id::text and s.template ->> 'kicker' = 'Last few spots')
    returning 1
  )
  select count(*) into spots_count from made;
  return today_count + spots_count;
end;
$$;

-- Every 10 minutes.
create function public.run_scheduled()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.send_reminders();
  perform public.offer_waitlists();
  perform public.auto_stories();
end;
$$;

-- Every night: Activity keeps 90 days; tokens unused for 6 months go.
create function public.cleanup_old()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notifications n where n.created_at < now() - interval '90 days';
  delete from public.push_tokens t where t.updated_at < now() - interval '180 days';
$$;

select cron.schedule('nikl-push', '* * * * *', 'select public.kick_push();');
select cron.schedule('nikl-scheduled', '*/10 * * * *', 'select public.run_scheduled();');
select cron.schedule('nikl-cleanup', '30 21 * * *', 'select public.cleanup_old();');

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
revoke execute on function public.free_spots(uuid) from public, anon, authenticated;
revoke execute on function public.notification_text(text, jsonb, public.author_type, uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.notification_push_rules() from public, anon, authenticated;
revoke execute on function public.follow_notify() from public, anon, authenticated;
revoke execute on function public.like_notify() from public, anon, authenticated;
revoke execute on function public.event_published_notify() from public, anon, authenticated;
revoke execute on function public.booking_confirmed_effects() from public, anon, authenticated;
revoke execute on function public.seats_changed_offer() from public, anon, authenticated;
revoke execute on function public.offer_waitlist(uuid) from public, anon, authenticated;
revoke execute on function public.offer_waitlists() from public, anon, authenticated;
revoke execute on function public.send_reminders() from public, anon, authenticated;
revoke execute on function public.auto_stories() from public, anon, authenticated;
revoke execute on function public.run_scheduled() from public, anon, authenticated;
revoke execute on function public.cleanup_old() from public, anon, authenticated;
revoke execute on function public.kick_push() from public, anon, authenticated;
revoke execute on function public.claim_pushes(integer) from public, anon, authenticated;
revoke execute on function public.push_result(uuid, boolean, text, text[]) from public, anon, authenticated;
grant execute on function public.claim_pushes(integer) to service_role;
grant execute on function public.push_result(uuid, boolean, text, text[]) to service_role;

revoke execute on function public.my_activity(timestamptz, integer) from public, anon;
revoke execute on function public.unread_activity_count() from public, anon;
revoke execute on function public.mark_activity_read(uuid[]) from public, anon;
revoke execute on function public.my_notification_settings() from public, anon;
revoke execute on function public.set_notification_settings(jsonb, boolean) from public, anon;
revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
revoke execute on function public.join_waitlist(uuid) from public, anon;
revoke execute on function public.leave_waitlist(uuid) from public, anon;
revoke execute on function public.my_waitlist() from public, anon;
revoke execute on function public.waitlist_status(uuid) from public;
grant execute on function public.my_activity(timestamptz, integer) to authenticated;
grant execute on function public.unread_activity_count() to authenticated;
grant execute on function public.mark_activity_read(uuid[]) to authenticated;
grant execute on function public.my_notification_settings() to authenticated;
grant execute on function public.set_notification_settings(jsonb, boolean) to authenticated;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
grant execute on function public.join_waitlist(uuid) to authenticated;
grant execute on function public.leave_waitlist(uuid) to authenticated;
grant execute on function public.my_waitlist() to authenticated;
grant execute on function public.waitlist_status(uuid) to anon, authenticated;
