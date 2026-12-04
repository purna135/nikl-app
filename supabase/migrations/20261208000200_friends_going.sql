-- The event page shows which of your friends are going (founder, 4 Dec 2026; D13).
-- Friends are people you follow who follow you back (as for "A friend is going" notices). Only
-- people who share that they're going (profiles_private.share_going, on by default) are shown;
-- people blocked either way are left out.

create function public.friends_going(p_event_id uuid)
returns table (user_id uuid, name text, username text, avatar_url text, total integer)
language sql
stable
security definer
set search_path = ''
as $$
  with going as (
    select u.id, coalesce(u.name, u.username) as name, u.username, u.avatar_url, max(bk.created_at) as booked_at
    from public.bookings bk
    join public.event_occurrences o on o.id = bk.occurrence_id and o.event_id = p_event_id
    join public.profiles u on u.id = bk.user_id and u.username is not null
    where auth.uid() is not null
      and public.event_visible(p_event_id)
      and bk.status in ('confirmed', 'checked_in')
      and bk.user_id <> auth.uid()
      and public.are_friends(auth.uid(), bk.user_id)
      and coalesce((select pp.share_going from public.profiles_private pp where pp.id = bk.user_id), true)
      and not public.is_blocked_between(auth.uid(), bk.user_id)
    group by u.id, u.name, u.username, u.avatar_url
  )
  select g.id, g.name, g.username, g.avatar_url, (select count(*)::integer from going)
  from going g
  order by g.booked_at desc
  limit 3;
$$;

revoke execute on function public.friends_going(uuid) from public, anon;
grant execute on function public.friends_going(uuid) to authenticated;
