create index app_requests_created_idx on public.app_requests(created_at);
create or replace function public.classroom_dispatch(p_handler text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare secret text; target text;
begin
  if not (select active from public.app_runtime_state where id) then return null; end if;
  if p_handler not in ('dutyTickV2','weeklyCadreTick') then raise exception 'Unknown scheduled handler'; end if;
  -- Only duplicate-response caches expire. All classroom records and audit rows remain.
  delete from public.app_requests where created_at < now()-interval '7 days';
  select decrypted_secret into secret from vault.decrypted_secrets where name='classroom_cron_token';
  select decrypted_secret into target from vault.decrypted_secrets where name='classroom_api_url';
  return net.http_post(url:=target,
    headers:=jsonb_build_object('Content-Type','application/json','x-classroom-cron',secret),
    body:=jsonb_build_object('action','_systemTick','handler',p_handler),timeout_milliseconds:=60000);
end $$;
revoke all on function public.classroom_dispatch(text) from public,anon,authenticated,service_role;


