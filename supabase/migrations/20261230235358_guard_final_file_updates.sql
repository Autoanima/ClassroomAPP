CREATE OR REPLACE FUNCTION public.migration_apply_chunk(p_run uuid, p_key text, p_kind text, p_payload jsonb, p_checksum text, p_path text, p_bytes bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s text; item jsonb; n integer := 0;
begin
  perform 1 from public.migration_runs where id=p_run and status='importing'
    and revoked_at is null and expires_at>now() for update;
  if not found then raise exception 'Import session is closed'; end if;
  if p_kind='settings' then
 insert into public.app_cache(key,value,expires_at) select value->>'key',value->>'value',(value->>'expires_at')::timestamptz from jsonb_array_elements(coalesce(p_payload->'cache','[]'::jsonb)) on conflict(key) do update set value=excluded.value,expires_at=excluded.expires_at;
    if coalesce((p_payload->>'replaceProperties')::boolean,false) then
      delete from public.app_properties where key not in (select jsonb_object_keys(p_payload->'properties'));
    end if;
    insert into public.app_config(id,value) values(true,p_payload->'config')
    on conflict(id) do update set value=excluded.value;
    insert into public.app_properties(key,value)
    select key,value from jsonb_each_text(p_payload->'properties')
    on conflict(key) do update set value=excluded.value;
  elsif p_kind='sheet' then
    insert into public.app_books(id,name,timezone,source_captured_at)
    values(p_payload->>'spreadsheetId',p_payload->>'spreadsheetName',p_payload->>'timezone',(p_payload->>'capturedAt')::timestamptz)
    on conflict(id) do update set name=excluded.name, timezone=excluded.timezone,source_captured_at=excluded.source_captured_at;
    s := (p_payload->>'spreadsheetId')||':'||(p_payload->>'sheetId');
    insert into public.app_sheets(id,book_id,source_sheet_id,name,source_rows,source_columns)
    values(s,p_payload->>'spreadsheetId',(p_payload->>'sheetId')::bigint,p_payload->>'sheetName',(p_payload->>'totalRows')::int,(p_payload->>'totalColumns')::int)
    on conflict(id) do update set name=excluded.name,source_rows=excluded.source_rows,source_columns=excluded.source_columns;
    if (p_payload->>'startRow')::int=1 then
      delete from public.app_rows where sheet_id=s and row_index>(p_payload->>'totalRows')::int;
    end if;
    insert into public.app_rows(sheet_id,row_index,cells)
    select s,(p_payload->>'startRow')::int + ordinality::int - 1,value
    from jsonb_array_elements(p_payload->'values') with ordinality
    on conflict(sheet_id,row_index) do update set cells=excluded.cells;
    n := jsonb_array_length(p_payload->'values');
  elsif p_kind='manifest' then
    insert into public.app_folders(id,name,parent_id)
    select value->>'id',value->>'name',value->>'parentId'
    from jsonb_array_elements(coalesce(p_payload->'folders','[]'::jsonb))
    on conflict(id) do update set name=excluded.name,parent_id=excluded.parent_id;
    insert into public.app_files(id,folder_id,name,mime,bytes,source_modified_at)
    select value->>'id',value->>'folderId',value->>'name',value->>'mime',(value->>'size')::bigint,(value->>'modified')::timestamptz
    from jsonb_array_elements(p_payload->'files')
    on conflict(id) do update set folder_id=excluded.folder_id,name=excluded.name,mime=excluded.mime,bytes=excluded.bytes,source_modified_at=excluded.source_modified_at;
  elsif p_kind='file' then
    update public.app_files set storage_path=p_path,checksum=p_checksum,migrated_at=now() where id=p_payload->>'id';
    if not found then raise exception 'File is absent from manifest'; end if;
  elsif p_kind='archive' then
    null; -- Complete original workbook metadata is retained in private Storage.
  elsif p_kind='thumbnail' then
    update public.app_files set thumbnail_path=p_path,thumbnail_mime=p_payload->>'mime' where id=p_payload->>'id';
    if not found then raise exception 'Thumbnail file is absent from manifest'; end if;
  elsif p_kind='finalManifest' then
    update public.app_sheets set archived=not(id in (select jsonb_array_elements_text(p_payload->'sheetIds')))
    where book_id in (select jsonb_array_elements_text(p_payload->'bookIds'));
    update public.app_files set trashed=not(id in (select jsonb_array_elements_text(p_payload->'fileIds'))) where trashed is distinct from not(id in (select jsonb_array_elements_text(p_payload->'fileIds')));
  else raise exception 'Invalid import kind'; end if;
  insert into public.migration_objects(run_id,object_key,kind,checksum,storage_path,bytes)
  values(p_run,p_key,p_kind,p_checksum,p_path,p_bytes)
  on conflict(run_id,object_key) do update set checksum=excluded.checksum,storage_path=excluded.storage_path,bytes=excluded.bytes,imported_at=now();
  return jsonb_build_object('ok',true,'rows',n);
end $function$
