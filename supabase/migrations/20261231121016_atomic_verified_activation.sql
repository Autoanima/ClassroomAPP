create function public.classroom_activation_sheet(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$
with data as(select coalesce(jsonb_agg(jsonb_build_object('row',row_index,'cells',cells) order by row_index),'[]'::jsonb) as rows from public.app_rows where sheet_id=p_id)
select jsonb_build_object('rows',rows,'fingerprint',encode(extensions.digest(rows::text,'sha256'),'hex')) from data;
$$;
revoke all on function public.classroom_activation_sheet(text) from public,anon,authenticated;
grant execute on function public.classroom_activation_sheet(text) to service_role;
create function public.classroom_finish_import(p_run uuid,p_key text,p_checksum text,p_manifest jsonb,p_proof jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare proof jsonb; expected integer;
begin
 perform 1 from public.migration_runs where id=p_run and status='importing' and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'Import session is closed'; end if;
 perform 1 from public.app_runtime_state where id and not active for update;
 if not found then raise exception 'Runtime is already active'; end if;
 if not exists(select 1 from public.migration_objects where run_id=p_run and object_key=p_key and kind='finalManifest' and checksum=p_checksum) then raise exception 'Final manifest is absent'; end if;
 expected:=jsonb_array_length(p_manifest->'sheetIds');
 if expected<1 or jsonb_array_length(p_proof)<>expected or (select count(distinct value->>'id') from jsonb_array_elements(p_proof))<>expected then raise exception 'Invalid verification count'; end if;
 for proof in select value from jsonb_array_elements(p_proof) loop
  if not (p_manifest->'sheetIds' ? (proof->>'id')) or public.classroom_activation_sheet(proof->>'id')->>'fingerprint' is distinct from proof->>'fingerprint' then raise exception 'Verified data changed'; end if;
 end loop;
 if (select count(*) from public.app_sheets where not archived and book_id in(select jsonb_array_elements_text(p_manifest->'bookIds')))<>expected then raise exception 'Worksheet manifest differs'; end if;
 if exists(select 1 from jsonb_array_elements_text(p_manifest->'fileIds') x(id) left join public.app_files f on f.id=x.id where f.id is null or f.trashed) then raise exception 'File manifest differs'; end if;
 if (select count(*) from public.app_files where not trashed)<>jsonb_array_length(p_manifest->'fileIds') then raise exception 'Unexpected file manifest entries'; end if;
 if exists(select 1 from public.app_files f left join storage.objects o on o.bucket_id='classroom-private' and o.name=f.storage_path where not f.trashed and f.mime<>'application/vnd.google-apps.spreadsheet' and (f.storage_path is null or f.checksum is null or o.id is null or f.bytes<>(o.metadata->>'size')::bigint)) then raise exception 'A private file is incomplete'; end if;
 update public.app_runtime_state set active=true,revision=revision+1 where id and not active;
 update public.migration_runs set status='cutover',revoked_at=now() where id=p_run;
 return jsonb_build_object('ok',true,'active',true,'sheets',expected,'files',jsonb_array_length(p_manifest->'fileIds'));
end $$;
revoke all on function public.classroom_finish_import(uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.classroom_finish_import(uuid,text,text,jsonb,jsonb) to service_role;
