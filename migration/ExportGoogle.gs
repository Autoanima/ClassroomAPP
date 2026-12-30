/**
 * 在原 Apps Script 專案執行 backupClassroomForSupabase。
 * 每次最多處理約 45 秒；重複執行會接續進度。
 * 備份存於新建的私人 Drive 資料夾，只在執行記錄列出摘要。
 */
function backupClassroomForSupabase() {
  const props=PropertiesService.getScriptProperties();
  const pointer='CLASSROOM_SUPABASE_BACKUP_STATE_ID';
  let state;
  const existing=props.getProperty(pointer);
  if(existing)state=JSON.parse(DriveApp.getFileById(existing).getBlob().getDataAsString('UTF-8'));
  if(!state){
    const now=new Date(),stamp=Utilities.formatDate(now,CONFIG.TIMEZONE,'yyyyMMdd_HHmmss');
    const folder=DriveApp.createFolder('ClassroomAPP_Supabase_遷移備份_'+stamp);
    const database=getSS(),properties=props.getProperties();
    delete properties[pointer];
    folder.createFile('private-settings.json',JSON.stringify({version:1,capturedAt:now.toISOString(),config:CONFIG,properties}),MimeType.PLAIN_TEXT);
    const copy=DriveApp.getFileById(database.getId()).makeCopy('主要試算表完整備份_'+stamp,folder);
    state={version:1,createdAt:now.toISOString(),folderId:folder.getId(),databaseCopyId:copy.getId(),cursor:0,tasks:[],spreadsheetIds:[],folderIds:[],fileIds:[],sheets:[],files:[],errors:[]};
    queueMigrationSpreadsheet(state,database.getId());
    const external=properties.OUTDOOR_SHEET_ID||CONFIG.OUTDOOR_SHEET_ID;
    if(external)queueMigrationSpreadsheet(state,external);
    queueMigrationFolder(state,getRootFolder().getId());
    const faces=properties.FACE_LINK_ID||CONFIG.FACE_FOLDER_ID;
    if(faces)queueMigrationFolder(state,faces);
    const file=folder.createFile('backup-state.json',JSON.stringify(state),MimeType.PLAIN_TEXT);
    props.setProperty(pointer,file.getId());
  }
  const deadline=Date.now()+45000,folder=DriveApp.getFolderById(state.folderId);
  while(state.cursor<state.tasks.length && Date.now()<deadline){
    const task=state.tasks[state.cursor];
    try {
      if(task.kind==='spreadsheet'){
        const ss=SpreadsheetApp.openById(task.id);
        if(task.id!==getSS().getId() && !task.copyId)task.copyId=DriveApp.getFileById(task.id).makeCopy(ss.getName()+'_完整備份',folder).getId();
        const sheets=ss.getSheets();
        task.next=task.next||0;
        while(task.next<sheets.length && Date.now()<deadline){
          const sheet=sheets[task.next],range=sheet.getDataRange();
          const values=range.getValues().map(row=>row.map(encodeMigrationCell));
          const payload={version:1,spreadsheetId:ss.getId(),spreadsheetName:ss.getName(),sheetId:sheet.getSheetId(),sheetName:sheet.getName(),timezone:ss.getSpreadsheetTimeZone(),capturedAt:new Date().toISOString(),values,displayValues:range.getDisplayValues(),formulas:range.getFormulas(),numberFormats:range.getNumberFormats()};
          const name='sheet_'+ss.getId()+'_'+sheet.getSheetId()+'.json';
          const out=folder.createFile(name,JSON.stringify(payload),MimeType.PLAIN_TEXT);
          state.sheets.push({spreadsheetId:ss.getId(),sheetId:sheet.getSheetId(),name:sheet.getName(),rows:sheet.getLastRow(),columns:sheet.getLastColumn(),exportId:out.getId(),bytes:out.getSize()});
          task.next++;
        }
        if(task.next===sheets.length)state.cursor++;
      }else{
        const source=DriveApp.getFolderById(task.id);
        if(!task.foldersQueued){
          const children=source.getFolders();
          while(children.hasNext())queueMigrationFolder(state,children.next().getId());
          task.foldersQueued=true;
        }
        const files=task.token?DriveApp.continueFileIterator(task.token):source.getFiles();
        while(files.hasNext() && Date.now()<deadline){
          const file=files.next(),id=file.getId();
          if(state.fileIds.includes(id))continue;
          state.fileIds.push(id);
          const mime=file.getMimeType();
          state.files.push({id,name:file.getName(),mime,folderId:task.id,size:file.getSize(),modified:file.getLastUpdated().toISOString()});
          if(mime===MimeType.GOOGLE_SHEETS)queueMigrationSpreadsheet(state,id);
        }
        if(files.hasNext())task.token=files.getContinuationToken();
        else{delete task.token;state.cursor++;}
      }
    }catch(error){
      state.errors.push({task:{kind:task.kind,id:task.id},message:String(error),at:new Date().toISOString()});
      state.cursor++;
    }
  }
  state.updatedAt=new Date().toISOString();
  state.finished=state.cursor>=state.tasks.length;
  const report={finished:state.finished,completedTasks:state.cursor,totalTasks:state.tasks.length,sheets:state.sheets.length,files:state.files.length,fileBytes:state.files.reduce((sum,file)=>sum+file.size,0),exportBytes:state.sheets.reduce((sum,sheet)=>sum+sheet.bytes,0),errors:state.errors.length,backupFolder:'https://drive.google.com/drive/folders/'+state.folderId};
  state.report=report;
  DriveApp.getFileById(props.getProperty(pointer)).setContent(JSON.stringify(state));
  Logger.log(JSON.stringify(report));
  return report;
}
function queueMigrationSpreadsheet(state,id){
  if(!state.spreadsheetIds.includes(id)){state.spreadsheetIds.push(id);state.tasks.push({kind:'spreadsheet',id});}
}
function queueMigrationFolder(state,id){
  if(!state.folderIds.includes(id)){state.folderIds.push(id);state.tasks.push({kind:'folder',id});}
}
function encodeMigrationCell(value){
  return value instanceof Date?{$type:'date',value:value.toISOString()}:value;
}
