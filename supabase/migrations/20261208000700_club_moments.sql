-- A club's Moments on its page (founder, 4 Dec 2026; D20), like person_moments for people.
create function public.club_moments(p_handle text)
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
  join public.clubs c on c.id = m.author_id and lower(c.handle) = lower(p_handle)
  where m.author_type = 'club' and public.moment_visible(m)
  order by m.ready_at desc
  limit 60;
$$;

revoke execute on function public.club_moments(text) from public;
grant execute on function public.club_moments(text) to anon, authenticated;
