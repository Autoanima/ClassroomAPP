const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const original=fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8');
const block=/const CONFIG = \{[\s\S]*?^\};/m;
if(!block.test(original))throw Error('CONFIG boundary changed; inspect before rebuilding');
const services=['SpreadsheetApp','DriveApp','PropertiesService','CacheService','LockService','ScriptApp','Utilities','UrlFetchApp','ContentService','MimeType','Logger','Date','Math'];
const dispatch=/function legacyDoPost\(/.test(original)?'legacyDoPost':'doPost';
let domain=original.replace(block,'');
function replaceOnce(before,after){if(!domain.includes(before))throw Error('Native query boundary changed: '+before);domain=domain.replace(before,after);}
replaceOnce('function mailRows() {','function mailRows(filter) {\n  if(services.ClassroomData)return services.ClassroomData.mailRows(filter);');
replaceOnce('mailRows().find(x => x.id === String(id) && x.to === me)','mailRows({id:String(id),to:me}).find(x => x.id === String(id) && x.to === me)');
replaceOnce('return mailRows().filter(m => m.to === me && m.t >= since','return mailRows({to:me,since:new Date(since).toISOString()}).filter(m => m.to === me && m.t >= since');
replaceOnce('mailRows().filter(m => m.from === me && ymd(new Date(m.t)) === today)','mailRows({from:me,since:new Date(today).toISOString()}).filter(m => m.from === me && ymd(new Date(m.t)) === today)');
const bootstrap=`
function nativeBootstrap(authRequest){
  const auth=authorizeRequest(Object.assign({},authRequest,{action:'getSeats'}));if(!auth.ok)return auth;
  const bundle={ok:true};
  for(const [key,action] of Object.entries({students:'getStudents',roster:'getRoster',seats:'getSeats',leaves:'cleanLeaves',duty:'getDuty'})){
    if(!authorizeRequest(Object.assign({},authRequest,{action})).ok)continue;
    bundle[key]=JSON.parse(${dispatch}({postData:{contents:JSON.stringify(Object.assign({},authRequest,{action}))}}).text);
  }
  if(auth.who.role!=='G')bundle.controlDuty=JSON.parse(${dispatch}({postData:{contents:JSON.stringify(Object.assign({},authRequest,{action:'classControl',command:{act:'duty'}}))}}).text);
  return Object.values(bundle).some(value=>value&&value.ok===false)?{ok:false,error:'啟動資料暫時無法讀取'}:bundle;
}
if(request.action==='bootstrap')return nativeBootstrap(request);
const output=${dispatch}({postData:{contents:JSON.stringify(request)}});
if(request.action==='login'&&request.includeBootstrap===true){
  const result=JSON.parse(output.text);
  if(result.ok)result.bootstrap=nativeBootstrap(result.role==='teacher'?{token:request.pw}:{sid:result.sid});
  return result;
}
return output;
`;
const source='// Generated from gas/Code.gs by migration/build-backend.cjs. No private configuration.\nexport function runClassroom(services,config,request,handler){\nconst {'+services.join(',')+'}=services;\nconst CONFIG=config;\n'+domain+'\nif(handler==="__authorize")return authorizeRequest(request);\nif(handler){const handlers={dutyTickV2,weeklyCadreTick,investTick,lunchTick,petTick,leaveTick,cleanBonusTick};if(!handlers[handler])throw Error("Unknown scheduled job");return handlers[handler]();}\n'+bootstrap+'\n}\n';
fs.writeFileSync(path.join(root,'supabase/functions/classroom-api/domain.mjs'),source);
console.log(JSON.stringify({bytes:Buffer.byteLength(source),actions:[...new Set([...original.matchAll(/case '([^']+)':/g)].map(x=>x[1]))].length}));
