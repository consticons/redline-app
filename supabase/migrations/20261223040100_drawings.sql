-- The drawings themselves, only for people who ticked the box for that plant.
-- A private bucket. The path is <user id>/<id of the plant>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drawings', 'drawings', false, 10000000, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

-- People reach only their own folder. A drawing goes in only for a plant they have saved.
create function public.owns_drawing(path text) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.saved_plants as p
    where p.user_id = (select auth.uid())
      and path = p.user_id::text || '/' || p.id
  );
$$;
revoke all on function public.owns_drawing(text) from public, anon;
grant execute on function public.owns_drawing(text) to authenticated;

-- One account cannot fill the storage either: 100 drawings, also if their plants are gone.
-- It counts with the rights of the owner, because a policy cannot ask its own table.
create function public.room_for_drawing(path text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select count(*) < 100 from storage.objects as o
  where o.bucket_id = 'drawings' and o.name <> path and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.room_for_drawing(text) from public, anon;
grant execute on function public.room_for_drawing(text) to authenticated;

create policy "read own drawings" on storage.objects for select to authenticated
  using (bucket_id = 'drawings' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "add own drawings" on storage.objects for insert to authenticated
  with check (bucket_id = 'drawings' and public.owns_drawing(name) and public.room_for_drawing(name));
create policy "change own drawings" on storage.objects for update to authenticated
  using (bucket_id = 'drawings' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'drawings' and public.owns_drawing(name));
create policy "delete own drawings" on storage.objects for delete to authenticated
  using (bucket_id = 'drawings' and (storage.foldername(name))[1] = (select auth.uid())::text);
