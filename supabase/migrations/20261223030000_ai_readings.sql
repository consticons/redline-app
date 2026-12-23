-- How many drawings were read by the AI per day. Belongs to supabase/functions/read-drawing.
-- The row with an empty visitor counts all visitors together.
create table public.ai_readings (
  day date not null,
  -- A signed hash of the address that changes every day, never the address itself.
  visitor text not null,
  readings integer not null default 0 check (readings >= 0),
  primary key (day, visitor)
);

-- On, and without any policy: nobody but the function gets in.
alter table public.ai_readings enable row level security;
revoke all on public.ai_readings from public, anon, authenticated;

-- Counts one reading if both limits allow it. Answers 'ok', 'visitor' or 'day'.
create function public.take_ai_reading(visitor text, per_visitor integer, per_day integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'utc')::date;
  used integer;
begin
  if coalesce(visitor, '') = '' or per_visitor is null or per_day is null then
    raise exception 'visitor and limits are needed';
  end if;

  -- Whoever holds the row for the whole day goes first. Everybody else waits here.
  insert into public.ai_readings (day, visitor) values (today, '') on conflict do nothing;
  select r.readings into used from public.ai_readings as r where r.day = today and r.visitor = '' for update;
  if used >= per_day then return 'day'; end if;

  select r.readings into used from public.ai_readings as r where r.day = today and r.visitor = take_ai_reading.visitor;
  if coalesce(used, 0) >= per_visitor then return 'visitor'; end if;

  insert into public.ai_readings as r (day, visitor, readings) values (today, take_ai_reading.visitor, 1)
    on conflict on constraint ai_readings_pkey do update set readings = r.readings + 1;
  update public.ai_readings as r set readings = r.readings + 1 where r.day = today and r.visitor = '';
  -- Old days are of no use to anybody.
  delete from public.ai_readings as r where r.day < today - 7;
  return 'ok';
end;
$$;

revoke all on function public.take_ai_reading(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_ai_reading(text, integer, integer) to service_role;
