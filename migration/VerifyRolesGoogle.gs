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
