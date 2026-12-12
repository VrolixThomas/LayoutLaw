-- Reserve before calling either provider. No prompts, keys or provider responses here.
create table public.layoutlaw_translation_requests (
  user_id uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now()
);
alter table public.layoutlaw_translation_requests enable row level security;
revoke all on public.layoutlaw_translation_requests from public, anon, authenticated;

create function public.layoutlaw_reserve_translation()
returns text language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  minute_count int;
  day_count int;
  total_count int;
begin
  if caller is null then return 'denied'; end if;
  -- Serialize the check and insert across instances. Failed attempts also count.
  perform pg_advisory_xact_lock(89711002);
  delete from public.layoutlaw_translation_requests where requested_at < now() - interval '720 hours';
  select count(*) filter (where user_id=caller and requested_at >= now()-interval '1 minute'),
         count(*) filter (where user_id=caller and requested_at >= now()-interval '24 hours'),
         count(*)
    into minute_count,day_count,total_count from public.layoutlaw_translation_requests;
  if total_count >= 1000 then return 'project'; end if;
  if day_count >= 30 then return 'day'; end if;
  if minute_count >= 5 then return 'minute'; end if;
  insert into public.layoutlaw_translation_requests(user_id) values (caller);
  return 'allowed';
end $$;
revoke execute on function public.layoutlaw_reserve_translation() from public,anon;
grant execute on function public.layoutlaw_reserve_translation() to authenticated;
