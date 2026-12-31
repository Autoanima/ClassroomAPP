/** Final source snapshot. Invoke only after bulk import and preview validation.
 * A bounded maintenance gate and frozen workbook copies prevent split writes.
 */
function startFinalClassroomSync(){
  const props=PropertiesService.getScriptProperties(),pointer=props.getProperty('SUPABASE_FINAL_STATE_ID');
  if(pointer&&Number(props.getProperty('MIGRATION_FREEZE_UNTIL')||0)>Date.now()){
    const existing=JSON.parse(DriveApp.getFileById(pointer).getBlob().getDataAsString('UTF-8'));
    Logger.log(JSON.stringify(existing.report||{stage:existing.stage,sheets:existing.cursor,totalSheets:existing.tasks.length}));return;
  }
  try{return performStartFinalClassroomSync();}
  catch(error){if(!props.getProperty('SUPABASE_ACTIVE_API_URL'))abortClassroomFinalSync();throw error;}
}
function performStartFinalClassroomSync(){
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty('SUPABASE_ACTIVE_API_URL'))throw new Error('正式入口已切換，不能覆蓋新資料');
  const cfg=JSON.parse(props.getProperty('SUPABASE_IMPORT_CONFIG')||'null');
  if(!cfg)throw new Error('缺少私人匯入設定');
  const bulk=JSON.parse(props.getProperty('SUPABASE_IMPORT_CURSOR')||'null');
  if(!bulk||bulk.stage!=='done')throw new Error('完整檔案搬移尚未完成');
  const backup=JSON.parse(DriveApp.getFileById(props.getProperty('CLASSROOM_SUPABASE_BACKUP_STATE_ID')).getBlob().getDataAsString('UTF-8'));
  const triggers=ScriptApp.getProjectTriggers().filter(t=>['dutyTickV2','weeklyCadreTick'].includes(t.getHandlerFunction()));
  const handlers=triggers.map(t=>t.getHandlerFunction());
  props.setProperty('MIGRATION_OLD_TRIGGERS',JSON.stringify(handlers));
  props.setProperty('MIGRATION_FREEZE_UNTIL',String(Date.now()+10*60e3));
  triggers.forEach(t=>ScriptApp.deleteTrigger(t));
  const round=Utilities.getUuid(),folder=DriveApp.getFolderById(backup.folderId);
  const state={round:round,stage:'drain',drainUntil:Date.now()+6*60e3,createdAt:new Date().toISOString(),cursor:0,tasks:[],bookIds:backup.spreadsheetIds,expected:[],folders:[],files:[],folderQueue:[getRootFolder().getId()],folderCursor:0,seenFiles:[],manifest:0,file:0,changedSheets:0,changedFiles:0,verify:0};
  const linked=linkedFaceFolder();if(linked&&!state.folderQueue.includes(linked.getId()))state.folderQueue.push(linked.getId());
  const file=folder.createFile('final-sync_'+round+'.json',JSON.stringify(state),MimeType.PLAIN_TEXT);
  props.setProperty('SUPABASE_FINAL_STATE_ID',file.getId());
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='continueFinalClassroomSync'))ScriptApp.newTrigger('continueFinalClassroomSync').timeBased().everyMinutes(1).create();
  Logger.log(JSON.stringify({stage:state.stage,sheets:state.tasks.length,maintenance:true}));
}
function migrationFinalSend(cfg,kind,key,payload){
  const response=UrlFetchApp.fetch(cfg.url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token,'x-migration-run':cfg.run},payload:JSON.stringify({kind:kind,key:key,payload:payload}),muteHttpExceptions:true});
  const result=JSON.parse(response.getContentText());
  if(response.getResponseCode()!==200||!result.ok)throw new Error('最終同步失敗：'+kind+' / HTTP '+response.getResponseCode());
  return result;
}
function migrationValueHash(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(value),Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');}
function continueFinalClassroomSync(){
  const props=PropertiesService.getScriptProperties();
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try{const result=performFinalClassroomSync();props.deleteProperty('SUPABASE_FINAL_ERRORS');return result;}
  catch(error){const count=Number(props.getProperty('SUPABASE_FINAL_ERRORS')||0)+1;props.setProperty('SUPABASE_FINAL_ERRORS',String(count));if(count>=3)abortClassroomFinalSync();throw error;}
  finally{lock.releaseLock();}
}
function performFinalClassroomSync(){
  const props=PropertiesService.getScriptProperties(),pointer=props.getProperty('SUPABASE_FINAL_STATE_ID');
  if(!pointer)throw new Error('尚未建立最終快照');
  const stateFile=DriveApp.getFileById(pointer),state=JSON.parse(stateFile.getBlob().getDataAsString('UTF-8'));
  if(state.stage==='done'){Logger.log(JSON.stringify(state.report));return;}
  if(Number(props.getProperty('MIGRATION_FREEZE_UNTIL')||0)<Date.now()&&!props.getProperty('SUPABASE_ACTIVE_API_URL'))throw new Error('同步保護已逾時，必須重新建立最終快照');
  props.setProperty('MIGRATION_FREEZE_UNTIL',String(Date.now()+10*60e3));
  const cfg=JSON.parse(props.getProperty('SUPABASE_IMPORT_CONFIG'));
  const backup=JSON.parse(DriveApp.getFileById(props.getProperty('CLASSROOM_SUPABASE_BACKUP_STATE_ID')).getBlob().getDataAsString('UTF-8'));
  const previous=Object.fromEntries(backup.files.map(f=>[f.id,f]));
  const deadline=Date.now()+45000,send=(kind,key,value)=>migrationFinalSend(cfg,kind,'final:'+state.round+':'+key,value);
  const save=()=>stateFile.setContent(JSON.stringify(state));
  while(Date.now()<deadline&&state.stage!=='done'){
    if(state.stage==='drain'){
      if(Date.now()<state.drainUntil){save();break;}
      const round=state.round,folder=DriveApp.getFolderById(backup.folderId);
  const config=Object.assign({},CONFIG,{SHEET_ID:getSS().getId(),GOOGLE_SOURCE_URL:'https://script.google.com/macros/s/AKfycbxx3fbtNORxbXP7M0pywVkVNcDi9vKiqggLWVckq6xJlbVOTx9-btsNRDXFgmj749VLFQ/exec'});
  const properties=props.getProperties();Object.keys(properties).forEach(k=>{if(/^(SUPABASE_|CLASSROOM_SUPABASE_|MIGRATION_)/.test(k))delete properties[k];});
  const cache=CacheService.getScriptCache(),cacheEntries=[],keys=[];
  arenaRows().forEach(x=>[x.a,x.b].forEach(k=>{keys.push(['ar:rd:'+x.id+':'+k,1800],['ar:pg:'+x.id+':'+k,3600]);}));
  hwRows().forEach(x=>keys.push(['hw:remind:'+x.id,600]));
  keys.forEach(([key,seconds])=>{const value=cache.get(key);if(value!==null)cacheEntries.push({key:key,value:value,expires_at:new Date(Date.now()+seconds*1000).toISOString()});});
  const settings={config:config,properties:properties,cache:cacheEntries,replaceProperties:true,capturedAt:state.createdAt};
  folder.createFile('final-settings_'+round+'.json',JSON.stringify(settings),MimeType.PLAIN_TEXT);
  migrationFinalSend(cfg,'settings','final:'+round+':settings',settings);
  state.bookIds.forEach(id=>{
    const original=SpreadsheetApp.openById(id),copy=DriveApp.getFileById(id).makeCopy('最終切換前_'+original.getName()+'_'+round,folder);
    original.getSheets().forEach(sh=>state.tasks.push({book:id,bookName:original.getName(),timezone:original.getSpreadsheetTimeZone(),copy:copy.getId(),sheet:sh.getSheetId(),name:sh.getName(),row:0}));
  });
      state.stage='sheets';save();
    }else if(state.stage==='sheets'){
      if(state.cursor>=state.tasks.length){state.stage='scan';save();continue;}
      const task=state.tasks[state.cursor],sh=SpreadsheetApp.openById(task.copy).getSheetByName(task.name),range=sh.getDataRange();
      const values=range.getValues().map(r=>r.map(encodeMigrationCell)),id=task.book+':'+task.sheet;
      const expected={id:id,rows:values.length,hash:migrationValueHash(values)};
      if(!task.checked){
        const check=send('verifySheet','probe:'+id,expected);task.changed=!check.match;task.checked=true;
        state.expected.push(expected);if(task.changed)state.changedSheets++;save();
      }
      while(task.changed&&task.row<values.length&&Date.now()<deadline){
        let end=Math.min(task.row+1000,values.length);
        while(end>task.row+1&&JSON.stringify(values.slice(task.row,end)).length>750000)end=Math.max(task.row+1,Math.floor((task.row+end)/2));
        send('sheet','sheet:'+id+':'+task.row+':'+end,{spreadsheetId:task.book,spreadsheetName:task.bookName,sheetId:task.sheet,sheetName:task.name,timezone:task.timezone,capturedAt:state.createdAt,startRow:task.row+1,totalRows:values.length,totalColumns:values[0].length,values:values.slice(task.row,end)});
        task.row=end;save();
      }
      if(!task.changed||task.row>=values.length){
        if(task.changed&&!task.archived){
          const payload={spreadsheetId:task.book,spreadsheetName:task.bookName,sheetId:task.sheet,sheetName:task.name,timezone:task.timezone,capturedAt:state.createdAt,values:values,displayValues:range.getDisplayValues(),formulas:range.getFormulas(),numberFormats:range.getNumberFormats()};
          const blob=Utilities.gzip(Utilities.newBlob(JSON.stringify(payload),MimeType.PLAIN_TEXT));
          send('archive','archive:'+id,{id:id,mime:'application/gzip',data:Utilities.base64Encode(blob.getBytes())});task.archived=true;
        }
        state.cursor++;save();
      }
    }else if(state.stage==='scan'){
      if(state.folderCursor>=state.folderQueue.length){state.stage='manifest';save();continue;}
      const id=state.folderQueue[state.folderCursor],folder=DriveApp.getFolderById(id);
      const parents=folder.getParents();state.folders.push({id:id,name:folder.getName(),parentId:parents.hasNext()?parents.next().getId():null});
      const children=folder.getFolders();while(children.hasNext()){const child=children.next().getId();if(!state.folderQueue.includes(child))state.folderQueue.push(child);}
      const files=folder.getFiles();while(files.hasNext()){
        const f=files.next();if(state.seenFiles.includes(f.getId()))continue;state.seenFiles.push(f.getId());
        state.files.push({id:f.getId(),folderId:id,name:f.getName(),mime:f.getMimeType(),size:f.getSize(),modified:f.getLastUpdated().toISOString()});
      }
      state.folderCursor++;save();
    }else if(state.stage==='manifest'){
      send('manifest','manifest:'+state.manifest,{files:state.files.slice(state.manifest,state.manifest+100),folders:state.manifest===0?state.folders:[]});state.manifest+=100;
      if(state.manifest>=state.files.length)state.stage='files';save();
    }else if(state.stage==='files'){
      if(state.file>=state.files.length){state.stage='verify';save();continue;}
      const f=state.files[state.file],old=previous[f.id];
      if(f.mime!=='application/vnd.google-apps.spreadsheet'&&(!old||old.modified!==f.modified||old.size!==f.size)){
        const bytes=downloadMigrationFiles([f])[0].bytes;
        const result=send('file','file:'+f.id,{id:f.id,mime:f.mime,data:Utilities.base64Encode(bytes)});
        const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
        if(result.checksum!==hash)throw new Error('最終檔案雜湊不一致');state.changedFiles++;
      }
      state.file++;
      if(state.file%200===0||Date.now()>=deadline||state.file>=state.files.length)save();
    }else if(state.stage==='verify'){
      if(state.verify<state.expected.length){
        const expected=state.expected[state.verify];if(!send('verifySheet','verify:'+expected.id,expected).match)throw new Error('最終工作表內容不一致');state.verify++;save();continue;
      }
      send('finalManifest','complete',{bookIds:state.bookIds,sheetIds:state.expected.map(x=>x.id),fileIds:state.files.map(x=>x.id)});
      state.stage='sourceVerify';state.sourceVerify=0;save();
    }else if(state.stage==='sourceVerify'){
      if(state.sourceVerify<state.tasks.length){
        const task=state.tasks[state.sourceVerify],sh=SpreadsheetApp.openById(task.book).getSheetByName(task.name),expected=state.expected.find(x=>x.id===task.book+':'+task.sheet);
        if(!sh||migrationValueHash(sh.getDataRange().getValues().map(r=>r.map(encodeMigrationCell)))!==expected.hash)throw new Error('原始工作表在快照後有變動，需重新同步');
        state.sourceVerify++;save();continue;
      }
      state.stage='activate';save();
    }else if(state.stage==='activate'){
      const url=cfg.url.replace(/classroom-import$/,'classroom-api');
      // Forward first: any interruption now stays on the new endpoint and cannot fork writes back to Google.
      props.setProperty('SUPABASE_ACTIVE_API_URL',url);
      const health=JSON.parse(UrlFetchApp.fetch(url).getContentText());
      if(!health.active)send('activate','activate',{round:state.round,bookIds:state.bookIds,expected:state.expected,fileIds:state.files.map(x=>x.id)});
      const confirmed=JSON.parse(UrlFetchApp.fetch(url).getContentText());if(!confirmed.ok||!confirmed.active)throw new Error('新後端尚未啟用，已保留轉接避免分岔');
      props.deleteProperty('MIGRATION_FREEZE_UNTIL');
      state.stage='done';state.completedAt=new Date().toISOString();
      state.report={stage:'done',active:true,forwardingOldClients:true,sheets:state.expected.length,rows:state.expected.reduce((n,x)=>n+x.rows,0),files:state.files.length,changedSheets:state.changedSheets,changedFiles:state.changedFiles,verifiedSheets:state.verify,sourceVerifiedSheets:state.sourceVerify,completedAt:state.completedAt};
      save();ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='continueFinalClassroomSync').forEach(t=>ScriptApp.deleteTrigger(t));
    }
  }
  Logger.log(JSON.stringify(state.report||{stage:state.stage,sheets:state.cursor,totalSheets:state.tasks.length,verifiedSheets:state.verify}));
}
function activateClassroomSupabase(){
  const props=PropertiesService.getScriptProperties();
  if(Number(props.getProperty('MIGRATION_FREEZE_UNTIL')||0)<Date.now())throw new Error('同步保護已逾時，請重新建立最終快照');
  const state=JSON.parse(DriveApp.getFileById(props.getProperty('SUPABASE_FINAL_STATE_ID')).getBlob().getDataAsString('UTF-8'));
  if(state.stage!=='done'||state.verify!==state.tasks.length)throw new Error('最終資料尚未全部核對完成');
  const cfg=JSON.parse(props.getProperty('SUPABASE_IMPORT_CONFIG')),url=cfg.url.replace(/classroom-import$/,'classroom-api');
  const health=JSON.parse(UrlFetchApp.fetch(url).getContentText());if(!health.ok||!health.active)throw new Error('新後端尚未啟用');
  props.setProperty('SUPABASE_ACTIVE_API_URL',url);props.deleteProperty('MIGRATION_FREEZE_UNTIL');
  Logger.log(JSON.stringify({active:true,forwardingOldClients:true,finalSnapshot:state.round}));
}
function abortClassroomFinalSync(){
  const props=PropertiesService.getScriptProperties();if(props.getProperty('SUPABASE_ACTIVE_API_URL'))throw new Error('正式切換後不可直接退回舊資料');
  props.deleteProperty('MIGRATION_FREEZE_UNTIL');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='continueFinalClassroomSync').forEach(t=>ScriptApp.deleteTrigger(t));
  const handlers=JSON.parse(props.getProperty('MIGRATION_OLD_TRIGGERS')||'[]');
  handlers.forEach(handler=>{if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()===handler))ScriptApp.newTrigger(handler).timeBased().everyHours(1).create();});
  Logger.log('已解除同步保護，原站繼續運作');
}
