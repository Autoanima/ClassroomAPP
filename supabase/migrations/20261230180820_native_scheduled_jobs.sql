create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists pgcrypto with schema extensions;
alter table public.app_runtime_state add column cron_token_hash text;
do $$
declare secret text := replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
begin
  perform vault.create_secret(secret,'classroom_cron_token');
  perform vault.create_secret('https://kshkshnxtpeoetldkzgp.supabase.co/functions/v1/classroom-api','classroom_api_url');
  update public.app_runtime_state set cron_token_hash=encode(extensions.digest(secret,'sha256'),'hex') where id;
end $$;
create function public.classroom_dispatch(p_handler text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare secret text; target text;
begin
  if not (select active from public.app_runtime_state where id) then return null; end if;
  if p_handler not in ('dutyTickV2','weeklyCadreTick') then raise exception 'Unknown scheduled handler'; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='classroom_cron_token';
  select decrypted_secret into target from vault.decrypted_secrets where name='classroom_api_url';
  return net.http_post(url:=target,
    headers:=jsonb_build_object('Content-Type','application/json','x-classroom-cron',secret),
    body:=jsonb_build_object('action','_systemTick','handler',p_handler),timeout_milliseconds:=60000);
end $$;
revoke all on function public.classroom_dispatch(text) from public,anon,authenticated,service_role;
-- The jobs stay harmless during staging: dispatch checks runtime.active first.
select cron.schedule('classroom-duty-hourly','5 * * * *',$$select public.classroom_dispatch('dutyTickV2');$$);
select cron.schedule('classroom-cadre-hourly','10 * * * *',$$select public.classroom_dispatch('weeklyCadreTick');$$);
revoke all on schema net from public,anon,authenticated;
revoke all on all tables in schema net from public,anon,authenticated;


