-- =============================================================================
-- Week 7: check-in, refunds and the money summary
-- (DEV_PLAN week 7; DECISIONS.md P29–P32, T16 revised, T32)
--
-- * Tickets remember their ticket type. A ticket's QR code holds "NIKL:<date id>:<code>". Door staff
--   scan it with the app, which keeps a copy of the guest list so scanning works offline too (T16 revised).
-- * check_in(): the first scan wins; a second scan says when and by whom. undo_check_in() for mistakes.
-- * Refunds are always in full, booking fee included (P30): the club refunds a booking; cancelling a
--   date refunds everyone automatically; people cancel free RSVPs themselves. The "payments" server
--   function sends queued refunds to Razorpay (claim_refunds / refund_result); the apps never can.
-- * club_money(): what each date earned for the club and when it can be paid out (end + 24 hours, P31).
-- * Team: owners and admins add door staff by username (P32).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.tickets
  add column tier_id            uuid references public.ticket_tiers (id) on delete set null,
  add column checked_in_device  text check (char_length(checked_in_device) <= 60);

-- Older tickets: fill in the ticket type where the booking had only one.
update public.tickets tk
set tier_id = bi.tier_id
from public.booking_items bi
where bi.booking_id = tk.booking_id
  and (select count(*) from public.booking_items x where x.booking_id = tk.booking_id) = 1;

alter table public.bookings
  add column cancelled_at   timestamptz,
  add column cancel_reason  text check (char_length(cancel_reason) <= 300);

alter table public.refunds
  add column requested_by  uuid references public.profiles (id) on delete set null,
  add column sent_at       timestamptz,
  add column attempts      smallint not null default 0,
  add column last_error    text,
  add column processed_at  timestamptz;

-- Refunds are always in full, so a second live refund for the same payment would pay out twice.
create unique index refunds_one_live_per_payment on public.refunds (payment_id) where status in ('pending', 'processed');
create index refunds_pending_idx on public.refunds (created_at) where status = 'pending';

-- -----------------------------------------------------------------------------
-- Tickets now carry their ticket type
-- -----------------------------------------------------------------------------
create or replace function public.confirm_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b    record;
  item record;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if b.status in ('confirmed', 'checked_in') then
    return;
  end if;
  update public.bookings
  set status = 'confirmed', confirmed_at = now(), hold_expires_at = null
  where id = p_booking_id;
  for item in
    select bi.tier_id, bi.qty, t.seats_per_ticket
    from public.booking_items bi join public.ticket_tiers t on t.id = bi.tier_id
    where bi.booking_id = p_booking_id
  loop
    insert into public.tickets (booking_id, user_id, occurrence_id, code, admits, tier_id)
    select b.id, b.user_id, b.occurrence_id, public.ticket_code(), item.seats_per_ticket, item.tier_id
    from generate_series(1, item.qty);
  end loop;
  if b.promo_code_id is not null then
    update public.promo_codes set used = used + 1 where id = b.promo_code_id;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cancelling and refunding
-- -----------------------------------------------------------------------------
-- Cancels a confirmed booking: tickets void, seats and the promo code use given back, and a full
-- refund queued for every captured payment. Internal: the callers check who may do this.
create function public.void_booking(p_booking_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  b          record;
  new_status public.booking_status;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.status not in ('confirmed', 'checked_in') then
    return coalesce(b.status::text, 'unknown');
  end if;

  update public.ticket_tiers t
  set sold = greatest(t.sold - bi.qty, 0)
  from public.booking_items bi
  where bi.booking_id = b.id and t.id = bi.tier_id;
  update public.event_occurrences o
  set seats_taken = greatest(o.seats_taken - (
        select coalesce(sum(bi.qty * t.seats_per_ticket), 0)
        from public.booking_items bi join public.ticket_tiers t on t.id = bi.tier_id
        where bi.booking_id = b.id), 0)
  where o.id = b.occurrence_id;
  update public.tickets set status = 'void' where booking_id = b.id and status <> 'void';
  if b.promo_code_id is not null then
    update public.promo_codes set used = greatest(used - 1, 0) where id = b.promo_code_id;
  end if;

  insert into public.refunds (payment_id, amount_paise, reason, requested_by, status)
  select p.id, p.amount_paise, left(p_reason, 300), auth.uid(), 'pending'
  from public.payments p
  where p.booking_id = b.id and p.status = 'captured'
  on conflict do nothing;

  new_status := case when b.total_paise > 0 then 'refunded' else 'cancelled' end;
  update public.bookings
  set status = new_status, cancelled_at = now(), cancel_reason = left(p_reason, 300)
  where id = b.id;
  return new_status::text;
end;
$$;

-- People cancel their own free RSVP (P30). Paid bookings are refunded by the club.
create function public.cancel_rsvp(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  select bk.status, bk.total_paise, o.starts_at
    into b
  from public.bookings bk join public.event_occurrences o on o.id = bk.occurrence_id
  where bk.id = p_booking_id and bk.user_id = auth.uid()
  for update of bk;
  if not found then
    raise exception 'That booking isn''t yours.' using errcode = '42501';
  end if;
  if b.status <> 'confirmed' then
    raise exception 'This booking can''t be cancelled any more.' using errcode = '22023';
  end if;
  if b.total_paise > 0 then
    raise exception 'Paid bookings can only be refunded by the club.' using errcode = '22023';
  end if;
  if b.starts_at <= now() then
    raise exception 'This event has already started.' using errcode = '22023';
  end if;
  perform public.void_booking(p_booking_id, 'Cancelled by the guest');
end;
$$;

-- The club's owners and admins (or a Nikl admin) refund one booking in full, booking fee included.
create function public.refund_booking(p_booking_id uuid, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  b      record;
  result text;
  why    text := left(coalesce(nullif(btrim(p_reason), ''), 'Refunded by the club'), 300);
begin
  select bk.id, bk.status, bk.user_id, bk.total_paise, e.club_id, e.title
    into b
  from public.bookings bk
  join public.event_occurrences o on o.id = bk.occurrence_id
  join public.events e on e.id = o.event_id
  where bk.id = p_booking_id
  for update of bk;
  if not found or not (public.is_club_admin(b.club_id) or public.is_platform_admin()) then
    raise exception 'Only the club''s owners and admins can refund bookings.' using errcode = '42501';
  end if;
  if b.status = 'checked_in' and not public.is_platform_admin() then
    raise exception 'This guest has already checked in, so the booking can''t be refunded here.' using errcode = '22023';
  end if;
  if b.status not in ('confirmed', 'checked_in') then
    raise exception 'This booking isn''t active any more.' using errcode = '22023';
  end if;

  result := public.void_booking(b.id, why);

  insert into public.notifications (user_id, type, target_type, target_id, data)
  values (b.user_id, case when result = 'refunded' then 'booking_refunded' else 'booking_cancelled' end, 'booking', b.id,
          jsonb_build_object('event', b.title, 'amount_paise', b.total_paise, 'reason', why));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (auth.uid(), 'booking.refund', 'booking', b.id::text,
          jsonb_build_object('status', b.status), jsonb_build_object('status', result, 'reason', why));
  return result;
end;
$$;

-- A date that hasn't started is cancelled: every booking is refunded (or the RSVP cancelled) and
-- unpaid holds are released. A payment that lands later is refunded by payment_captured().
create function public.occurrence_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  b      record;
  result text;
  title  text;
begin
  if new.status <> 'cancelled' or old.status = 'cancelled' or new.starts_at <= now() then
    return new;
  end if;
  select e.title into title from public.events e where e.id = new.event_id;
  for b in
    select bk.id, bk.status, bk.user_id, bk.total_paise
    from public.bookings bk
    where bk.occurrence_id = new.id
      and bk.status in ('held', 'payment_pending', 'failed', 'confirmed', 'checked_in')
    order by bk.created_at
    for update
  loop
    if b.status in ('held', 'payment_pending', 'failed') then
      perform public.release_booking(b.id, 'expired');
    else
      result := public.void_booking(b.id, 'The event was cancelled');
      insert into public.notifications (user_id, type, target_type, target_id, data)
      values (b.user_id, 'event_cancelled', 'booking', b.id,
              jsonb_build_object('event', title, 'starts_at', new.starts_at,
                                 'refund_paise', case when result = 'refunded' then b.total_paise else 0 end));
    end if;
  end loop;
  return new;
end;
$$;

create trigger occurrence_cancelled
  after update of status on public.event_occurrences
  for each row execute function public.occurrence_cancelled();

-- Cancelling a whole event cancels its dates that haven't started (which refunds their bookings).
create function public.event_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.event_occurrences
    set status = 'cancelled'
    where event_id = new.id and status = 'scheduled' and starts_at > now();
  end if;
  return new;
end;
$$;

create trigger event_cancelled
  after update of status on public.events
  for each row execute function public.event_cancelled();

-- Payments that land after a date was cancelled (or for a cancelled booking) are refunded, never seated.
create or replace function public.payment_captured(
  p_order_id    text,
  p_payment_id  text,
  p_method      text,
  p_amount      integer,
  p_raw         jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay          record;
  b            record;
  tiers_ok     boolean;
  seats_needed integer;
  room_ok      boolean;
  item         record;
begin
  select * into pay from public.payments where provider_order_id = p_order_id for update;
  if not found then
    raise exception 'Unknown order %', p_order_id using errcode = '22023';
  end if;
  if p_amount is distinct from pay.amount_paise then
    raise exception 'Amount mismatch for order %', p_order_id using errcode = '22023';
  end if;
  select * into b from public.bookings where id = pay.booking_id for update;
  if pay.status = 'captured' then
    return b.status::text;
  end if;
  update public.payments
  set status = 'captured', provider_payment_id = coalesce(p_payment_id, provider_payment_id), method = coalesce(p_method, method),
      raw_webhook = coalesce(p_raw, raw_webhook)
  where id = pay.id;

  if b.status in ('held', 'payment_pending', 'failed') then
    update public.bookings set status = 'paid' where id = b.id;
    perform public.confirm_booking(b.id);
    return 'confirmed';
  end if;

  if b.status = 'expired' then
    -- Paid after the hold ran out: take the seats again if they're still free, else queue a refund.
    perform 1 from public.event_occurrences o where o.id = b.occurrence_id for update;
    perform 1 from public.ticket_tiers t where t.occurrence_id = b.occurrence_id for update;
    select coalesce(bool_and(t.quantity is null or t.sold + bi.qty <= t.quantity), true),
           coalesce(sum(bi.qty * t.seats_per_ticket), 0)::integer
      into tiers_ok, seats_needed
    from public.booking_items bi join public.ticket_tiers t on t.id = bi.tier_id
    where bi.booking_id = b.id;
    select o.status = 'scheduled' and (o.capacity is null or o.seats_taken + seats_needed <= o.capacity) into room_ok
    from public.event_occurrences o where o.id = b.occurrence_id;
    if tiers_ok and room_ok then
      for item in select bi.tier_id, bi.qty, t.seats_per_ticket from public.booking_items bi
                  join public.ticket_tiers t on t.id = bi.tier_id where bi.booking_id = b.id loop
        update public.ticket_tiers set sold = sold + item.qty where id = item.tier_id;
        update public.event_occurrences set seats_taken = seats_taken + item.qty * item.seats_per_ticket where id = b.occurrence_id;
      end loop;
      update public.bookings set status = 'late_paid' where id = b.id;
      perform public.confirm_booking(b.id);
      return 'confirmed';
    end if;
    update public.bookings set status = 'late_paid' where id = b.id;
    insert into public.refunds (payment_id, amount_paise, reason, status)
    values (pay.id, pay.amount_paise, 'Paid after the hold expired; the seats were gone or the date was cancelled', 'pending')
    on conflict do nothing;
    return 'refund_pending';
  end if;

  if b.status in ('cancelled', 'refunded') then
    -- Paid for a booking that was already cancelled: give the money back.
    insert into public.refunds (payment_id, amount_paise, reason, status)
    values (pay.id, pay.amount_paise, 'Paid for a booking that was already cancelled', 'pending')
    on conflict do nothing;
    return 'refund_pending';
  end if;
  return b.status::text;
end;
$$;

-- -----------------------------------------------------------------------------
-- Check-in (door staff: owners, admins and check-in members of the club)
-- -----------------------------------------------------------------------------
-- Everyone with a ticket for one date. The app keeps a copy for offline scanning; the website shows it
-- as the guest list. Amounts only for owners and admins.
create function public.guest_list(p_occurrence_id uuid)
returns table (
  ticket_id           uuid,
  ticket_code         text,
  admits              smallint,
  ticket_status       text,
  tier_name           text,
  checked_in_at       timestamptz,
  checked_in_by_name  text,
  booking_id          uuid,
  booking_status      text,
  guest_id            uuid,
  guest_name          text,
  guest_username      text,
  total_paise         integer,
  booked_at           timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  money_ok boolean := public.can_manage_occurrence(p_occurrence_id);
begin
  if not public.can_staff_occurrence(p_occurrence_id) then
    raise exception 'Only the club''s team can see the guest list.' using errcode = '42501';
  end if;
  return query
  select t.id, t.code, t.admits, t.status::text, tt.name, t.checked_in_at, coalesce(sp.name, sp.username),
         b.id, b.status::text, p.id, coalesce(p.name, p.username), p.username,
         case when money_ok then b.total_paise end,
         coalesce(b.confirmed_at, b.created_at)
  from public.tickets t
  join public.bookings b on b.id = t.booking_id
  join public.profiles p on p.id = t.user_id
  left join public.ticket_tiers tt on tt.id = t.tier_id
  left join public.profiles sp on sp.id = t.checked_in_by
  where t.occurrence_id = p_occurrence_id
  order by lower(coalesce(p.name, p.username, '')), b.id, t.created_at;
end;
$$;

-- Scans or typed codes. Results: ok, already (with when and who), void (refunded or cancelled),
-- wrong_date (a ticket for another date of the club's events) or not_found.
-- p_scanned_at: when an offline scan happened (kept within the last day).
create function public.check_in(
  p_occurrence_id  uuid,
  p_code           text,
  p_scanned_at     timestamptz default null,
  p_device         text default null
)
returns table (
  result              text,
  ticket_id           uuid,
  ticket_code         text,
  guest_name          text,
  admits              smallint,
  tier_name           text,
  checked_in_at       timestamptz,
  checked_in_by_name  text,
  other_starts_at     timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw     text := upper(coalesce(p_code, ''));
  wanted  text;
  tk      record;
  at_time timestamptz;
begin
  if not public.can_staff_occurrence(p_occurrence_id) then
    raise exception 'Only the club''s team can check people in.' using errcode = '42501';
  end if;

  -- A QR code holds "NIKL:<date id>:<code>"; people may also type the code, with or without "NKL-".
  if raw like 'NIKL:%' then
    raw := split_part(raw, ':', 3);
  end if;
  raw := regexp_replace(raw, '[^A-Z0-9]', '', 'g');
  if length(raw) = 9 and left(raw, 3) = 'NKL' then
    raw := substr(raw, 4);
  end if;
  wanted := 'NKL-' || raw;

  select t.id, t.occurrence_id, t.status, t.admits, t.checked_in_at, t.checked_in_by, t.booking_id,
         coalesce(p.name, p.username) as guest, tt.name as tier
    into tk
  from public.tickets t
  join public.profiles p on p.id = t.user_id
  left join public.ticket_tiers tt on tt.id = t.tier_id
  where t.code = wanted
  for update of t;

  if not found then
    result := 'not_found';
    return next;
    return;
  end if;
  if tk.occurrence_id <> p_occurrence_id then
    -- Only say it's for another date when the scanner works for that date too.
    if public.can_staff_occurrence(tk.occurrence_id) then
      result := 'wrong_date';
      ticket_code := wanted;
      guest_name := tk.guest;
      select o.starts_at into other_starts_at from public.event_occurrences o where o.id = tk.occurrence_id;
    else
      result := 'not_found';
    end if;
    return next;
    return;
  end if;

  ticket_id := tk.id;
  ticket_code := wanted;
  guest_name := tk.guest;
  admits := tk.admits;
  tier_name := tk.tier;
  if tk.status = 'void' then
    result := 'void';
    return next;
    return;
  end if;
  if tk.status = 'used' then
    result := 'already';
    checked_in_at := tk.checked_in_at;
    select coalesce(p.name, p.username) into checked_in_by_name from public.profiles p where p.id = tk.checked_in_by;
    return next;
    return;
  end if;

  at_time := least(greatest(coalesce(p_scanned_at, now()), now() - interval '1 day'), now());
  update public.tickets t
  set status = 'used', checked_in_at = at_time, checked_in_by = auth.uid(), checked_in_device = left(p_device, 60)
  where t.id = tk.id;
  update public.bookings b set status = 'checked_in' where b.id = tk.booking_id and b.status = 'confirmed';

  result := 'ok';
  checked_in_at := at_time;
  select coalesce(p.name, p.username) into checked_in_by_name from public.profiles p where p.id = auth.uid();
  return next;
end;
$$;

-- Undo a check-in made by mistake.
create function public.undo_check_in(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tk record;
begin
  select t.id, t.occurrence_id, t.status, t.booking_id into tk from public.tickets t where t.id = p_ticket_id for update;
  if not found or not public.can_staff_occurrence(tk.occurrence_id) then
    raise exception 'Only the club''s team can change check-ins.' using errcode = '42501';
  end if;
  if tk.status <> 'used' then
    return;
  end if;
  update public.tickets t
  set status = 'valid', checked_in_at = null, checked_in_by = null, checked_in_device = null
  where t.id = tk.id;
  update public.bookings b set status = 'confirmed'
  where b.id = tk.booking_id and b.status = 'checked_in'
    and not exists (select 1 from public.tickets x where x.booking_id = b.id and x.status = 'used');
end;
$$;

-- Dates the person works the door for: from 12 hours after they ended to 7 days ahead.
create function public.my_checkin_dates()
returns table (
  occurrence_id     uuid,
  event_id          uuid,
  event_title       text,
  club_id           uuid,
  club_name         text,
  starts_at         timestamptz,
  ends_at           timestamptz,
  venue_name        text,
  ticket_count      integer,
  checked_in_count  integer,
  role              text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, e.id, e.title, c.id, c.name, o.starts_at, o.ends_at, v.name,
         (select count(*)::integer from public.tickets t where t.occurrence_id = o.id and t.status <> 'void'),
         (select count(*)::integer from public.tickets t where t.occurrence_id = o.id and t.status = 'used'),
         m.role::text
  from public.club_members m
  join public.clubs c on c.id = m.club_id
  join public.events e on e.club_id = c.id
  join public.event_occurrences o on o.event_id = e.id
  left join public.venues v on v.id = e.venue_id
  where m.user_id = auth.uid() and m.status = 'active'
    and e.status = 'published' and o.status = 'scheduled'
    and o.starts_at < now() + interval '7 days'
    and coalesce(o.ends_at, o.starts_at + interval '3 hours') > now() - interval '12 hours'
  order by o.starts_at;
$$;

-- -----------------------------------------------------------------------------
-- Team: door staff (P32)
-- -----------------------------------------------------------------------------
create function public.add_club_member(p_club_id uuid, p_username text, p_role public.club_role default 'checkin')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_role public.club_role;
  who     uuid;
begin
  select m.role into my_role from public.club_members m
  where m.club_id = p_club_id and m.user_id = auth.uid() and m.status = 'active';
  if my_role is null or my_role = 'checkin' then
    raise exception 'Only the club''s owners and admins can add people.' using errcode = '42501';
  end if;
  if p_role = 'owner' then
    raise exception 'A club has one owner.' using errcode = '22023';
  end if;
  if p_role = 'admin' and my_role <> 'owner' then
    raise exception 'Only the owner can add admins.' using errcode = '42501';
  end if;
  select p.id into who from public.profiles p
  where lower(p.username) = lower(ltrim(btrim(coalesce(p_username, '')), '@'));
  if who is null then
    raise exception 'No one on Nikl has that username.' using errcode = '22023';
  end if;
  if who = auth.uid() then
    raise exception 'You''re already in the team.' using errcode = '22023';
  end if;
  if exists (select 1 from public.club_members m where m.club_id = p_club_id and m.user_id = who and m.status = 'active'
             and (m.role = 'owner' or (m.role = 'admin' and my_role <> 'owner'))) then
    raise exception 'They''re already in the team.' using errcode = '22023';
  end if;
  insert into public.club_members (club_id, user_id, role, status)
  values (p_club_id, who, p_role, 'active')
  on conflict (club_id, user_id) do update set role = excluded.role, status = 'active';
  insert into public.notifications (user_id, type, actor_type, actor_id, target_type, target_id, data)
  values (who, 'club_team', 'club', p_club_id, 'club', p_club_id, jsonb_build_object('role', p_role));
  return who;
end;
$$;

-- Owners remove anyone but themselves; admins remove door staff; anyone can leave.
create function public.remove_club_member(p_club_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_role    public.club_role;
  their_role public.club_role;
begin
  select m.role into my_role from public.club_members m
  where m.club_id = p_club_id and m.user_id = auth.uid() and m.status = 'active';
  select m.role into their_role from public.club_members m
  where m.club_id = p_club_id and m.user_id = p_user_id;
  if their_role is null then
    return;
  end if;
  if their_role = 'owner' then
    raise exception 'The owner can''t be removed.' using errcode = '22023';
  end if;
  if not (p_user_id = auth.uid()
          or my_role = 'owner'
          or (my_role = 'admin' and their_role = 'checkin')) then
    raise exception 'You can''t remove this person.' using errcode = '42501';
  end if;
  delete from public.club_members m where m.club_id = p_club_id and m.user_id = p_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Money summary for clubs (P31: each date's money is paid out 24 hours after it ends)
-- -----------------------------------------------------------------------------
create function public.club_money(p_club_id uuid)
returns table (
  occurrence_id      uuid,
  event_id           uuid,
  event_title        text,
  starts_at          timestamptz,
  ends_at            timestamptz,
  occurrence_status  text,
  bookings           integer,
  tickets            integer,
  checked_in         integer,
  sales_paise        bigint,
  fees_paise         bigint,
  refunded_paise     bigint,
  payout_state       text,
  payout_after       timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_club_admin(p_club_id) or public.is_platform_admin()) then
    raise exception 'Only the club''s owners and admins can see its money.' using errcode = '42501';
  end if;
  return query
  select o.id, e.id, e.title, o.starts_at, o.ends_at, o.status::text,
         coalesce(s.n, 0), coalesce(tk.n, 0), coalesce(tk.used, 0),
         coalesce(s.sales, 0), coalesce(s.fees, 0), coalesce(r.amount, 0),
         case
           when o.status = 'cancelled' then 'cancelled'
           when coalesce(o.ends_at, o.starts_at + interval '3 hours') > now() then 'upcoming'
           when coalesce(o.ends_at, o.starts_at + interval '3 hours') + interval '24 hours' > now() then 'holding'
           else 'ready'
         end,
         coalesce(o.ends_at, o.starts_at + interval '3 hours') + interval '24 hours'
  from public.event_occurrences o
  join public.events e on e.id = o.event_id
  left join lateral (
    select count(*)::integer as n,
           sum(b.subtotal_paise - b.discount_paise)::bigint as sales,
           sum(b.fee_paise)::bigint as fees
    from public.bookings b
    where b.occurrence_id = o.id and b.status in ('confirmed', 'checked_in')
  ) s on true
  left join lateral (
    select count(*) filter (where t.status <> 'void')::integer as n,
           count(*) filter (where t.status = 'used')::integer as used
    from public.tickets t where t.occurrence_id = o.id
  ) tk on true
  left join lateral (
    select sum(rf.amount_paise)::bigint as amount
    from public.refunds rf
    join public.payments p on p.id = rf.payment_id
    join public.bookings b on b.id = p.booking_id
    where b.occurrence_id = o.id and rf.status in ('pending', 'processed')
  ) r on true
  where e.club_id = p_club_id and e.status <> 'draft'
  order by o.starts_at desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Refunds: the admin list, and the "payments" server function's queue
-- -----------------------------------------------------------------------------
create function public.admin_refunds()
returns table (
  refund_id           uuid,
  status              text,
  amount_paise        integer,
  reason              text,
  created_at          timestamptz,
  sent_at             timestamptz,
  processed_at        timestamptz,
  attempts            smallint,
  last_error          text,
  provider            text,
  provider_refund_id  text,
  event_title         text,
  guest_username      text,
  booking_id          uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can see refunds.' using errcode = '42501';
  end if;
  return query
  select rf.id, rf.status::text, rf.amount_paise, rf.reason, rf.created_at, rf.sent_at, rf.processed_at, rf.attempts,
         rf.last_error, p.provider, rf.provider_refund_id, e.title, pr.username, b.id
  from public.refunds rf
  join public.payments p on p.id = rf.payment_id
  join public.bookings b on b.id = p.booking_id
  join public.event_occurrences o on o.id = b.occurrence_id
  join public.events e on e.id = o.event_id
  join public.profiles pr on pr.id = b.user_id
  order by (rf.status <> 'processed') desc, rf.created_at desc
  limit 200;
end;
$$;

-- A Nikl admin sends a failed refund again (after checking it in the Razorpay dashboard). It becomes a
-- new refund (a new id, so Razorpay's idempotency key is new and the old failure isn't replayed); the
-- failed one stays as history. Returns the new refund's id, or null if there was nothing to retry.
create function public.retry_refund(p_refund_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only Nikl admins can retry refunds.' using errcode = '42501';
  end if;
  insert into public.refunds (payment_id, amount_paise, reason, requested_by, status)
  select rf.payment_id, rf.amount_paise, rf.reason, auth.uid(), 'pending'
  from public.refunds rf
  where rf.id = p_refund_id and rf.status = 'failed'
  on conflict do nothing
  returning id into new_id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, after)
  values (auth.uid(), 'refund.retry', 'refund', p_refund_id::text, jsonb_build_object('new_refund', new_id));
  return new_id;
end;
$$;

-- The next refunds to send. Each is marked as sent, so two runs never send the same one; one that
-- couldn't be sent is tried again after 30 minutes, up to 5 times.
create function public.claim_refunds(p_limit integer default 20)
returns table (refund_id uuid, provider text, provider_payment_id text, amount_paise integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select rf.id
    from public.refunds rf
    where rf.status = 'pending' and rf.provider_refund_id is null and rf.attempts < 5
      and (rf.sent_at is null or rf.sent_at < now() - interval '30 minutes')
    order by rf.created_at
    limit greatest(least(coalesce(p_limit, 20), 50), 1)
    for update skip locked
  ), marked as (
    update public.refunds rf
    set sent_at = now(), attempts = rf.attempts + 1
    from picked
    where rf.id = picked.id
    returning rf.id, rf.payment_id, rf.amount_paise
  )
  select m.id, p.provider, p.provider_payment_id, m.amount_paise
  from marked m join public.payments p on p.id = m.payment_id;
end;
$$;

-- What happened to a refund: "processed" (money on its way back), "pending" (accepted, the webhook
-- will finish it), "failed" (needs a person) or "retry" (couldn't reach the provider). Webhooks find the
-- refund by the provider's refund id, or by the payment when the id wasn't saved yet.
create function public.refund_result(
  p_refund_id            uuid,
  p_provider_refund_id   text,
  p_status               text,
  p_error                text default null,
  p_provider_payment_id  text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_id uuid;
  rf       record;
  who      uuid;
  title    text;
begin
  if p_status not in ('processed', 'pending', 'failed', 'retry') then
    raise exception 'Unknown refund status %', p_status using errcode = '22023';
  end if;
  if p_refund_id is not null then
    select x.id into found_id from public.refunds x where x.id = p_refund_id;
  elsif p_provider_refund_id is not null then
    select x.id into found_id from public.refunds x where x.provider_refund_id = p_provider_refund_id;
  end if;
  if found_id is null and p_provider_payment_id is not null then
    select x.id into found_id
    from public.refunds x join public.payments p on p.id = x.payment_id
    where p.provider_payment_id = p_provider_payment_id and x.status = 'pending'
    order by x.created_at desc
    limit 1;
  end if;
  if found_id is null then
    return 'unknown';
  end if;
  select * into rf from public.refunds where id = found_id for update;
  if rf.status = 'processed' then
    return 'processed';
  end if;

  if p_status = 'retry' then
    -- After the fifth try it waits for a person (the admin refunds page).
    update public.refunds
    set last_error = left(p_error, 300),
        status = case when rf.attempts >= 5 then 'failed'::public.refund_status else 'pending'::public.refund_status end
    where id = rf.id;
    return case when rf.attempts >= 5 then 'failed' else 'pending' end;
  elsif p_status = 'pending' then
    update public.refunds
    set provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id), last_error = null
    where id = rf.id;
    return 'pending';
  elsif p_status = 'failed' then
    update public.refunds
    set status = 'failed', provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id), last_error = left(p_error, 300)
    where id = rf.id;
    return 'failed';
  end if;

  update public.refunds
  set status = 'processed', processed_at = now(), last_error = null,
      provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id)
  where id = rf.id;
  update public.payments set status = 'refunded' where id = rf.payment_id;
  select b.user_id, e.title into who, title
  from public.payments p
  join public.bookings b on b.id = p.booking_id
  join public.event_occurrences o on o.id = b.occurrence_id
  join public.events e on e.id = o.event_id
  where p.id = rf.payment_id;
  insert into public.notifications (user_id, type, target_type, target_id, data)
  values (who, 'refund_processed', 'refund', rf.id, jsonb_build_object('event', title, 'amount_paise', rf.amount_paise));
  return 'processed';
end;
$$;

-- -----------------------------------------------------------------------------
-- Your bookings: now with the date's id (for the QR code), refunds and cancellations
-- -----------------------------------------------------------------------------
drop function public.my_bookings();
create function public.my_bookings()
returns table (
  booking_id         uuid,
  status             text,
  event_id           uuid,
  event_slug         text,
  event_title        text,
  poster_url         text,
  category           text,
  club_name          text,
  occurrence_id      uuid,
  occurrence_status  text,
  starts_at          timestamptz,
  ends_at            timestamptz,
  venue_name         text,
  area               text,
  total_paise        integer,
  hold_expires_at    timestamptz,
  pay_token          text,
  items              jsonb,
  tickets            jsonb,
  refund_status      text,
  refund_paise       integer,
  cancel_reason      text,
  created_at         timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.status::text, e.id, e.slug, e.title, e.poster_url, e.category, c.name, o.id, o.status::text,
         o.starts_at, o.ends_at, v.name, coalesce(v.area, c.area), b.total_paise,
         case when b.status in ('held', 'payment_pending', 'failed') then b.hold_expires_at end,
         case when b.status in ('held', 'payment_pending', 'failed') and b.hold_expires_at > now() then b.pay_token end,
         (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'qty', bi.qty) order by t.position), '[]'::jsonb)
          from public.booking_items bi join public.ticket_tiers t on t.id = bi.tier_id where bi.booking_id = b.id),
         (select coalesce(jsonb_agg(jsonb_build_object('code', tk.code, 'admits', tk.admits, 'status', tk.status,
                                                       'tier', tt.name, 'checked_in_at', tk.checked_in_at)
                                    order by tk.created_at), '[]'::jsonb)
          from public.tickets tk left join public.ticket_tiers tt on tt.id = tk.tier_id where tk.booking_id = b.id),
         (select rf.status::text from public.refunds rf join public.payments p on p.id = rf.payment_id
          where p.booking_id = b.id order by rf.created_at desc limit 1),
         (select coalesce(sum(rf.amount_paise), 0)::integer from public.refunds rf join public.payments p on p.id = rf.payment_id
          where p.booking_id = b.id and rf.status in ('pending', 'processed')),
         b.cancel_reason,
         b.created_at
  from public.bookings b
  join public.event_occurrences o on o.id = b.occurrence_id
  join public.events e on e.id = o.event_id
  join public.clubs c on c.id = e.club_id
  left join public.venues v on v.id = e.venue_id
  where b.user_id = auth.uid()
    and (b.status not in ('held', 'payment_pending', 'failed', 'expired')
         or (b.status in ('held', 'payment_pending', 'failed') and b.hold_expires_at > now()))
  order by o.starts_at;
$$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
revoke execute on function public.void_booking(uuid, text) from public, anon, authenticated;
revoke execute on function public.occurrence_cancelled() from public, anon, authenticated;
revoke execute on function public.event_cancelled() from public, anon, authenticated;
revoke execute on function public.claim_refunds(integer) from public, anon, authenticated;
revoke execute on function public.refund_result(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_refunds(integer) to service_role;
grant execute on function public.refund_result(uuid, text, text, text, text) to service_role;

revoke execute on function public.cancel_rsvp(uuid) from public, anon;
revoke execute on function public.refund_booking(uuid, text) from public, anon;
revoke execute on function public.guest_list(uuid) from public, anon;
revoke execute on function public.check_in(uuid, text, timestamptz, text) from public, anon;
revoke execute on function public.undo_check_in(uuid) from public, anon;
revoke execute on function public.my_checkin_dates() from public, anon;
revoke execute on function public.add_club_member(uuid, text, public.club_role) from public, anon;
revoke execute on function public.remove_club_member(uuid, uuid) from public, anon;
revoke execute on function public.club_money(uuid) from public, anon;
revoke execute on function public.admin_refunds() from public, anon;
revoke execute on function public.retry_refund(uuid) from public, anon;
revoke execute on function public.my_bookings() from public, anon;
grant execute on function public.cancel_rsvp(uuid) to authenticated;
grant execute on function public.refund_booking(uuid, text) to authenticated;
grant execute on function public.guest_list(uuid) to authenticated;
grant execute on function public.check_in(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.undo_check_in(uuid) to authenticated;
grant execute on function public.my_checkin_dates() to authenticated;
grant execute on function public.add_club_member(uuid, text, public.club_role) to authenticated;
grant execute on function public.remove_club_member(uuid, uuid) to authenticated;
grant execute on function public.club_money(uuid) to authenticated;
grant execute on function public.admin_refunds() to authenticated;
grant execute on function public.retry_refund(uuid) to authenticated;
grant execute on function public.my_bookings() to authenticated;
