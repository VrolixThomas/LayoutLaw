-- These fields share the memory profile's lifecycle. Forgetting the profile
-- removes its preferences, browser-reported counts and agent grant together.
alter table public.layoutlaw_profiles
  add column standards jsonb not null default '{}',
  add column learning boolean not null default false,
  add column failures jsonb not null default '{}',
  add column agent_hash text,
  add column agent_until timestamptz;
create unique index layoutlaw_agent_grant on public.layoutlaw_profiles(agent_hash)
  where agent_hash is not null;

create function public.layoutlaw_preferences(profile uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.layoutlaw_profiles;
  k text;
  n integer;
begin
  select * into strict p from public.layoutlaw_profiles
   where user_id = auth.uid() and memory_id = profile for update;
  if operation = 'standards' then
    if jsonb_typeof(payload) is distinct from 'object' or payload = '{}' then raise exception 'Missing standards'; end if;
    for k in select jsonb_object_keys(payload) loop
      if k not in ('padding','target','content','gap') or jsonb_typeof(payload->k) <> 'number'
        or (payload->>k) !~ '^[0-9]{1,4}$' or ((payload->>k)::int = 0 and k in ('target','content'))
        then raise exception 'Invalid standard'; end if;
    end loop;
    update public.layoutlaw_profiles set standards=payload where memory_id = profile returning * into p;
  elsif operation = 'learning' and jsonb_typeof(payload) = 'boolean' then
    update public.layoutlaw_profiles set learning=payload::boolean where memory_id = profile returning * into p;
  elsif operation = 'failed' then
    k := payload #>> '{}';
    if k is null or k not in ('layout-repaired','repair-figure','repair-target','repair-copy',
      'repair-link','repair-nav','repair-padding','repair-mark','repair-label','repair-edge',
      'padding','target','content','gap') then raise exception 'Invalid check'; end if;
    if p.learning then
      n := least(coalesce((p.failures->>k)::int,0)+1,1000000);
      update public.layoutlaw_profiles set failures=jsonb_set(failures,array[k],to_jsonb(n))
       where memory_id=profile returning * into p;
    end if;
  elsif operation = 'issue' and (payload #>> '{}') ~ '^[0-9a-f]{64}$' then
    update public.layoutlaw_profiles set agent_hash=payload #>> '{}', agent_until=now()+interval '30 days'
      where memory_id=profile returning * into p;
  elsif operation = 'revoke' then
    update public.layoutlaw_profiles set agent_hash=null,agent_until=null where memory_id=profile returning * into p;
  elsif operation is distinct from 'read' then
    raise exception 'Invalid operation';
  end if;
  return jsonb_build_object('standards',p.standards,'learning',p.learning,'failures',p.failures,
    'promote',coalesce(n=2,false),'agentUntil',p.agent_until);
end $$;
revoke execute on function public.layoutlaw_preferences(uuid,text,jsonb) from public,anon;
grant execute on function public.layoutlaw_preferences(uuid,text,jsonb) to authenticated;

-- The only public lookup requires the digest of a random 256-bit capability.
-- No identity, prompts, saved tests, session information or write access.
create function public.layoutlaw_agent_context(grant_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('standards',standards,'failures', coalesce(
    (select jsonb_object_agg(key,value) from jsonb_each_text(failures)
      where value::int >= 2 and learning),'{}'::jsonb))
  from public.layoutlaw_profiles where agent_hash=grant_hash and agent_until>now();
$$;
revoke execute on function public.layoutlaw_agent_context(text) from public;
grant execute on function public.layoutlaw_agent_context(text) to anon,authenticated;
