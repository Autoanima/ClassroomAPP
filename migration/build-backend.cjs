const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const original=fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8');
const block=/const CONFIG = \{[\s\S]*?^\};/m;
if(!block.test(original))throw Error('CONFIG boundary changed; inspect before rebuilding');
const services=['SpreadsheetApp','DriveApp','PropertiesService','CacheService','LockService','ScriptApp','Utilities','UrlFetchApp','ContentService','MimeType','Logger','Date','Math'];
const source='// Generated from gas/Code.gs by migration/build-backend.cjs. No private configuration.\nexport function runClassroom(services,config,request,handler){\nconst {'+services.join(',')+'}=services;\nconst CONFIG=config;\n'+original.replace(block,'')+'\nif(handler){const handlers={dutyTickV2,weeklyCadreTick,investTick,lunchTick,petTick,leaveTick,cleanBonusTick};if(!handlers[handler])throw Error("Unknown scheduled job");return handlers[handler]();}\nreturn doPost({postData:{contents:JSON.stringify(request)}});\n}\n';
fs.writeFileSync(path.join(root,'supabase/functions/classroom-api/domain.mjs'),source);
console.log(JSON.stringify({bytes:Buffer.byteLength(source),actions:[...new Set([...original.matchAll(/case '([^']+)':/g)].map(x=>x[1]))].length}));
