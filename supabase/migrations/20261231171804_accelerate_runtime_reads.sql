-- Additive readers: original cells, archives and compatibility RPCs stay intact.
create function public.classroom_sheet_page(p_id text,p_after integer default 0,p_limit integer default 500,p_until integer default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('row',row_index,'cells',cells) order by row_index),'[]'::jsonb)
 from(select row_index,cells from public.app_rows where sheet_id=p_id and row_index>greatest(0,p_after) and (p_until is null or row_index<=p_until) order by row_index limit greatest(1,least(500,p_limit))) page;
$$;
create index app_rows_mail_recipient_idx on public.app_rows(sheet_id,(left(cells->>2,128)),((cells->0)->>'value'),row_index) where row_index>1 and (cells->0)->>'$type'='date';
create index app_rows_mail_sender_idx on public.app_rows(sheet_id,(left(cells->>1,128)),((cells->0)->>'value'),row_index) where row_index>1 and (cells->0)->>'$type'='date';
create index app_rows_mail_id_idx on public.app_rows(sheet_id,(left(cells->>4,128)),row_index) where row_index>1 and (cells->0)->>'$type'='date';
create function public.classroom_mail_page(p_id text,p_filter jsonb,p_after integer default 0,p_limit integer default 500)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not (coalesce(p_filter->>'to','')<>'' or coalesce(p_filter->>'from','')<>'' or coalesce(p_filter->>'id','')<>'') then raise exception 'Mail queries require a scope'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('row',row_index,'cells',cells) order by row_index),'[]'::jsonb) from(
  select row_index,cells from public.app_rows where sheet_id=p_id and row_index>greatest(1,p_after) and (cells->0)->>'$type'='date'
  and (not(p_filter?'to') or (left(cells->>2,128)=left(p_filter->>'to',128) and cells->>2=p_filter->>'to'))
  and (not(p_filter?'from') or (left(cells->>1,128)=left(p_filter->>'from',128) and cells->>1=p_filter->>'from'))
  and (not(p_filter?'id') or (left(cells->>4,128)=left(p_filter->>'id',128) and cells->>4=p_filter->>'id'))
  and (not(p_filter?'since') or (cells->0)->>'value'>=p_filter->>'since')
  order by row_index limit greatest(1,least(500,p_limit))) page);
end $$;
create function public.classroom_snapshot_v2(p_include_files boolean default true) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'cache',coalesce((select jsonb_object_agg(key,jsonb_build_object('value',value,'expires',extract(epoch from expires_at)*1000)) from public.app_cache where expires_at>now()),'{}'::jsonb),
 'runtime',(select to_jsonb(x) from public.app_runtime_state x where id),
 'config',(select value from public.app_config where id),
 'properties',coalesce((select jsonb_object_agg(key,value) from public.app_properties),'{}'::jsonb),
 'books',coalesce((select jsonb_agg(to_jsonb(b)) from public.app_books b),'[]'::jsonb),
 'sheets',coalesce((select jsonb_agg(to_jsonb(s)) from public.app_sheets s where not s.archived),'[]'::jsonb),
 'folders',coalesce((select jsonb_agg(to_jsonb(f)) from public.app_folders f),'[]'::jsonb),
 'files',case when p_include_files then coalesce((select jsonb_agg(to_jsonb(f)) from public.app_files f),'[]'::jsonb) else '[]'::jsonb end);
$$;
revoke all on function public.classroom_sheet_page(text,integer,integer,integer),public.classroom_mail_page(text,jsonb,integer,integer),public.classroom_snapshot_v2(boolean) from public,anon,authenticated;
grant execute on function public.classroom_sheet_page(text,integer,integer,integer),public.classroom_mail_page(text,jsonb,integer,integer),public.classroom_snapshot_v2(boolean) to service_role;
