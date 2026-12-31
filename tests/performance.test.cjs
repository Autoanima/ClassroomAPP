const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createStartupCache}=require('../js/startup-cache.js');
const queries=import('../supabase/functions/classroom-api/query-data.mjs');
const runtimeModule=import('../supabase/functions/classroom-api/runtime.mjs');
const bundle=()=>({ok:true,seats:{ok:true,seats:{one:'a'}},leaves:{ok:true,date:'2026/12/31',leaves:{}},controlDuty:{ok:true,today:{list:['a']}}});

test('startup shares one bundle, clones data, respects day and identity',async()=>{
 let now=100,calls=0;const c=createStartupCache({now:()=>now});
 await Promise.all([c.prepare('teacher',async()=>{calls++;return bundle();}),c.prepare('teacher',()=>{throw Error('Duplicate load');})]);
 const seats=await c.read('getSeats',{},'teacher');seats.seats.one='changed';
 assert.equal((await c.read('getSeats',{},'teacher')).seats.one,'a');assert.equal(calls,1);
 assert.equal(await c.read('getSeats',{},'student'),undefined);
 assert.equal(await c.read('cleanLeaves',{date:'2027/01/01'},'teacher'),undefined);
 assert.ok(await c.read('classControl',{command:{act:'duty'}},'teacher'));
 assert.equal(await c.read('classControl',{command:{act:'dutyChange'}},'teacher'),undefined);
 now+=5001;assert.equal(await c.read('getSeats',{},'teacher'),undefined);
});
test('a late startup response cannot overwrite a save or a different user',async()=>{
 const c=createStartupCache();let resolve;
 const task=c.prepare('old',()=>new Promise(r=>{resolve=r;}));await Promise.resolve();c.reset('new');resolve(bundle());await task;
 assert.equal(await c.read('getSeats',{},'old'),undefined);assert.equal(await c.read('getSeats',{},'new'),undefined);
});
test('startup failures and timeouts fall back without seeding stale data',async()=>{
 const c=createStartupCache({timeout:5});await c.prepare('u',()=>Promise.reject(Error('offline')));assert.equal(await c.read('getSeats',{},'u'),undefined);
 await c.prepare('u',()=>new Promise(()=>{}));assert.equal(await c.read('getSeats',{},'u'),undefined);
});
test('bounded worksheet pagination preserves gaps and scoped queries never return whole history',async()=>{
 const {readSheetPages,readMailPages}=await queries;
 const data=Array.from({length:1001},(_,i)=>({row:i+1+(i>=500?1:0),cells:[String(i)]})),calls=[];
 const rpc=async(name,p)=>{calls.push({name,...p});return data.filter(r=>r.row>p.p_after&&(p.p_until==null||r.row<=p.p_until)).slice(0,p.p_limit);};
 assert.deepEqual(await readSheetPages(rpc,'sheet'),data);assert.ok(calls.every(c=>c.p_limit<=500));
 assert.deepEqual(await readSheetPages(rpc,'sheet',500,502),data.filter(r=>r.row>=500&&r.row<=502));
 await assert.rejects(readMailPages(rpc,'sheet',{}),/scope/);
});

function fixture(){
 const config={TOKEN:'teacher-test',SHEET_ID:'book',TIMEZONE:'Asia/Taipei',TEACHER_NAME:'Teacher',SESSION_DAYS:30,ROSTER_SHEET:'Roster',CLASS_NAME:'Class'};
 const snapshot={config,cache:{},properties:{},books:[{id:'book',name:'Class',timezone:'Asia/Taipei'}],sheets:[{id:'mail',book_id:'book',name:'飛鴿傳書',source_sheet_id:1,source_rows:20001,source_columns:6},{id:'roster',book_id:'book',name:'Roster',source_sheet_id:2,source_rows:2,source_columns:4}],folders:[],files:[]};
 const grids=new Map([['roster',[['科別','座號','姓名','職位'],['多',1,'甲同學','']]],['mail',Array.from({length:20001},(_,i)=>i?[{$type:'date',value:'2026-10-01T00:00:00.000Z'},'Sender','Other','old','m'+i,'']:['時間','寄件人','收件人','內容','編號','收件人刪除'])]]);
 return {snapshot,grids};
}
async function runFixture(f,request){
 const {createRuntime}=await runtimeModule,{mailMatches}=await queries;
 const loaded={sheets:new Map(),fullSheets:new Set(),partialRows:new Map(),mailQueries:new Map(),blobs:new Map(),urls:new Map()};
 const identity={now:Date.parse('2026-12-31T12:00:00Z'),uuids:[],randoms:[],newUuid:randomUUID,newRandom:Math.random},requests=[];
 for(let i=0;i<40;i++){
  const r=createRuntime(f.snapshot,loaded,identity),out=r.run(request);
  if(!r.pending.size)return {r,out,requests,loaded};
  for(const dep of r.pending.values()){
   requests.push(dep);
   if(dep.kind==='sheet'){loaded.sheets.set(dep.id,structuredClone(f.grids.get(dep.id)||[]));loaded.fullSheets.add(dep.id);}
   else if(dep.kind==='sheetRange'){
    const q=JSON.parse(dep.id),meta=f.snapshot.sheets.find(s=>s.id===q.id),grid=loaded.sheets.get(q.id)||new Array(meta.source_rows),covered=loaded.partialRows.get(q.id)||new Set();
    for(let n=q.start;n<=q.end;n++){if(f.grids.get(q.id)?.[n-1])grid[n-1]=structuredClone(f.grids.get(q.id)[n-1]);covered.add(n);}
    loaded.sheets.set(q.id,grid);loaded.partialRows.set(q.id,covered);
   }else if(dep.kind==='mailQuery'){
    const q=JSON.parse(dep.id);loaded.mailQueries.set(dep.id,(f.grids.get(q.id)||[]).flatMap((cells,i)=>i&&mailMatches(cells,q.filter)?[{row:i+1,cells:structuredClone(cells)}]:[]));
   }else if(dep.kind==='url'){loaded.urls.set(dep.id,{status:503,text:'{}'});}
   else throw Error('Unexpected dependency '+dep.kind);
  }
 }
 throw Error('Fixture did not converge');
}
test('appending mail preserves twenty thousand historical rows without loading them',async()=>{
 const f=fixture(),{r,out,requests}=await runFixture(f,{action:'sendMail',token:'teacher-test',to:'多01甲同學',text:'new message'});
 assert.equal(out.ok,true);assert.ok(!requests.some(d=>d.kind==='sheet'&&d.id==='mail'));
 const delta=r.changes({action:'sendMail'}).sheets.find(s=>s.id==='mail');assert.equal(delta.length,20002);assert.equal(delta.removeFrom,null);assert.equal(delta.upserts.length,1);assert.equal(delta.upserts[0].index,20002);assert.equal(delta.upserts[0].cells[3],'new message');assert.equal(f.grids.get('mail').length,20001);
});
test('mail reads keep original recipient, date, deletion and teacher filters',async()=>{
 const f=fixture(),date={$type:'date',value:'2026-12-31T00:00:00.000Z'};
 f.grids.get('mail')[100]=[date,'Sender','Teacher','mine','valid',''];
 f.grids.get('mail')[101]=[date,'Sender','Other','private','other',''];
 f.grids.get('mail')[102]=[date,'Sender','Teacher','removed','deleted','yes'];
 const {out,requests}=await runFixture(f,{action:'getMail',token:'teacher-test'});
 assert.equal(out.ok,true);assert.ok(out.mails.some(m=>m.id==='valid'));assert.ok(!out.mails.some(m=>['other','deleted','m1'].includes(m.id)));assert.ok(!requests.some(d=>d.kind==='sheet'&&d.id==='mail'));
 const denied=await runFixture(f,{action:'getMail',token:'wrong'});assert.equal(denied.out.ok,false);assert.equal(denied.requests.length,0);
});
test('bootstrap rejects invalid sessions and keeps guest data within existing read permissions',async()=>{
 const f=fixture();const bad=await runFixture(f,{action:'bootstrap',token:'wrong'});assert.equal(bad.out.ok,false);assert.equal(bad.requests.length,0);
 const good=await runFixture(f,{action:'bootstrap',token:'teacher-test'});assert.equal(good.out.ok,true);assert.equal(good.out.students.students[0],'多01甲同學');assert.ok(good.out.leaves.ok);assert.ok(good.out.duty.ok);
 assert.equal(JSON.stringify(good.out).includes('teacher-test'),false);
 f.snapshot.config.GUEST_CODE='guest-test';
 const login=await runFixture(f,{action:'guestLogin',code:'guest-test'});assert.equal(login.out.ok,true);
 f.snapshot.properties={...login.r.ctx.properties};
 const guest=await runFixture(f,{action:'bootstrap',sid:login.out.sid});
 const permissions={};for(const action of ['getStudents','getRoster','getSeats','cleanLeaves','getDuty'])permissions[action]=(await runFixture(f,{action,sid:login.out.sid})).out;
 assert.equal(guest.out.ok,true,JSON.stringify({bootstrap:guest.out,permissions}));assert.ok(guest.out.students.ok);assert.equal(guest.out.controlDuty,undefined);assert.equal(guest.out.leaves.rows,undefined);
 const forbidden=await runFixture(f,{action:'getLeave',sid:login.out.sid});assert.equal(forbidden.out.ok,false);
});
test('login can include the same authorized startup fields without replacing the login response',async()=>{
 const {out}=await runFixture(fixture(),{action:'login',pw:'teacher-test',includeBootstrap:true});
 assert.equal(out.ok,true);assert.equal(out.role,'teacher');assert.ok(out.roster);assert.ok(out.bootstrap.seats.ok);assert.ok(out.bootstrap.controlDuty.ok);
});
test('student startup preserves the signed session and never includes identity numbers',async()=>{
 const f=fixture();f.grids.get('roster')[0].push('身分證字號');f.grids.get('roster')[1].push('A123456789');
 const {out,r}=await runFixture(f,{action:'login',pw:'A123456789',includeBootstrap:true});
 assert.equal(out.ok,true);assert.equal(out.role,'student');assert.ok(out.sid);assert.ok(out.bootstrap.seats.ok);assert.equal(out.bootstrap.students,undefined);assert.equal(JSON.stringify(out).includes('A123456789'),false);
 f.snapshot.properties={...r.ctx.properties};const next=await runFixture(f,{action:'bootstrap',sid:out.sid});assert.equal(next.out.ok,true);assert.equal(next.out.controlDuty.canEdit,false);
});
test('scoped sender lookup still enforces the original daily mail limit',async()=>{
 const f=fixture();f.grids.get('roster')[0].push('身分證字號');f.grids.get('roster')[1].push('A123456789');
 const login=await runFixture(f,{action:'login',pw:'A123456789'});f.snapshot.properties={...login.r.ctx.properties};
 for(let i=1;i<=10;i++)f.grids.get('mail')[i]=[{$type:'date',value:'2026-12-31T00:00:00.000Z'},'多01甲同學','Teacher','earlier','daily'+i,''];
 const result=await runFixture(f,{action:'sendMail',sid:login.out.sid,to:'Teacher',text:'eleventh'});
 assert.equal(result.out.ok,false);assert.match(result.out.error,/10/);assert.ok(!result.requests.some(d=>d.kind==='sheet'&&d.id==='mail'));
});
test('recipient soft deletion updates the original physical row without rewriting history',async()=>{
 const f=fixture();f.grids.get('mail')[100]=[{$type:'date',value:'2026-12-31T00:00:00.000Z'},'Sender','Teacher','mine','delete-me',''];
 const result=await runFixture(f,{action:'delMail',token:'teacher-test',id:'delete-me'});assert.equal(result.out.ok,true);assert.ok(!result.out.mails.some(m=>m.id==='delete-me'));
 const delta=result.r.changes({action:'delMail'}).sheets.find(s=>s.id==='mail'),changed=delta.upserts.find(r=>r.index===101);assert.ok(changed.cells[5]);assert.equal(changed.cells[4],'delete-me');assert.equal(delta.removeFrom,null);assert.ok(!result.requests.some(d=>d.kind==='sheet'&&d.id==='mail'));
});

