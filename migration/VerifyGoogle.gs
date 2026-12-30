/** Tests the new backend without publishing credentials or private responses. */
function verifyClassroomSupabase() {
  const props=PropertiesService.getScriptProperties();
  const cfg=JSON.parse(props.getProperty('SUPABASE_IMPORT_CONFIG')||'null');
  if(!cfg)throw new Error('尚未設定私人匯入連線');
  const url=cfg.url.replace(/classroom-import$/,'classroom-api');
  const tests=[
    {action:'ping'},{action:'getStudents'},{action:'getRoster'},{action:'getSeats'},
    {action:'getHomework'},{action:'getLeave'},{action:'getDuty'},{action:'getLunch'},
    {action:'getLunchHistory'},{action:'getBoard'},{action:'getMail'},{action:'rankInfo'},
    {action:'getTimetable'},{action:'pointsBoard'},{action:'investState'},
    {action:'arenaState'},{action:'selState'},
    {action:'classControl',command:{act:'duty'}},
    {action:'getFaces',have:{}},{action:'getPets'},{action:'shopState'},
    {action:'getFund'},{action:'getGiftBoxes'},{action:'getPacks'},
    {action:'getDrawLog'},{action:'getDrawFx'},{action:'getCheckLive'},
    {action:'getCheckins'},{action:'getFeatureNotes'},
    {action:'classControl',command:{act:'jobs'}},
  ];
  const card=leaveRows().find(x=>x.cards.length);if(card)tests.push({action:'getLeaveCard',fid:card.cards[0]});
  const results=[];
  for(let start=0;start<tests.length;start+=4){
    const batch=tests.slice(start,start+4),responses=UrlFetchApp.fetchAll(batch.map(test=>({url:url,method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token,'x-migration-run':cfg.run},payload:JSON.stringify(Object.assign({token:CONFIG.TOKEN},test)),muteHttpExceptions:true})));
    responses.forEach((response,index)=>{
      let body;try{body=JSON.parse(response.getContentText());}catch(error){body={error:'非 JSON 回應'};}
      results.push({action:batch[index].action,status:response.getResponseCode(),ok:body.ok===true,error:body.ok===true?'':String(body.error||'未回傳成功狀態'),bytes:response.getContentText().length});
    });
  }
  const report={at:new Date().toISOString(),passed:results.filter(x=>x.ok).length,total:results.length,results:results};
  const backup=JSON.parse(DriveApp.getFileById(props.getProperty('CLASSROOM_SUPABASE_BACKUP_STATE_ID')).getBlob().getDataAsString('UTF-8'));
  DriveApp.getFolderById(backup.folderId).createFile('native-verification_'+Date.now()+'.json',JSON.stringify(report),MimeType.PLAIN_TEXT);
  Logger.log(JSON.stringify(report));
}
