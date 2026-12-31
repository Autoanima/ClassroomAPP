const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');

function resume(values,start){
  let now=1000,saved,request;
  const task={book:'book',bookName:'Classroom',timezone:'Asia/Taipei',copy:'copy',sheet:1,name:'history',row:start,checked:true,changed:true,archived:true};
  const state={round:'round',createdAt:'2026-12-30T00:00:00Z',stage:'sheets',cursor:0,tasks:[task],expected:[],files:[]};
  const props={SUPABASE_FINAL_STATE_ID:'state',SUPABASE_IMPORT_CONFIG:JSON.stringify({url:'https://example.invalid',token:'test',run:'test'}),CLASSROOM_SUPABASE_BACKUP_STATE_ID:'backup',MIGRATION_FREEZE_UNTIL:'999999'};
  class TestDate extends Date{static now(){return now;}}
  const context=vm.createContext({Date:TestDate,Logger:{log(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})},
    encodeMigrationCell:x=>x,
    DriveApp:{getFileById:id=>({getBlob:()=>({getDataAsString:()=>JSON.stringify(id==='state'?state:{files:[]})}),setContent:text=>{saved=JSON.parse(text);if(saved.tasks[0].row>start)now=50000;}})},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>({getDataRange:()=>({getValues:()=>values})})})},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,value)=>[...crypto.createHash('sha256').update(value).digest()]},
    UrlFetchApp:{fetch:(_,options)=>{request=JSON.parse(options.payload);return{getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};}}
  });
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../migration/FinalSyncGoogle.gs'),'utf8'),context);
  vm.runInContext('performFinalClassroomSync()',context);
  return{saved,request};
}

test('final sync resumes old 250-row progress and preserves the exact remaining row range',async()=>{
  const values=Array.from({length:1201},(_,i)=>[i,'row-'+i]),{request,saved}=resume(values,250);
  assert.equal(request.payload.startRow,251);
  assert.deepEqual(request.payload.values,values.slice(250));
  assert.equal(saved.tasks[0].row,1201);
  assert.equal(saved.cursor,1);
  assert.ok(request.key.endsWith(':250:1201'));
  const {validatePayload}=await import('../supabase/functions/classroom-import/validate.mjs');
  assert.equal(validatePayload('sheet',request.payload),request.payload);
});

test('final sync bounds large Chinese payloads and saves an exact continuation point',()=>{
  const values=Array.from({length:2200},(_,i)=>[i,'字'.repeat(2000)]),{request,saved}=resume(values,250);
  assert.ok(JSON.stringify(request.payload.values).length<=750000);
  assert.deepEqual(request.payload.values,values.slice(250,saved.tasks[0].row));
  assert.equal(saved.cursor,0);
  assert.equal(request.payload.startRow,251);
  assert.ok(saved.tasks[0].row>250&&saved.tasks[0].row<1250);
});

test('unchanged files resume from a saved offset and checkpoint before the worker deadline',()=>{
  let now=1000,saved;
  const files=Array.from({length:1469},(_,i)=>({id:String(i),mime:'image/jpeg',modified:'2026-12-30T00:00:00Z',size:10}));
  const state={stage:'files',file:550,files,tasks:[],expected:[]};
  const p={SUPABASE_FINAL_STATE_ID:'state',SUPABASE_IMPORT_CONFIG:'{}',CLASSROOM_SUPABASE_BACKUP_STATE_ID:'backup',MIGRATION_FREEZE_UNTIL:'999999'};
  class TestDate extends Date{static now(){return now;}}
  const context=vm.createContext({Date:TestDate,Logger:{log(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k],setProperty:(k,v)=>p[k]=v})},
    DriveApp:{getFileById:id=>({getBlob:()=>({getDataAsString:()=>JSON.stringify(id==='state'?state:{files})}),setContent:text=>{saved=JSON.parse(text);now=50000;}})}
  });
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../migration/FinalSyncGoogle.gs'),'utf8'),context);
  vm.runInContext('performFinalClassroomSync()',context);
  assert.equal(saved.file,600);
  assert.equal(saved.stage,'files');
  assert.deepEqual(saved.files,files);
});

test('automatic cutover forwards first and recovers a lost activation response without reopening Google writes',()=>{
  const state={round:'round',stage:'activate',tasks:[{}],expected:[{id:'sheet',rows:2,hash:'a'.repeat(64)}],bookIds:['book'],files:[{id:'file'}],verify:1,sourceVerify:1};
  const p={SUPABASE_FINAL_STATE_ID:'state',SUPABASE_IMPORT_CONFIG:JSON.stringify({url:'https://example.invalid/classroom-import'}),CLASSROOM_SUPABASE_BACKUP_STATE_ID:'backup',MIGRATION_FREEZE_UNTIL:String(Date.now()+600000)};
  let active=false,saved,attempts=0;
  const context=vm.createContext({Logger:{log(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k],setProperty:(k,v)=>p[k]=v,deleteProperty:k=>delete p[k]})},
    DriveApp:{getFileById:id=>({getBlob:()=>({getDataAsString:()=>JSON.stringify(id==='state'?state:{files:[]})}),setContent:text=>saved=JSON.parse(text)})},
    ScriptApp:{getProjectTriggers:()=>[]},UrlFetchApp:{fetch:(url,options)=>{
      if(!options)return{getContentText:()=>JSON.stringify({ok:true,active})};
      assert.equal(p.SUPABASE_ACTIVE_API_URL,'https://example.invalid/classroom-api');
      assert.equal(JSON.parse(options.payload).kind,'activate');attempts++;active=true;throw Error('Lost response');
    }}
  });
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../migration/FinalSyncGoogle.gs'),'utf8'),context);
  assert.throws(()=>vm.runInContext('performFinalClassroomSync()',context),/Lost response/);
  assert.equal(p.SUPABASE_ACTIVE_API_URL,'https://example.invalid/classroom-api');
  vm.runInContext('performFinalClassroomSync()',context);
  assert.equal(attempts,1);assert.equal(saved.stage,'done');assert.equal(saved.report.active,true);assert.equal(p.MIGRATION_FREEZE_UNTIL,undefined);
});

test('another final-sync trigger cannot run while its predecessor holds the script lock',()=>{
  let attempted=false;
  const context=vm.createContext({PropertiesService:{getScriptProperties:()=>({})},LockService:{getScriptLock:()=>({tryLock:()=>false})},DriveApp:{getFileById:()=>{attempted=true;throw Error('Concurrent worker');}}});
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../migration/FinalSyncGoogle.gs'),'utf8'),context);
  vm.runInContext('continueFinalClassroomSync()',context);assert.equal(attempted,false);
});
