-- =============================================================================
-- Founder's decisions, 29 Nov 2026 (DECISIONS.md P19 revised, P28)
-- * Follow and like lists are public again, like Instagram (counts were already public).
--   Blocks stay private, and the viewer-only helpers stay in place for blocks and friends-only posts.
-- * Women-only events: people declare they're a woman when booking; the booking remembers it.
-- =============================================================================

drop policy "people see their own follows and followers" on public.follows;
create policy "follows are public" on public.follows
  for select to anon, authenticated using (true);

drop policy "people see their own likes" on public.likes;
create policy "likes are public" on public.likes
  for select to anon, authenticated using (true);

alter table public.bookings add column women_only_declared boolean not null default false;

drop function public.hold_booking(uuid, jsonb, text, text);
create function public.hold_booking(
  p_occurrence_id    uuid,
  p_items            jsonb,
  p_promo_code       text default null,
  p_idempotency_key  text default null,
  p_women_only_ok    boolean default false
)
returns table (
  booking_id       uuid,
  status           text,
  subtotal_paise   integer,
  discount_paise   integer,
  fee_paise        integer,
  total_paise      integer,
  hold_expires_at  timestamptz,
  pay_token        text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  existing record;
  price    record;
  b_id     uuid;
  item     jsonb;
  old_id   uuid;
  key      text := p_idempotency_key;
begin
  if uid is null then
    raise exception 'Log in to book.' using errcode = '42501';
  end if;
  -- Booking needs a finished profile and the 18+ check (P11, P16).
  if not exists (
    select 1 from public.profiles p join public.profiles_private pp on pp.id = p.id
    where p.id = uid and p.username is not null and pp.dob_year is not null
      and extract(year from now())::integer - pp.dob_year >= 18
  ) then
    raise exception 'Finish setting up your profile first.' using errcode = '22023';
  end if;

  -- Same request twice (a double tap, a retry): hand back the same booking.
  if key is not null then
    select b.* into existing from public.bookings b where b.idempotency_key = key;
    if found and existing.user_id <> uid then
      key := null;   -- someone else's key: never reveal or reuse their booking
    elsif found and existing.status = 'expired' then
      key := null;   -- that attempt ran out or was cancelled; start a new one
    elsif found then
      return query select existing.id, existing.status::text, existing.subtotal_paise, existing.discount_paise,
                          existing.fee_paise, existing.total_paise, existing.hold_expires_at, existing.pay_token;
      return;
    end if;
  end if;

  -- Women-only events: the person confirms they're a woman (founder's decision, P28). Nikl doesn't
  -- collect gender, so this is a declaration, saved on the booking; the club may also check at the entry.
  if exists (select 1 from public.event_occurrences o join public.events e on e.id = o.event_id
             where o.id = p_occurrence_id and e.women_only) and not coalesce(p_women_only_ok, false) then
    raise exception 'This event is for women only. Confirm that you''re a woman to book.' using errcode = '22023';
  end if;

  -- Lock the date first, then its ticket types, so two people can't take the last seat.
  perform 1 from public.event_occurrences o where o.id = p_occurrence_id for update;
  perform 1 from public.ticket_tiers t where t.occurrence_id = p_occurrence_id for update;

  -- Free up expired holds on this date, and your own unpaid hold (a new selection replaces it).
  for old_id in
    select b.id from public.bookings b
    where b.occurrence_id = p_occurrence_id and b.status in ('held', 'payment_pending', 'failed')
      and (b.hold_expires_at < now() or b.user_id = uid)
  loop
    perform public.release_booking(old_id, 'expired');
  end loop;

  select * into price from public.price_selection(p_occurrence_id, p_items, p_promo_code, uid);

  insert into public.bookings (user_id, occurrence_id, status, subtotal_paise, discount_paise, fee_paise, total_paise,
                               promo_code_id, hold_expires_at, idempotency_key, pay_token, women_only_declared)
  values (uid, p_occurrence_id, 'held', price.subtotal_paise, price.discount_paise, price.fee_paise, price.total_paise,
          price.promo_code_id,
          case when price.total_paise > 0 then now() + interval '10 minutes' end,
          coalesce(key, gen_random_uuid()::text),
          case when price.total_paise > 0 then encode(extensions.gen_random_bytes(18), 'hex') end,
          coalesce(p_women_only_ok, false)
            and exists (select 1 from public.event_occurrences o join public.events e on e.id = o.event_id
                        where o.id = p_occurrence_id and e.women_only))
  returning id into b_id;

  for item in select * from jsonb_array_elements(p_items) loop
    insert into public.booking_items (booking_id, tier_id, qty, unit_price_paise)
    select b_id, t.id, (item ->> 'qty')::integer, t.price_paise
    from public.ticket_tiers t where t.id = (item ->> 'tier_id')::uuid;
    update public.ticket_tiers set sold = sold + (item ->> 'qty')::integer where id = (item ->> 'tier_id')::uuid;
  end loop;
  update public.event_occurrences set seats_taken = seats_taken + price.seats where id = p_occurrence_id;

  if price.total_paise = 0 then
    perform public.confirm_booking(b_id);
  end if;

  return query select b.id, b.status::text, b.subtotal_paise, b.discount_paise, b.fee_paise, b.total_paise,
                      b.hold_expires_at, b.pay_token
               from public.bookings b where b.id = b_id;
end;
$$;

revoke execute on function public.hold_booking(uuid, jsonb, text, text, boolean) from public, anon;
grant execute on function public.hold_booking(uuid, jsonb, text, text, boolean) to authenticated;
