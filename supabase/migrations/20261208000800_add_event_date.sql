-- Add a date to an existing event (founder, 5 Dec 2026; D22): one date or a weekly series (up to 12),
-- each with the same ticket types, prices and quantities as the event's latest date (sales start at
-- zero). Organizers of the event's club only. A published event's new dates are bookable at once.

create function public.add_event_dates(
  p_event_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_capacity integer default null,
  p_repeat_weeks integer default 1
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev        public.events;
  template  uuid;
  dur       interval := case when p_ends_at is null then null else p_ends_at - p_starts_at end;
  occ_start timestamptz;
  occ_id    uuid;
  added     integer := 0;
begin
  select * into ev from public.events e where e.id = p_event_id;
  if not found or not public.is_club_admin(ev.club_id) then
    raise exception 'Only the club’s organizers can add dates.' using errcode = '42501';
  end if;
  if ev.status = 'cancelled' then
    raise exception 'This event is cancelled. Bring it back first, then add dates.' using errcode = '22023';
  end if;
  if p_repeat_weeks is null or p_repeat_weeks < 1 or p_repeat_weeks > 12 then
    raise exception 'Weekly repeats must be between 1 and 12.' using errcode = '22023';
  end if;
  if p_starts_at < now() then
    raise exception 'Pick a date and time in the future.' using errcode = '22023';
  end if;
  if p_ends_at is not null and p_ends_at <= p_starts_at then
    raise exception 'The date has to end after it starts.' using errcode = '22023';
  end if;
  if p_capacity is not null and p_capacity < 1 then
    raise exception 'Spots must be at least 1.' using errcode = '22023';
  end if;
  -- The newest date's ticket types are copied (the event's own set of tickets).
  select o.id into template from public.event_occurrences o where o.event_id = p_event_id order by o.starts_at desc limit 1;

  for i in 0 .. p_repeat_weeks - 1 loop
    occ_start := p_starts_at + (i * interval '7 days');
    if exists (select 1 from public.event_occurrences o
               where o.event_id = p_event_id and o.status = 'scheduled' and o.starts_at = occ_start) then
      raise exception 'There’s already a date at % on this event.', public.ist_when(occ_start) using errcode = '22023';
    end if;
    insert into public.event_occurrences (event_id, starts_at, ends_at, capacity)
    values (p_event_id, occ_start, occ_start + dur, p_capacity)
    returning id into occ_id;
    if template is not null then
      insert into public.ticket_tiers (occurrence_id, name, price_paise, quantity, seats_per_ticket, position)
      select occ_id, t.name, t.price_paise, t.quantity, t.seats_per_ticket, t.position
      from public.ticket_tiers t where t.occurrence_id = template
      order by t.position;
    end if;
    added := added + 1;
  end loop;
  return added;
end;
$$;

revoke execute on function public.add_event_dates(uuid, timestamptz, timestamptz, integer, integer) from public, anon;
grant execute on function public.add_event_dates(uuid, timestamptz, timestamptz, integer, integer) to authenticated;
