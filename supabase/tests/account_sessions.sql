begin;
insert into auth.users (id) values
 ('8ec57786-3962-485e-a23d-2f91077cc896'), ('237f4cdb-aca7-424d-a9dc-3e6654211bc1');
insert into auth.sessions(id,user_id,created_at,user_agent) values
 ('a169b75b-a40d-445c-b707-8be3a2a3c535','8ec57786-3962-485e-a23d-2f91077cc896',now(),'LayoutLaw/1.0 (Chrome on macOS)'),
 (gen_random_uuid(),'8ec57786-3962-485e-a23d-2f91077cc896',now(),'private agent string'),
 (gen_random_uuid(),'8ec57786-3962-485e-a23d-2f91077cc896',now()-interval '31 days','old'),
 (gen_random_uuid(),'237f4cdb-aca7-424d-a9dc-3e6654211bc1',now(),'another user');
set local role authenticated;
set local request.jwt.claims = '{"sub":"8ec57786-3962-485e-a23d-2f91077cc896","session_id":"a169b75b-a40d-445c-b707-8be3a2a3c535"}';
do $$ begin
  if has_function_privilege('anon','public.layoutlaw_sessions()','execute') then raise exception 'anonymous access'; end if;
  if (select count(*) from public.layoutlaw_sessions()) <> 2 then raise exception 'session isolation'; end if;
  if not exists (select from public.layoutlaw_sessions() where current_browser and device='Chrome on macOS')
    or exists (select from public.layoutlaw_sessions() where not current_browser and device is not null)
    then raise exception 'unexpected session detail'; end if;
  perform set_config('request.jwt.claims','{"sub":"237f4cdb-aca7-424d-a9dc-3e6654211bc1","session_id":"a169b75b-a40d-445c-b707-8be3a2a3c535"}',true);
  if exists (select from public.layoutlaw_sessions()) then raise exception 'wrong session'; end if;
end $$;
rollback;
