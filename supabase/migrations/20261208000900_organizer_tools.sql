-- Organizer tools (founder, 8 Dec 2026; D23): change a date's time, spots and ticket prices;
-- message everyone booked on a date; see a date's waitlist; copy an event; club insights; and limits
-- on event tags. Organizers of the event's club only (is_club_admin).

-- -----------------------------------------------------------------------------
-- Tags: up to 6, each 1 to 24 characters
-- -----------------------------------------------------------------------------
create function public.tags_ok(p_tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_tags), 0) <= 6
     and not exists (select 1 from unnest(coalesce(p_tags, '{}')) t where char_length(btrim(t)) not between 1 and 24);
$$;
alter table public.events add constraint events_tags_ok check (public.tags_ok(tags));

-- -----------------------------------------------------------------------------
-- Change a date: time, spots and its ticket types
-- -----------------------------------------------------------------------------
-- p_tiers: [{ "id"?: uuid, "name", "price_paise", "quantity"? }]. Listed ones are kept (with new
-- names, prices and amounts), new ones (no id) are added, and ones left out are removed if nothing
-- was sold. Spots and amounts can't go below what's already booked. Moving the time tells everyone
-- booked ("Time changed") and their reminders are sent again for the new time.
create function public.update_event_date(p_occurrence_id uuid, p_starts_at timestamptz, p_ends_at timestamptz default null,
                                         p_capacity integer default null, p_tiers jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o     public.event_occurrences;
  ev    public.events;
  moved boolean;
  t     jsonb;
  keep  uuid[] := '{}';
  pos   smallint := 0;
  tier  public.ticket_tiers;
  tid   uuid;
begin
  select * into o from public.event_occurrences x where x.id = p_occurrence_id;
  if not found then
    raise exception 'That date is gone.' using errcode = '22023';
  end if;
  select * into ev from public.events e where e.id = o.event_id;
  if not public.is_club_admin(ev.club_id) then
    raise exception 'Only the club’s organizers can change dates.' using errcode = '42501';
  end if;
  if o.status <> 'scheduled' then
    raise exception 'This date is cancelled. Bring it back first.' using errcode = '22023';
  end if;
  if o.starts_at <= now() then
    raise exception 'This date has started, so it can’t be changed.' using errcode = '22023';
  end if;
  if p_starts_at is null or p_starts_at < now() then
    raise exception 'Pick a date and time in the future.' using errcode = '22023';
  end if;
  if p_ends_at is not null and p_ends_at <= p_starts_at then
    raise exception 'The date has to end after it starts.' using errcode = '22023';
  end if;
  if p_capacity is not null and p_capacity < greatest(o.seats_taken, 1) then
    raise exception 'Spots can’t go below the % already booked.', o.seats_taken using errcode = '22023';
  end if;
  if exists (select 1 from public.event_occurrences x
             where x.event_id = o.event_id and x.id <> o.id and x.status = 'scheduled' and x.starts_at = p_starts_at) then
    raise exception 'There’s already a date at that time.' using errcode = '22023';
  end if;
  moved := o.starts_at <> p_starts_at or o.ends_at is distinct from p_ends_at;

  update public.event_occurrences set starts_at = p_starts_at, ends_at = p_ends_at, capacity = p_capacity where id = o.id;

  if p_tiers is not null then
    if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) > 6 then
      raise exception 'Add up to 6 ticket types.' using errcode = '22023';
    end if;
    for t in select value from jsonb_array_elements(p_tiers) loop
      if nullif(btrim(t ->> 'name'), '') is null then
        raise exception 'Every ticket type needs a name.' using errcode = '22023';
      end if;
      if coalesce((t ->> 'price_paise')::integer, 0) < 0 then
        raise exception 'Prices can’t be negative.' using errcode = '22023';
      end if;
      tid := nullif(t ->> 'id', '')::uuid;
      if tid is not null then
        select * into tier from public.ticket_tiers x where x.id = tid and x.occurrence_id = o.id;
        if not found then
          raise exception 'That ticket type isn’t on this date.' using errcode = '22023';
        end if;
        if nullif(t ->> 'quantity', '')::integer is not null and (t ->> 'quantity')::integer < tier.sold then
          raise exception '% has % sold, so it can’t be fewer than that.', tier.name, tier.sold using errcode = '22023';
        end if;
        update public.ticket_tiers
        set name = btrim(t ->> 'name'), price_paise = coalesce((t ->> 'price_paise')::integer, 0),
            quantity = nullif(t ->> 'quantity', '')::integer, position = pos
        where id = tid;
        keep := keep || tid;
      else
        insert into public.ticket_tiers (occurrence_id, name, price_paise, quantity, position)
        values (o.id, btrim(t ->> 'name'), coalesce((t ->> 'price_paise')::integer, 0), nullif(t ->> 'quantity', '')::integer, pos)
        returning id into tid;
        keep := keep || tid;
      end if;
      pos := pos + 1;
    end loop;
    if exists (select 1 from public.ticket_tiers x where x.occurrence_id = o.id and x.id <> all(keep) and x.sold > 0) then
      raise exception 'A ticket type with sales can’t be removed. Set its amount to what’s sold instead.' using errcode = '22023';
    end if;
    delete from public.ticket_tiers x where x.occurrence_id = o.id and x.id <> all(keep);
  end if;

  if moved then
    -- Reminders go out again for the new time.
    update public.bookings set reminded_day_at = null, reminded_soon_at = null
    where occurrence_id = o.id and status in ('confirmed', 'checked_in');
    insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
    select distinct b.user_id, 'date_changed', 'club'::public.author_type, ev.club_id, 'occurrence', o.id,
           jsonb_build_object('event', ev.title, 'slug', ev.slug, 'starts_at', p_starts_at, 'poster_url', ev.poster_url)
    from public.bookings b where b.occurrence_id = o.id and b.status in ('confirmed', 'checked_in');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Message everyone booked on a date
-- -----------------------------------------------------------------------------
create table public.club_messages (
  id            uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.event_occurrences (id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 500),
  recipients    integer not null default 0,
  sent_by       uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index club_messages_occurrence_idx on public.club_messages (occurrence_id, created_at desc);
alter table public.club_messages enable row level security;
revoke all on public.club_messages from anon, authenticated;

-- Sends a message to everyone with a ticket for the date (in Activity, and as a push with the
-- Reminders setting). At most 5 a day per date. Returns how many people it reached.
create function public.send_date_message(p_occurrence_id uuid, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o    public.event_occurrences;
  ev   public.events;
  body text := btrim(coalesce(p_body, ''));
  sent integer;
begin
  select * into o from public.event_occurrences x where x.id = p_occurrence_id;
  if not found then
    raise exception 'That date is gone.' using errcode = '22023';
  end if;
  select * into ev from public.events e where e.id = o.event_id;
  if not public.is_club_admin(ev.club_id) then
    raise exception 'Only the club’s organizers can message guests.' using errcode = '42501';
  end if;
  if char_length(body) = 0 then
    raise exception 'Write something first.' using errcode = '22023';
  end if;
  if char_length(body) > 500 then
    raise exception 'Keep it under 500 characters.' using errcode = '22023';
  end if;
  if coalesce(o.ends_at, o.starts_at + interval '2 hours') < now() - interval '2 days' then
    raise exception 'This date is over.' using errcode = '22023';
  end if;
  if (select count(*) from public.club_messages m where m.occurrence_id = o.id and m.created_at > now() - interval '1 day') >= 5 then
    raise exception 'That’s 5 messages today for this date. Try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
  select distinct b.user_id, 'club_message', 'club'::public.author_type, ev.club_id, 'occurrence', o.id,
         jsonb_build_object('text', body, 'event', ev.title, 'slug', ev.slug, 'starts_at', o.starts_at, 'poster_url', ev.poster_url)
  from public.bookings b where b.occurrence_id = o.id and b.status in ('confirmed', 'checked_in');
  get diagnostics sent = row_count;
  insert into public.club_messages (occurrence_id, body, recipients, sent_by) values (o.id, body, sent, auth.uid());
  return sent;
end;
$$;

-- The messages sent for a date, newest first (organizers).
create function public.date_messages(p_occurrence_id uuid)
returns table (id uuid, body text, recipients integer, sent_by_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.body, m.recipients, coalesce(p.name, p.username), m.created_at
  from public.club_messages m
  join public.event_occurrences o on o.id = m.occurrence_id
  join public.events e on e.id = o.event_id
  left join public.profiles p on p.id = m.sent_by
  where m.occurrence_id = p_occurrence_id and public.is_club_admin(e.club_id)
  order by m.created_at desc;
$$;

-- -----------------------------------------------------------------------------
-- A date's waitlist (organizers)
-- -----------------------------------------------------------------------------
create function public.waitlist_for_date(p_occurrence_id uuid)
returns table (place integer, user_id uuid, name text, username text, joined_at timestamptz, offered_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select (row_number() over (order by w.position))::integer, w.user_id, coalesce(p.name, p.username), p.username,
         w.created_at, w.notified_at
  from public.waitlist w
  join public.event_occurrences o on o.id = w.occurrence_id
  join public.events e on e.id = o.event_id
  left join public.profiles p on p.id = w.user_id
  where w.occurrence_id = p_occurrence_id and public.is_club_admin(e.club_id)
  order by w.position;
$$;

-- -----------------------------------------------------------------------------
-- Copy an event: a draft with the same details, one date a week after its latest, same tickets
-- -----------------------------------------------------------------------------
create function public.duplicate_event(p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev        public.events;
  latest    public.event_occurrences;
  new_id    uuid;
  new_slug  text;
  base_slug text;
  start_at  timestamptz;
  occ_id    uuid;
begin
  select * into ev from public.events e where e.id = p_event_id;
  if not found or not public.is_club_admin(ev.club_id) then
    raise exception 'Only the club’s organizers can copy its events.' using errcode = '42501';
  end if;
  select * into latest from public.event_occurrences o where o.event_id = p_event_id order by o.starts_at desc limit 1;
  base_slug := left(trim(both '-' from regexp_replace(lower(ev.title), '[^a-z0-9]+', '-', 'g')), 120);
  if char_length(base_slug) < 3 then
    base_slug := 'event';
  end if;
  loop
    new_slug := base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    exit when not exists (select 1 from public.events e where e.slug = new_slug);
  end loop;
  insert into public.events (club_id, title, slug, category, description, poster_url, venue_id, visibility, status,
                             tags, refund_policy, age_limit, women_only, created_by)
  values (ev.club_id, ev.title, new_slug, ev.category, ev.description, ev.poster_url, ev.venue_id, ev.visibility, 'draft',
          ev.tags, ev.refund_policy, ev.age_limit, ev.women_only, auth.uid())
  returning id into new_id;
  if latest.id is not null then
    -- A week after the latest date, moved on by whole weeks until it's in the future.
    start_at := latest.starts_at + interval '7 days';
    while start_at < now() + interval '1 hour' loop
      start_at := start_at + interval '7 days';
    end loop;
    insert into public.event_occurrences (event_id, starts_at, ends_at, capacity)
    values (new_id, start_at, start_at + (latest.ends_at - latest.starts_at), latest.capacity)
    returning id into occ_id;
    insert into public.ticket_tiers (occurrence_id, name, price_paise, quantity, seats_per_ticket, position)
    select occ_id, t.name, t.price_paise, t.quantity, t.seats_per_ticket, t.position
    from public.ticket_tiers t where t.occurrence_id = latest.id;
  end if;
  return new_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Club insights (organizers): followers over time and totals across events
-- -----------------------------------------------------------------------------
create function public.club_insights(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'Only the club’s organizers can see these numbers.' using errcode = '42501';
  end if;
  with fl as (
    select f.created_at from public.follows f where f.target_type = 'club' and f.target_id = p_club_id
  ),
  bk as (
    select b.* from public.bookings b
    join public.event_occurrences o on o.id = b.occurrence_id
    join public.events e on e.id = o.event_id
    where e.club_id = p_club_id and b.status in ('confirmed', 'checked_in')
  ),
  tk as (
    select t.* from public.tickets t
    join public.event_occurrences o on o.id = t.occurrence_id
    join public.events e on e.id = o.event_id
    where e.club_id = p_club_id and t.status <> 'void'
  ),
  weeks as (
    select generate_series(date_trunc('week', now() - interval '7 weeks'), date_trunc('week', now()), interval '1 week') as wk
  )
  select jsonb_build_object(
    'followers', (select count(*) from fl),
    'followers_7d', (select count(*) from fl where created_at > now() - interval '7 days'),
    'followers_30d', (select count(*) from fl where created_at > now() - interval '30 days'),
    'weekly_followers', (select jsonb_agg(jsonb_build_object('week', w.wk, 'new', (select count(*) from fl where fl.created_at >= w.wk and fl.created_at < w.wk + interval '1 week')) order by w.wk) from weeks w),
    'events', (select count(*) from public.events e where e.club_id = p_club_id and e.status = 'published'),
    'upcoming_dates', (select count(*) from public.event_occurrences o join public.events e on e.id = o.event_id
                       where e.club_id = p_club_id and e.status = 'published' and o.status = 'scheduled' and o.starts_at > now()),
    'bookings', (select count(*) from bk),
    'tickets', (select count(*) from tk),
    'checked_in', (select count(*) from tk where status = 'used'),
    'sales_paise', (select coalesce(sum(subtotal_paise - discount_paise), 0) from bk),
    'views_30d', (select count(*) from public.event_views v join public.events e on e.id = v.event_id
                  where e.club_id = p_club_id and v.day > (now() at time zone 'Asia/Kolkata')::date - 30),
    'top_events', (select coalesce(jsonb_agg(x order by x.bookings desc), '[]') from (
        select e.title, count(*)::integer as bookings
        from bk join public.event_occurrences o on o.id = bk.occurrence_id join public.events e on e.id = o.event_id
        group by e.id, e.title order by count(*) desc limit 3) x)
  ) into result;
  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- Activity and push know club messages and changed times
-- -----------------------------------------------------------------------------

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
    when 'club_message' then
      title := who;
      body := ev || ': ' || left(coalesce(p_data ->> 'text', ''), 160);
      path := event_path;
    when 'date_changed' then
      title := 'Time changed: ' || ev;
      body := 'It’s now ' || coalesce(at_text, 'at a new time') || '. Your ticket still works.';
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
                      'moderation', 'club_team', 'badge', 'club_message', 'date_changed') then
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
                when 'club_message' then 'reminders'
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
-- Access
-- -----------------------------------------------------------------------------
revoke execute on function public.update_event_date(uuid, timestamptz, timestamptz, integer, jsonb) from public, anon;
revoke execute on function public.send_date_message(uuid, text) from public, anon;
revoke execute on function public.date_messages(uuid) from public, anon;
revoke execute on function public.waitlist_for_date(uuid) from public, anon;
revoke execute on function public.duplicate_event(uuid) from public, anon;
revoke execute on function public.club_insights(uuid) from public, anon;
grant execute on function public.update_event_date(uuid, timestamptz, timestamptz, integer, jsonb) to authenticated;
grant execute on function public.send_date_message(uuid, text) to authenticated;
grant execute on function public.date_messages(uuid) to authenticated;
grant execute on function public.waitlist_for_date(uuid) to authenticated;
grant execute on function public.duplicate_event(uuid) to authenticated;
grant execute on function public.club_insights(uuid) to authenticated;
