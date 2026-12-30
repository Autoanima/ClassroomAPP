/** Private configuration is installed only in the original script properties.
 * Never commit the migration token or student data.
 * Run repeatedly: completed chunks are idempotent and cursor advances only on ACK.
 */
function uploadClassroomToSupabase() {
  const props=PropertiesService.getScriptProperties();
  const cfg=JSON.parse(props.getProperty('SUPABASE_IMPORT_CONFIG')||'null');
  if(!cfg)throw new Error('尚未設定私人匯入連線');
  const backupId=props.getProperty('CLASSROOM_SUPABASE_BACKUP_STATE_ID');
  const backup=JSON.parse(DriveApp.getFileById(backupId).getBlob().getDataAsString('UTF-8'));
  if(!backup.finished||backup.errors.length)throw new Error('備份尚未完整完成');
  const key='SUPABASE_IMPORT_CURSOR';
  const state=JSON.parse(props.getProperty(key)||'null')||{run:cfg.run,stage:'settings',sheet:0,row:0,manifest:0,file:0,uploadedFiles:0,uploadedBytes:0};
  if(state.run!==cfg.run)throw new Error('匯入輪次不一致');
  const deadline=Date.now()+45000;
  const save=()=>props.setProperty(key,JSON.stringify(state));
  const send=(kind,objectKey,payload)=>{
    const text=JSON.stringify({kind:kind,key:objectKey,payload:payload});
    const r=UrlFetchApp.fetch(cfg.url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token,'x-migration-run':cfg.run},payload:text,muteHttpExceptions:true});
    const result=JSON.parse(r.getContentText());
    if(r.getResponseCode()!==200||!result.ok)throw new Error('Supabase 匯入失敗：'+kind+' / HTTP '+r.getResponseCode());
    return result;
  };
  while(Date.now()<deadline&&state.stage!=='done'){
    if(state.stage==='settings'){
      const files=DriveApp.getFolderById(backup.folderId).getFilesByName('private-settings.json');
      const settings=JSON.parse(files.next().getBlob().getDataAsString('UTF-8'));
      if(!settings.config.SHEET_ID)settings.config.SHEET_ID=backup.spreadsheetIds[0];
      send('settings','settings',settings);
      state.stage='sheets';save();
    }else if(state.stage==='sheets'){
      if(state.sheet>=backup.sheets.length){state.stage='manifest';save();continue;}
      const meta=backup.sheets[state.sheet],sheet=JSON.parse(DriveApp.getFileById(meta.exportId).getBlob().getDataAsString('UTF-8'));
      const rows=sheet.values;
      while(state.row<rows.length&&Date.now()<deadline){
        let end=Math.min(state.row+250,rows.length);
        while(end>state.row+1&&JSON.stringify(rows.slice(state.row,end)).length>750000)end=Math.max(state.row+1,Math.floor((state.row+end)/2));
        const payload={spreadsheetId:sheet.spreadsheetId,spreadsheetName:sheet.spreadsheetName,sheetId:sheet.sheetId,sheetName:sheet.sheetName,timezone:sheet.timezone,capturedAt:sheet.capturedAt,startRow:state.row+1,totalRows:rows.length,totalColumns:rows[0].length,values:rows.slice(state.row,end)};
        send('sheet','sheet:'+sheet.spreadsheetId+':'+sheet.sheetId+':'+state.row,payload);
        state.row=end;save();
      }
      if(state.row>=rows.length){state.sheet++;state.row=0;save();}
    }else if(state.stage==='manifest'){
      const folders=state.manifest===0?backup.folderIds.map(id=>{const f=DriveApp.getFolderById(id),parents=f.getParents();return{id:id,name:f.getName(),parentId:parents.hasNext()?parents.next().getId():null};}):[];
      send('manifest','manifest:'+state.manifest,{files:backup.files.slice(state.manifest,state.manifest+100),folders:folders});
      state.manifest+=100;
      if(state.manifest>=backup.files.length)state.stage='files';
      save();
    }else if(state.stage==='files'){
      if(state.file>=backup.files.length){state.stage='thumbnails';state.thumbnail=state.thumbnail||0;save();continue;}
      let next=state.file;
      const candidates=[];let plannedBytes=0;
      while(next<backup.files.length&&candidates.length<24&&plannedBytes<4*1024*1024&&Date.now()<deadline){
        const f=backup.files[next++];
        if(f.mime==='application/vnd.google-apps.spreadsheet')continue;
        if(f.mime.indexOf('application/vnd.google-apps.')===0)throw new Error('需另外處理 Google 原生檔案格式：'+f.mime);
        candidates.push(f);plannedBytes+=f.size;
      }
      const batch=downloadMigrationFiles(candidates).map(item=>{
        const f=item.file,bytes=item.bytes;
        const checksum=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(x=>('0'+(x&255).toString(16)).slice(-2)).join('');
        return{checksum:checksum,request:{url:cfg.url,method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token,'x-migration-run':cfg.run},payload:JSON.stringify({kind:'file',key:'file:'+f.id,payload:{id:f.id,mime:f.mime,data:Utilities.base64Encode(bytes)}}),muteHttpExceptions:true}};
      });
      if(batch.length){
        const replies=UrlFetchApp.fetchAll(batch.map(x=>x.request));
        const results=replies.map((r,i)=>{const result=JSON.parse(r.getContentText());if(r.getResponseCode()!==200||!result.ok||result.checksum!==batch[i].checksum)throw new Error('檔案匯入或雜湊核對失敗');return result;});
        state.uploadedFiles+=results.length;state.uploadedBytes+=results.reduce((n,x)=>n+x.bytes,0);
      }
      state.file=next;save();
    }else if(state.stage==='thumbnails'){
      const folderIds=[linkedFaceFolder(),getFaceFolder()].filter(Boolean).map(f=>f.getId());
      const targets=backup.files.filter(f=>folderIds.includes(f.folderId)&&/^image\//.test(f.mime)&&f.size>80000);
      if(state.thumbnail>=targets.length){state.stage='archives';state.archive=state.archive||0;save();continue;}
      const f=targets[state.thumbnail],blob=DriveApp.getFileById(f.id).getThumbnail();
      if(blob)send('thumbnail','thumbnail:'+f.id,{id:f.id,mime:blob.getContentType(),data:Utilities.base64Encode(blob.getBytes())});
      state.thumbnail++;save();
    }else if(state.stage==='archives'){
      if(state.archive>=backup.sheets.length){state.stage='done';save();continue;}
      const meta=backup.sheets[state.archive],sheet=JSON.parse(DriveApp.getFileById(meta.exportId).getBlob().getDataAsString('UTF-8'));
      const copyId=meta.spreadsheetId===backup.spreadsheetIds[0]?backup.databaseCopyId:backup.tasks.find(t=>t.kind==='spreadsheet'&&t.id===meta.spreadsheetId).copyId;
      const frozenSheet=SpreadsheetApp.openById(copyId).getSheetByName(sheet.sheetName);
      const rich=frozenSheet.getDataRange().getRichTextValues(),links=[];
      rich.forEach((row,r)=>row.forEach((cell,c)=>{
        if(!cell)return;
        let offset=0;const runs=[];
        cell.getRuns().forEach(run=>{const text=run.getText(),url=run.getLinkUrl();if(url)runs.push({start:offset,end:offset+text.length,url:url,text:text});offset+=text.length;});
        if(runs.length)links.push({row:r+1,column:c+1,text:cell.getText(),runs:runs});
      }));
      sheet.richTextLinks=links;
      const blob=Utilities.gzip(Utilities.newBlob(JSON.stringify(sheet),MimeType.PLAIN_TEXT,'sheet.json'));
      send('archive','archive:'+sheet.spreadsheetId+':'+sheet.sheetId,{id:sheet.spreadsheetId+':'+sheet.sheetId,mime:'application/gzip',data:Utilities.base64Encode(blob.getBytes())});
      state.archive++;save();
    }
  }
  Logger.log(JSON.stringify({stage:state.stage,sheets:state.sheet,totalSheets:backup.sheets.length,fileCursor:state.file,totalFiles:backup.files.length,uploadedFiles:state.uploadedFiles,uploadedBytes:state.uploadedBytes}));
  return state;
}

/** Uses the script's existing Drive permission. If the Drive REST API is not
 * enabled, the normal authorized DriveApp reader remains available.
 */
function downloadMigrationFiles(files){
  if(!files.length)return[];
  const token=ScriptApp.getOAuthToken();
  const request=(file,suffix)=>({url:'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+suffix,headers:{Authorization:'Bearer '+token},muteHttpExceptions:true});
  const metadata=UrlFetchApp.fetchAll(files.map(f=>request(f,'?fields=id,size,modifiedTime')));
  if(metadata.every(r=>r.getResponseCode()===200)){
    metadata.forEach((r,i)=>{const m=JSON.parse(r.getContentText()),f=files[i];if(Number(m.size)!==f.size||Date.parse(m.modifiedTime)!==Date.parse(f.modified))throw new Error('來源檔案在備份後有變動，請重新核對');});
    const responses=UrlFetchApp.fetchAll(files.map(f=>request(f,'?alt=media')));
    if(responses.every(r=>r.getResponseCode()===200))return responses.map((r,i)=>({file:files[i],bytes:r.getBlob().getBytes()}));
  }
  return files.map(f=>{const original=DriveApp.getFileById(f.id);if(original.getLastUpdated().toISOString()!==f.modified||original.getSize()!==f.size)throw new Error('來源檔案在備份後有變動，請重新核對');return{file:f,bytes:original.getBlob().getBytes()};});
}

/** Temporary migration worker removes itself on completion or repeated errors. */
function scheduleClassroomSupabaseImport() {
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='continueClassroomSupabaseImport'))
    ScriptApp.newTrigger('continueClassroomSupabaseImport').timeBased().everyMinutes(1).create();
  Logger.log('已啟用可續傳的私人匯入工作');
}
function continueClassroomSupabaseImport() {
  const props=PropertiesService.getScriptProperties();
  const stop=()=>ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='continueClassroomSupabaseImport').forEach(t=>ScriptApp.deleteTrigger(t));
  try {
    const state=uploadClassroomToSupabase();
    props.deleteProperty('SUPABASE_IMPORT_ERRORS');
    if(state.stage==='done')stop();
  }catch(error){
    const errors=Number(props.getProperty('SUPABASE_IMPORT_ERRORS')||0)+1;
    props.setProperty('SUPABASE_IMPORT_ERRORS',String(errors));
    if(errors>=5)stop();
    throw error;
  }
}
