-- Run in a single transaction on a disposable database or with the CLI.
-- Changes to the two synthetic users and their rules are rolled back.
begin;
insert into auth.users (id) values
 ('8ec57786-3962-485e-a23d-2f91077cc896'), ('237f4cdb-aca7-424d-a9dc-3e6654211bc1');
set local role authenticated;
set local request.jwt.claim.sub = '8ec57786-3962-485e-a23d-2f91077cc896';
insert into public.layoutlaw_profiles (user_id) values (auth.uid());
insert into public.layoutlaw_rules (summary,tokens,repairs)
  values ('Verify stays clear',array['verify','footer','disjoint'],'{}');
do $$
declare
  test_id uuid := (select id from public.layoutlaw_rules);
begin
  if not public.layoutlaw_record_run(test_id, 'failed') then raise exception 'missing own rule'; end if;
  perform set_config('request.jwt.claim.sub', '237f4cdb-aca7-424d-a9dc-3e6654211bc1', true);
  if exists (select from public.layoutlaw_rules) or exists (select from public.layoutlaw_profiles)
    then raise exception 'cross-account read'; end if;
  if public.layoutlaw_record_run(test_id, 'proved') then raise exception 'cross-account update'; end if;
  delete from public.layoutlaw_rules where id = test_id;
  if found then raise exception 'cross-account delete'; end if;
  begin
    insert into public.layoutlaw_profiles (user_id, memory_id) values (auth.uid(),gen_random_uuid());
    raise exception 'caller can choose a memory ID';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', '8ec57786-3962-485e-a23d-2f91077cc896', true);
  if not exists (select from public.layoutlaw_rules where id = test_id and status='failed' and runs=1)
    then raise exception 'lost original result'; end if;
  if has_table_privilege('anon','public.layoutlaw_rules','select')
    or has_table_privilege('anon','public.layoutlaw_profiles','select')
    or has_function_privilege('anon','public.layoutlaw_record_run(uuid,text)','execute')
    then raise exception 'unexpected public grant'; end if;
end $$;
rollback;
