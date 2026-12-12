begin;
insert into auth.users (id) values
 ('8ec57786-3962-485e-a23d-2f91077cc896'), ('237f4cdb-aca7-424d-a9dc-3e6654211bc1');
set local role authenticated;
set local request.jwt.claim.sub = '8ec57786-3962-485e-a23d-2f91077cc896';
insert into public.layoutlaw_profiles (user_id) values (auth.uid());
do $$
declare
  id uuid := (select memory_id from public.layoutlaw_profiles);
  grant_id text := repeat('a',64);
begin
  perform public.layoutlaw_preferences(id,'standards','{"target":48}');
  perform public.layoutlaw_preferences(id,'issue',to_jsonb(grant_id));
  perform public.layoutlaw_preferences(id,'failed','"repair-nav"');
  perform public.layoutlaw_preferences(id,'learning','true');
  if (public.layoutlaw_preferences(id,'failed','"repair-nav"')->>'promote')::boolean then raise exception 'counted disabled checks'; end if;
  if not (public.layoutlaw_preferences(id,'failed','"repair-nav"')->>'promote')::boolean then raise exception 'missing recurrence'; end if;
  if public.layoutlaw_agent_context(grant_id) <> '{"standards":{"target":48},"failures":{"repair-nav":"2"}}'::jsonb
    then raise exception 'agent scope'; end if;
  if public.layoutlaw_agent_context(repeat('b',64)) is not null then raise exception 'wrong token'; end if;
  perform set_config('request.jwt.claim.sub','237f4cdb-aca7-424d-a9dc-3e6654211bc1',true);
  begin
    perform public.layoutlaw_preferences(id,'read','{}');
    raise exception 'foreign profile';
  exception when no_data_found then null; end;
  perform set_config('request.jwt.claim.sub','8ec57786-3962-485e-a23d-2f91077cc896',true);
  perform public.layoutlaw_preferences(id,'revoke','{}');
  if public.layoutlaw_agent_context(grant_id) is not null then raise exception 'revocation failed'; end if;
  perform public.layoutlaw_preferences(id,'issue',to_jsonb(grant_id));
  delete from public.layoutlaw_profiles;
  if public.layoutlaw_agent_context(grant_id) is not null then raise exception 'forget failed'; end if;
  if has_function_privilege('anon','public.layoutlaw_preferences(uuid,text,jsonb)','execute')
    then raise exception 'public access'; end if;
end $$;
rollback;
