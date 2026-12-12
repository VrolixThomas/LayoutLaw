begin;
insert into auth.users (id) values
 ('8ec57786-3962-485e-a23d-2f91077cc896'), ('237f4cdb-aca7-424d-a9dc-3e6654211bc1');
set local role authenticated;
set local request.jwt.claim.sub = '8ec57786-3962-485e-a23d-2f91077cc896';
do $$
begin
  if has_function_privilege('anon','public.layoutlaw_reserve_translation()','execute')
     or has_table_privilege('authenticated','public.layoutlaw_translation_requests','insert')
     or has_table_privilege('authenticated','public.layoutlaw_translation_requests','select')
    then raise exception 'quota permissions'; end if;
  for i in 1..5 loop
    if public.layoutlaw_reserve_translation() <> 'allowed' then raise exception 'initial allowance'; end if;
  end loop;
  if public.layoutlaw_reserve_translation() <> 'minute' then raise exception 'minute cap'; end if;
  perform set_config('request.jwt.claim.sub','237f4cdb-aca7-424d-a9dc-3e6654211bc1',true);
  if public.layoutlaw_reserve_translation() <> 'allowed' then raise exception 'user isolation'; end if;
end $$;
reset role;
insert into public.layoutlaw_translation_requests(user_id,requested_at)
select '237f4cdb-aca7-424d-a9dc-3e6654211bc1', now()-interval '1 hour' from generate_series(1,29);
do $$ begin
  if public.layoutlaw_reserve_translation() <> 'day' then raise exception 'day cap'; end if;
end $$;
insert into public.layoutlaw_translation_requests(requested_at)
select now()-interval '10 days' from generate_series(1,1000);
do $$ begin
  if public.layoutlaw_reserve_translation() <> 'project' then raise exception 'project cap'; end if;
end $$;
rollback;
