-- An authenticated user can only create a server-generated memory ID for
-- themselves. Deleting it and creating another keeps saved rules intact.
create table public.layoutlaw_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  memory_id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.layoutlaw_profiles enable row level security;
revoke all on public.layoutlaw_profiles from public, anon, authenticated;
grant select, delete, insert (user_id) on public.layoutlaw_profiles to authenticated;
create policy own_profile on public.layoutlaw_profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.layoutlaw_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  summary text not null check (length(btrim(summary)) between 1 and 1000),
  tokens text[] not null check (cardinality(tokens) between 1 and 64 and array_ndims(tokens) = 1),
  repairs text[] not null default '{}' check (cardinality(repairs) <= 100),
  runs integer not null default 0 check (runs >= 0),
  status text check (status in ('proved','failed','sampled','inconclusive')),
  last_run timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, tokens, repairs)
);
alter table public.layoutlaw_rules enable row level security;
revoke all on public.layoutlaw_rules from public, anon, authenticated;
grant select, delete, insert (summary, tokens, repairs),
  update (runs, status, last_run) on public.layoutlaw_rules to authenticated;
create policy own_rules on public.layoutlaw_rules for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Increment on the database so two tabs cannot lose a run. Browser-reported
-- outcomes are history for the developer, never a proof certificate.
create function public.layoutlaw_record_run(rule_id uuid, outcome text)
returns boolean language sql security invoker set search_path = '' as $$
  with changed as (
    update public.layoutlaw_rules set runs = runs + 1, status = outcome, last_run = now()
    where id = rule_id and user_id = (select auth.uid()) and outcome is not null
    returning id
  )
  select exists (select from changed);
$$;
revoke execute on function public.layoutlaw_record_run(uuid, text) from public, anon;
grant execute on function public.layoutlaw_record_run(uuid, text) to authenticated;
