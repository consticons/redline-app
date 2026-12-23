-- The saved plants of people with an account. Belongs to app/storage/supabase.js.
create table public.saved_plants (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 200),
  title text not null default '' check (length(title) <= 200),
  body text not null check (octet_length(body) <= 1000000),
  saved_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- People see and change only their own rows. Without an account nobody gets in.
alter table public.saved_plants enable row level security;
revoke all on public.saved_plants from public, anon, authenticated;
grant select, insert, update, delete on public.saved_plants to authenticated;

create policy "read own plants" on public.saved_plants for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add own plants" on public.saved_plants for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "change own plants" on public.saved_plants for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own plants" on public.saved_plants for delete to authenticated
  using ((select auth.uid()) = user_id);

-- The time comes from the server, and one account cannot fill the database.
create function public.before_saved_plant() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.saved_at := clock_timestamp();
  if tg_op = 'INSERT' then
    -- One after the other, so that two inserts at once cannot both take the last place.
    perform pg_advisory_xact_lock(hashtextextended('saved_plants ' || new.user_id::text, 0));
    if not exists (select 1 from public.saved_plants as p where p.user_id = new.user_id and p.id = new.id)
      and (select count(*) from public.saved_plants as p where p.user_id = new.user_id) >= 100 then
      raise exception 'saved_plants_full' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.before_saved_plant() from public, anon, authenticated;

create trigger before_saved_plant before insert or update on public.saved_plants
  for each row execute function public.before_saved_plant();
