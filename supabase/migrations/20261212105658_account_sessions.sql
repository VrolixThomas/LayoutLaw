-- Only describe this user's sessions, within the lifetime of LayoutLaw cookies.
-- Never return session IDs, addresses, tokens or full user agents.
create function public.layoutlaw_sessions()
returns table (current_browser boolean, started_at timestamptz, device text)
language sql stable security definer set search_path = '' as $$
  select s.id::text = auth.jwt()->>'session_id', s.created_at,
         substring(s.user_agent from '^LayoutLaw/1[.]0 [(]([a-zA-Z ]{1,40})[)]$')
    from auth.sessions s
   where s.user_id = auth.uid()
     and s.created_at > now() - interval '720 hours'
     and (s.not_after is null or s.not_after > now())
     and exists (select from auth.sessions me
                  where me.user_id = auth.uid() and me.id::text = auth.jwt()->>'session_id'
                    and (me.not_after is null or me.not_after > now()))
   order by 1 desc, 2 desc;
$$;
revoke execute on function public.layoutlaw_sessions() from public, anon;
grant execute on function public.layoutlaw_sessions() to authenticated;
