-- Event posters are checked by the database (S11, DECISIONS.md): organizers now create events from
-- the app too (P47), not only through the website's server actions. A new or changed poster must be
-- a file the person uploaded to their own folder of Nikl's public "posters" bucket, addressed as
--   http(s)://<server>/storage/v1/object/public/posters/<their user id>/<uuid>.<jpg|png|webp>
-- where <server> is one of Nikl's own storage servers, listed in app_settings 'poster_hosts' (the
-- local ones and the online project; add staging and production there when they exist). The
-- database's own work (seed data, timers: no signed-in person) isn't checked.

insert into public.app_settings (key, value) values
  ('poster_hosts', '["127.0.0.1:54321", "localhost:54321", "ypnbsmlvcrbzqpomqlwd.supabase.co"]'::jsonb)
on conflict (key) do nothing;

create function public.check_event_poster()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  host text;
  path text;
begin
  if new.poster_url is null or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.poster_url is not distinct from old.poster_url then
    return new;
  end if;
  host := substring(new.poster_url from '^https?://([A-Za-z0-9.:\-]+)/storage/v1/object/public/posters/');
  path := substring(new.poster_url from '^https?://[A-Za-z0-9.:\-]+/storage/v1/object/public/posters/([0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp))$');
  if path is null
     or not exists (select 1 from public.app_settings s, jsonb_array_elements_text(s.value) h
                    where s.key = 'poster_hosts' and lower(h) = lower(host))
     or split_part(path, '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'posters' and o.name = path) then
    raise exception 'Upload the poster again.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger events_poster_check before insert or update of poster_url on public.events
  for each row execute function public.check_event_poster();

revoke execute on function public.check_event_poster() from public, anon, authenticated;
