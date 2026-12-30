create table public.app_cache(key text primary key,value text not null,expires_at timestamptz not null);
create index app_cache_expiry_idx on public.app_cache(expires_at);
alter table public.app_cache enable row level security;
revoke all on public.app_cache from anon,authenticated;
grant all on public.app_cache to service_role;
create or replace function public.classroom_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'cache',coalesce((select jsonb_object_agg(key,jsonb_build_object('value',value,'expires',extract(epoch from expires_at)*1000)) from public.app_cache where expires_at>now()),'{}'::jsonb),
    'runtime',(select to_jsonb(x) from public.app_runtime_state x where id),
    'config',(select value from public.app_config where id),
    'properties',coalesce((select jsonb_object_agg(key,value) from public.app_properties),'{}'::jsonb),
    'books',coalesce((select jsonb_agg(to_jsonb(b)) from public.app_books b),'[]'::jsonb),
    'sheets',coalesce((select jsonb_agg(to_jsonb(s)) from public.app_sheets s where not s.archived),'[]'::jsonb),
    'folders',coalesce((select jsonb_agg(to_jsonb(f)) from public.app_folders f),'[]'::jsonb),
    'files',coalesce((select jsonb_agg(to_jsonb(f)) from public.app_files f),'[]'::jsonb)
  );
$$;
create or replace function public.classroom_commit(p_expected bigint,p_request uuid,p_fingerprint text,p_response jsonb,p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare current_revision bigint; previous public.app_requests; item jsonb; v_sheet_id text;
begin
  select * into previous from public.app_requests where id=p_request;
  if found then
    if previous.fingerprint<>p_fingerprint then raise exception 'Request identity conflict'; end if;
    return jsonb_build_object('committed',true,'response',previous.response,'duplicate',true);
  end if;
  select revision into current_revision from public.app_runtime_state where id for update;
  if current_revision<>p_expected then return jsonb_build_object('committed',false,'conflict',true); end if;
  for item in select value from jsonb_array_elements(p_changes->'books') loop
    insert into public.app_books(id,name,timezone) values(item->>'id',item->>'name',item->>'timezone') on conflict(id) do update set name=excluded.name,timezone=excluded.timezone;
  end loop;
  for item in select value from jsonb_array_elements(p_changes->'newSheets') loop
    insert into public.app_sheets(id,book_id,source_sheet_id,name)
    values(item->>'id',item->>'book_id',(item->>'source_sheet_id')::bigint,item->>'name');
  end loop;
  for item in select value from jsonb_array_elements(p_changes->'sheets') loop
    v_sheet_id := item->>'id';
    if item->>'removeFrom' is not null then
      delete from public.app_rows r where r.sheet_id=v_sheet_id and r.row_index >= (item->>'removeFrom')::int;
    end if;
    insert into public.app_rows(sheet_id,row_index,cells)
    select v_sheet_id,(value->>'index')::int,value->'cells' from jsonb_array_elements(item->'upserts')
    on conflict(sheet_id,row_index) do update set cells=excluded.cells;
    update public.app_sheets set name=coalesce(item->>'name',name),revision=revision+1,source_rows=(item->>'length')::int where id=v_sheet_id;
  end loop;
  insert into public.app_properties(key,value)
  select key,value from jsonb_each_text(p_changes->'properties') on conflict(key) do update set value=excluded.value,revision=public.app_properties.revision+1;
  delete from public.app_properties where key in (select jsonb_array_elements_text(p_changes->'deletedProperties'));
  insert into public.app_folders(id,name,parent_id)
  select value->>'id',value->>'name',value->>'parent_id' from jsonb_array_elements(p_changes->'folders') on conflict(id) do update set name=excluded.name,parent_id=excluded.parent_id;
  for item in select value from jsonb_array_elements(p_changes->'files') loop
    insert into public.app_files(id,folder_id,name,mime,bytes,source_modified_at,storage_path,trashed,description,thumbnail_path,thumbnail_mime,checksum)
    values(item->>'id',item->>'folder_id',item->>'name',item->>'mime',(item->>'bytes')::bigint,(item->>'source_modified_at')::timestamptz,item->>'storage_path',coalesce((item->>'trashed')::boolean,false),coalesce(item->>'description',''),item->>'thumbnail_path',item->>'thumbnail_mime',item->>'checksum')
    on conflict(id) do update set folder_id=excluded.folder_id,name=excluded.name,trashed=excluded.trashed,description=excluded.description,storage_path=excluded.storage_path,bytes=excluded.bytes,mime=excluded.mime,source_modified_at=excluded.source_modified_at,thumbnail_path=excluded.thumbnail_path,thumbnail_mime=excluded.thumbnail_mime,checksum=excluded.checksum;
  end loop;
  insert into public.app_cache(key,value,expires_at)
  select value->>'key',value->>'value',(value->>'expires_at')::timestamptz from jsonb_array_elements(coalesce(p_changes->'cacheValues','[]'::jsonb))
  on conflict(key) do update set value=excluded.value,expires_at=excluded.expires_at;
  delete from public.app_cache where key in(select jsonb_array_elements_text(coalesce(p_changes->'cacheDeletes','[]'::jsonb)));
  update public.app_runtime_state set revision=revision+1 where id;
  insert into public.app_requests(id,fingerprint,response) values(p_request,p_fingerprint,p_response);
  insert into public.app_change_log(actor,action,request_id,changed_sheets)
  values(coalesce(p_changes->>'actor',''),coalesce(p_changes->>'action',''),p_request,array(select value->>'id' from jsonb_array_elements(p_changes->'sheets')));
  return jsonb_build_object('committed',true,'response',p_response);
end $$;
revoke all on function public.classroom_snapshot(),public.classroom_read_sheet(text),public.classroom_commit(bigint,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.classroom_snapshot(),public.classroom_read_sheet(text),public.classroom_commit(bigint,uuid,text,jsonb,jsonb) to service_role;


