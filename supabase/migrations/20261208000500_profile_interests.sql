-- Someone else's profile looks like your own (founder, 4 Dec 2026; D19): user_profile also returns
-- their interests (already public on their profile set-up), shown as chips under the bio.

drop function public.user_profile(text);
create function public.user_profile(p_username text)
returns table (user_id uuid, name text, username text, avatar_url text, bio text, area text, followers integer,
               following integer, is_me boolean, i_follow boolean, follows_me boolean, blocked_by_me boolean, interests text[])
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.username, p.avatar_url, p.bio, p.area,
         public.follower_count('user', p.id), public.following_count(p.id),
         coalesce(p.id = auth.uid(), false),
         public.is_follower(auth.uid(), p.id),
         public.is_follower(p.id, auth.uid()),
         exists (select 1 from public.blocks b where b.user_id = auth.uid() and b.blocked_user_id = p.id),
         p.interests
  from public.profiles p
  where lower(p.username) = lower(p_username)
    -- someone who blocked you doesn't show up for you
    and not exists (select 1 from public.blocks b where b.user_id = p.id and b.blocked_user_id = auth.uid());
$$;

revoke execute on function public.user_profile(text) from public;
grant execute on function public.user_profile(text) to anon, authenticated, service_role;
