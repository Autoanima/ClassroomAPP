/** Uses existing session signatures; prints no names, passwords, IDs or sessions. */
function verifyClassroomRoles(){
  const p=PropertiesService.getScriptProperties(),cfg=JSON.parse(p.getProperty('SUPABASE_IMPORT_CONFIG'));
  const url=cfg.url.replace(/classroom-import$/,'classroom-api');
  const health=JSON.parse(UrlFetchApp.fetch(url).getContentText());
  if(health.active)throw new Error('權限模擬僅能於切換前執行');
  const students=getStudents().students,student=students.find(k=>!canScoreKey(k)),cadre=scoringKeys()[0];
  if(!student||!cadre)throw new Error('缺少可驗證的學生或幹部');
  const sessions={student:newSession('S',student),cadre:newSession('C',cadre),guest:newSession('G','任課老師')};
  const cases=[
    ['student','getSeats',true],['student','getHomework',true],['student','getPets',true],
    ['student','shopState',true],['student','rankInfo',true],['cadre','getPoints',true],
    ['cadre','getRoster',true],['guest','getSeats',true],['guest','getFaces',true],
    ['guest','getLeave',false],['guest','setDuty',false],['student','addPoints',false],
    ['invalid','getSeats',false]
  ];
  const results=[];
  for(const [role,action,expected] of cases){
    const response=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token,'x-migration-run':cfg.run},payload:JSON.stringify({action:action,sid:sessions[role]||'invalid-session',days:7}),muteHttpExceptions:true});
    const body=JSON.parse(response.getContentText());
    results.push({role:role,action:action,expected:expected,ok:response.getResponseCode()===200&&body.ok===expected});
  }
  Logger.log(JSON.stringify({passed:results.filter(x=>x.ok).length,total:results.length,results:results}));
}

function classroomMigrationStatus(){
  const p=PropertiesService.getScriptProperties(),id=p.getProperty('SUPABASE_FINAL_STATE_ID');
  const final=id?JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8')):null;
  Logger.log(JSON.stringify({bulk:JSON.parse(p.getProperty('SUPABASE_IMPORT_CURSOR')||'null'),freeze:Number(p.getProperty('MIGRATION_FREEZE_UNTIL')||0),forwarding:!!p.getProperty('SUPABASE_ACTIVE_API_URL'),errors:Number(p.getProperty('SUPABASE_FINAL_ERRORS')||0),final:final&&(final.report||{stage:final.stage,sheets:final.cursor,totalSheets:final.tasks.length,file:final.file,totalFiles:final.files.length,verified:final.verify}),triggers:ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction())}));
}

/** Detect direct spreadsheet edits made while app writes were paused. */
function verifyFinalClassroomSource(){
  const p=PropertiesService.getScriptProperties();
  if(Number(p.getProperty('MIGRATION_FREEZE_UNTIL')||0)<Date.now())throw new Error('同步保護已逾時');
  const s=JSON.parse(DriveApp.getFileById(p.getProperty('SUPABASE_FINAL_STATE_ID')).getBlob().getDataAsString('UTF-8'));
  if(s.stage!=='done')throw new Error('最終同步尚未完成');
  for(const task of s.tasks){
    const sh=SpreadsheetApp.openById(task.book).getSheetByName(task.name);
    const expected=s.expected.find(x=>x.id===task.book+':'+task.sheet);
    if(!sh||migrationValueHash(sh.getDataRange().getValues().map(r=>r.map(encodeMigrationCell)))!==expected.hash)throw new Error('原始工作表在快照後有變動，需重新同步');
  }
  p.setProperty('MIGRATION_FREEZE_UNTIL',String(Date.now()+10*60e3));
  Logger.log(JSON.stringify({ok:true,originalSheetsVerified:s.tasks.length,final:s.report}));
}

function verifyClassroomCutover(){
  const p=PropertiesService.getScriptProperties(),next=p.getProperty('SUPABASE_ACTIVE_API_URL');
  if(!next)throw new Error('舊入口尚未轉接');
  const old='https://script.google.com/macros/s/AKfycbxx3fbtNORxbXP7M0pywVkVNcDi9vKiqggLWVckq6xJlbVOTx9-btsNRDXFgmj749VLFQ/exec';
  const results=[];
  for(const action of ['ping','getStudents','getRoster','getSeats']){
    const response=UrlFetchApp.fetchAll([old,next].map(url=>({url:url,method:'post',contentType:'application/json',payload:JSON.stringify({action:action,token:CONFIG.TOKEN}),muteHttpExceptions:true})));
    const bodies=response.map(r=>JSON.parse(r.getContentText()));
    results.push({action:action,ok:response.every(r=>r.getResponseCode()===200)&&bodies.every(x=>x.ok)&&migrationValueHash(bodies[0])===migrationValueHash(bodies[1])&&(action!=='ping'||bodies[0].backend==='supabase')});
  }
  Logger.log(JSON.stringify({passed:results.filter(x=>x.ok).length,total:results.length,oldEntryForwarding:results[0].ok,results:results}));
}
