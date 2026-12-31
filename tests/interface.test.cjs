const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../js/',f),'utf8');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');

test('backend migration preserves remembered login and only replaces the known old endpoint',()=>{
  const source=read('app.js'),block=source.slice(source.indexOf('  let settings ='),source.indexOf('  const ui ='));
  const old='https://script.google.com/old',next='https://example.supabase.co/functions/v1/classroom-api';
  for(const [gasUrl,migrate,testMode]of [[old,true,false],['https://custom.example/api',false,false],[old,false,true]]){
    const original={gasUrl,sid:'existing-session',token:'remembered-token',role:'cadre',me:'student'},writes=[];
    const c=vm.createContext({TEST:testMode,SIM:'',D:{},LS:{settings:'settings'},CFG:{gasUrl:next,backendRevision:'supabase-v1',previousGasUrls:[old]},store:{get:()=>({...original}),set:(key,value)=>writes.push({...value})}});
    vm.runInContext(block,c);const result=vm.runInContext('settings',c);
    assert.equal(result.gasUrl,migrate?next:gasUrl);assert.equal(result.sid,original.sid);assert.equal(result.token,original.token);assert.equal(result.role,original.role);assert.equal(writes.length,migrate?1:0);
  }
});

test('exam import uses department and seat number before OCR names and reports conflicting rows',()=>{
  const source=read('seats.js');
  const c=vm.createContext({A:{students:()=>['多01甲同學','多02乙同學','料01丙同學']},
    parseKey:k=>({code:k.slice(0,3),name:k.slice(3)})});
  vm.runInContext(source.slice(source.indexOf('  function parseExam('),source.indexOf('  async function uploadExam(')),c);
  const parse=rows=>c.parseExam(rows,'多');
  const header=['座號','姓名','科排名'];
  const valid=parse([header,['１','誤辨名','2'],['02','誤辨名','1']]);
  assert.deepEqual(Array.from(valid.list,x=>x.k),['多02乙同學','多01甲同學']);
  assert.equal(valid.issues.length,0);
  const invalid=parse([header,['1','誤辨名','2'],['01','誤辨名','1'],['料02','誤辨名','1'],
    ['9','甲同學','1'],['O2','乙同學','1'],['','乙同學','1'],['2','甲同學','1']]);
  assert.equal(invalid.issues.length,6);
  assert.equal(invalid.list.length,0);
  for(const reason of ['重複','科別','找不到','格式','空白','姓名對應']) assert.ok(invalid.issues.some(s=>s.includes(reason)),reason);
  assert.match(invalid.issues[0],/第 3 列.*第 2 列/);
  const partial=parse([header,['01','誤辨名','2'],['1','誤辨名','3'],['02','誤辨名','1']]);
  assert.deepEqual(Array.from(partial.list,x=>x.k),['多02乙同學']);
  const excluded=c.parseExam([header,['02','誤辨名','1'],['01','誤辨名','2']], '多', ['多02乙同學']);
  assert.deepEqual(Array.from(excluded.list,x=>x.k),['多01甲同學']);
  assert.equal(excluded.skipped.length,1);
  assert.equal(excluded.issues.length,0);
  assert.equal(excluded.absent.length,0);
  assert.equal(parse([['姓名','科排名'],['乙同學','1']]).list[0].k,'多02乙同學');
  assert.equal(parse([['姓名','科排名'],['多 2 誤辨名','1']]).list[0].k,'多02乙同學');
});

test('announcement controls persist hide/show preference and auto-open omits hidden posts',async()=>{
  const events={}, bodyEvents={}, buttons={}, pref=new Set(['p1']), repeat=new Set();
  let html='';
  const A={
    $:id=>buttons[id] ||= {addEventListener:(ev,fn)=>{buttons[id][ev]=fn;}},
    esc,toast(){},store:{get:(k,f)=>f,set(){}},
    D:{teacherLabel:'導師'},me:()=> 'student',isTeacher:()=>false,isStaff:()=>false,isGuest:()=>false,
    started:()=>true,fmtDate:()=> '2026/10/23',sheetHead:()=>'',sheetHandlers:{},sheetMode:()=>null,
    sheetBody:{querySelectorAll:()=>[],addEventListener:(ev,fn)=>bodyEvents[ev]=fn},
    openSheet:(mode,s)=>{html=s;},on:(ev,fn)=>events[ev]=fn,
    api:async(action,p)=>{
      if(action==='getBoard')return {posts:[{id:'p1',t:Date.now()-2*864e5,date:'2026/10/23',time:'2026/10/23 12:00',text:'隱藏公告',by:'導師'},{id:'p2',t:Date.now(),date:'2026/10/23',time:'2026/10/23 13:00',text:'持續公告',by:'導師'}]};
      if(action==='classControl'){const c=p.command;c.repeat?repeat.add(c.id):repeat.delete(c.id);}
      return {hidden:[...pref],repeat:[...repeat]};
    },
  };
  vm.runInNewContext(read('board.js'),{IntersectionObserver:class {observe(){}disconnect(){}},window:{App:A},document:{addEventListener(){}},sessionStorage:{getItem:()=>null,setItem(){}},setTimeout(){},console});
  await events.start();
  assert.ok(html.includes('持續公告'));assert.ok(!html.includes('隱藏公告'));
  await buttons['#boardBtn'].click();
  assert.ok(html.includes('隱藏公告'));assert.ok(html.includes('每日重複出現'));
  const note={textContent:''}, checkbox={dataset:{act:'boardPref',id:'p1'},checked:false,closest:()=>({querySelector:()=>note})};
  await bodyEvents.change({target:checkbox});
  assert.equal(repeat.has('p1'),false);assert.match(note.textContent,/只自動顯示一天/);
  checkbox.checked=true;await bodyEvents.change({target:checkbox});
  assert.equal(repeat.has('p1'),true);assert.match(note.textContent,/每天自動顯示/);
});

test('seat leave type fills the portrait above the name and is safely escaped',()=>{
  const source=read('seats.js');
  const fn=source.slice(source.indexOf('  function seatHtml(s) {'),source.indexOf('  function seatClass(s) {'));
  const c=vm.createContext({esc,inSel:()=>false,cur:()=>({A1:'student'}),parseKey:()=>({code:'料01',name:'同學'}),faceHtml:()=>'<img>',weather:[],A:{fmtDate:()=> '2026/10/23',onLeave:()=>['病假 第1節～第7節'],arenaLost:()=>false}});
  vm.runInContext(fn,c);
  const html=c.seatHtml({id:'A1'});
  assert.match(html,/<span class="seat-leave"/);
  assert.ok(html.indexOf('病假</span>')<html.indexOf('sn-name'));
  c.A.onLeave=()=>['<script> 第1節'];
  assert.ok(!c.seatHtml({id:'A1'}).includes('<script>'));
});

test('entering seats can bypass stale leave cache and match old seat names by department/number',async()=>{
  const source=read('app.js'), snippet=source.slice(source.indexOf('  let leaveMap ='),source.indexOf('  // 單位的狀態'));
  let day='2026/10/23', calls=0, data={'料01新名字':['病假 第1節～第7節']}, fail=false;
  const c=vm.createContext({settings:{gasUrl:'test'},TEST:false,fmtDate:()=>day,App:{emit(){}},api:async()=>{calls++;if(fail)throw new Error('沒有權限，請更新後端部署');return {leaves:data};}});
  vm.runInContext(snippet+'\nglobalThis.service = { loadLeaves, onLeave, leaveState };',c);
  await c.service.loadLeaves();
  assert.equal(c.service.onLeave('料1舊名字')[0],'病假 第1節～第7節');
  assert.equal(c.service.onLeave('料０１')[0],'病假 第1節～第7節');
  assert.equal(c.service.onLeave('多01別人'),null);
  data={'料02同學':['公假 第1節']};
  await c.service.loadLeaves();assert.equal(calls,1);
  await c.service.loadLeaves(null,true);assert.equal(calls,2);
  assert.equal(c.service.onLeave('料01新名字'),null);
  assert.equal(c.service.onLeave('料02同學')[0],'公假 第1節');
  fail=true;await c.service.loadLeaves(null,true);
  assert.match(c.service.leaveState().error,/沒有權限/);
  assert.equal(c.service.leaveState().loading,false);
  day='2026/10/24';assert.equal(c.service.onLeave('料02同學'),null);
});

test('seat header distinguishes no leave from a failed request',()=>{
  const source=read('seats.js'),fn=source.slice(source.indexOf('  function renderTop() {'),source.indexOf('  // 非導師的交換位置：試用提示'));
  const root={innerHTML:''};let state={date:'2026/10/23',leaves:{},loading:false,error:''};
  const c=vm.createContext({esc,$:()=>root,sub:'chart',selLive:()=>false,studentBanner:()=>'',A:{isStudent:()=>true,isGuest:()=>false,isTeacher:()=>false,fmtDate:()=> '2026/10/23',leaveState:()=>state}});
  vm.runInContext(fn,c);c.renderTop();assert.match(root.innerHTML,/0 位/);
  state={...state,error:'請更新後端部署'};c.renderTop();assert.match(root.innerHTML,/讀取失敗/);assert.match(root.innerHTML,/請更新後端部署/);
  state={...state,error:'',leaves:{'料01同學':['病假 第1節']}};c.renderTop();
  assert.match(root.innerHTML,/1 位/);assert.match(root.innerHTML,/料01同學：病假/);
});
test('many failed hatches show one message/animation; each successful hatch stays separate and nothing replays',async()=>{
  const s=read('pets.js');
  const grouping=s.slice(s.indexOf('  async function playGoneBatch('),s.indexOf('  const wait =',s.indexOf('  async function playGoneBatch(')));
  const events=s.slice(s.indexOf('  async function events()'),s.indexOf('  // ── 點寵物：'));
  let messages=0,animations=0;
  const seen={got:[],egg:[],hatch:[],dead:[],gone:[]};
  const pets=[0,1].map(i=>({id:'ok'+i,owner:'student',status:'寵物',hatch:Date.now()}));
  const c=vm.createContext({seen,P:{pets,gone:Array.from({length:150},(_,i)=>({id:'gone'+i,owner:'student',hatch:Date.now()}))},playing:false,geo:null,
    A:{currentTab:()=> 'seats',isGuest:()=>false,me:()=> 'student'},store:{set(){}},esc,nm:x=>x,look:()=>'',petName:x=>x.owner,EGG:'🥚',goneText:x=>({g:['🐦','fly'],what:'一隻小鳥',act:'飛走'}),goneHelp:()=>'',goneArt:()=>'<svg>bird</svg>',
    ensureLayer:()=>true,geometry:()=>({board:{x:0,y:0}}),seatCenter:()=>({x:100,y:200}),notice:async()=>{messages++;},fx:(html,cls)=>{animations++;assert.match(html,/class="seat-hatch"/);assert.match(html,/left:100px;top:200px/);assert.equal(cls,'hatch-party');return {remove(){}};},wait:async()=>{},banner(){},paintMap(){},remindWait(){}});
  vm.runInContext(grouping+events,c);await c.events();
  assert.equal(messages,3);assert.equal(animations,1);assert.equal(seen.gone.length,150);
  await c.events();assert.equal(messages,3);assert.equal(animations,1);
});
test('student seat panels keep calculation and order visible during selection and swapping',()=>{
  const s=read('seats.js'),fn=s.slice(s.indexOf('  function renderPanel()'),s.indexOf('  function legendHtml()'));
  const root={innerHTML:''},c=vm.createContext({$:()=>root,sub:'chart',A:{isTeacher:()=>false,isStudent:()=>true},rankExplainHtml:()=> '計分方式',rankReadHtml:()=> '全班排序',legendHtml:()=> '圖例'});
  vm.runInContext(fn,c);c.renderPanel();assert.match(root.innerHTML,/計分方式全班排序/);
  c.sub='swap';c.renderPanel();assert.match(root.innerHTML,/計分方式全班排序/);
});


test('seat weather hides expired or malformed cached dates and shows expiry',()=>{
  const source=read('seats.js');
  const fn=source.slice(source.indexOf('  function seatHtml(s) {'),source.indexOf('  function seatClass(s) {'));
  const c=vm.createContext({esc,inSel:()=>false,cur:()=>({A1:'student'}),parseKey:()=>({code:'料01',name:'同學'}),faceHtml:()=>'',weather:[{to:'student',kind:'sun',by:'A',exp:'2026/11/01'},{to:'student',kind:'sun',by:'A',exp:'Wed Oct 28 2026'},{to:'student',kind:'rain',by:'B',exp:'2026/11/02'}],A:{fmtDate:()=> '2026/11/02',onLeave:()=>null,arenaLost:()=>false}});
  vm.runInContext(fn,c);const html=c.seatHtml({id:'A1'});
  assert.ok(!html.includes('wx-sun'));assert.match(html,/wx-rain/);assert.match(html,/data-wx-exp="2026\/11\/02"/);assert.match(html,/有效至 2026\/11\/02/);
});


test('simulation storage stays in the tab and never touches production login or data',()=>{
  const s=read('app.js'), values=new Map(), calls=[];
  const local={getItem:()=>null,setItem:()=>{throw Error('production storage write');},removeItem:()=>{throw Error('production deletion');}};
  const session={getItem:k=>values.get(k),setItem:(k,v)=>{calls.push(k);values.set(k,v);},removeItem:k=>values.delete(k)};
  const c=vm.createContext({URLSearchParams,location:{search:'?simulate=jobs'},localStorage:local,sessionStorage:session,LS_MODE:'indoor.mode.v1'});
  vm.runInContext(s.slice(s.indexOf('  const SIM ='),s.indexOf('  const LS ='))+s.slice(s.indexOf('  const store ='),s.indexOf('  const idb ='))+';store.set("indoor.settings.v1",{role:"student"});globalThis.result={test:TEST,sim:SIM,data:store.get("indoor.settings.v1",null)};',c);
  assert.equal(c.result.test,true);assert.equal(c.result.sim,'jobs');assert.equal(c.result.data.role,'student');assert.deepEqual(calls,['classroom.sim.indoor.settings.v1']);
});


test('job simulation enforces capacity and turn and applies only its demo roster',async()=>{
  const s=read('classroom-control.js'),data={},students=['s1','s2'],roster={jobs:{J01:['old']}};let teacher=true,me='s1';
  const A={D:{teacherLabel:'導師'},students:()=>students,roster:()=>roster,isTeacher:()=>teacher,me:()=>me,store:{get:(k,d)=>data[k]||d,set:(k,v)=>data[k]=v},testSeatApi:async(a)=>a==='rankOrder'?{order:students}:null};
  const c=vm.createContext({A,defaultDefs:()=>[{id:'in:J01',name:'工作',cap:1}],canEdit:()=>teacher,console});
  vm.runInContext(s.slice(s.indexOf('  const fixedDemo ='),s.lastIndexOf('})();')),c);
  const call=command=>A.testSeatApi('classControl',{command});
  A.fmtDate=()=> '2026/11/02';
  await assert.rejects(call({act:'jobsStart'}),/總名額不足/);
  await call({act:'jobsConfig',defs:[{id:'in:J01',name:'工作',cap:2}]});await call({act:'jobsStart',exam:0});
  assert.equal(data['indoor.demoroster.v1.test'].jobs.J01.length,0);
  teacher=false;me='s2';await assert.rejects(call({act:'jobsPick',id:'in:J01'}),/還沒輪到/);
  me='s1';await call({act:'jobsPick',id:'in:J01'});assert.deepEqual(Array.from(data['indoor.demoroster.v1.test'].jobs.J01),['s1']);
  me='s2';const r=await call({act:'jobsPick',id:'in:J01'});assert.equal(r.open,false);assert.deepEqual(Array.from(data['indoor.demoroster.v1.test'].jobs.J01),students);assert.deepEqual(roster.jobs.J01,['old']);
});


test('work capacity display distinguishes draft values and shows the arithmetic',()=>{
 const s=read('classroom-control.js');const c=vm.createContext({});vm.runInContext(s.slice(s.indexOf('  function capacityHtml'),s.indexOf('  async function loadJobs')),c);
 const html=c.capacityHtml([{id:'in:J01',cap:27},{id:'out:J01',cap:14}],44,false);
 assert.match(html,/內掃 27 ＋外掃 14/);assert.match(html,/還差 3 個名額/);assert.match(html,/尚未儲存/);
 assert.match(c.capacityHtml([{id:'in:J01',cap:44}],44,true),/名額足夠/);
 assert.ok(read('app.js').includes('<div id="workPickSections"></div>'));
});


test('homework timeline keeps every incomplete item even months after deadline',()=>{
 const s=read('homework.js'),c=vm.createContext({Date,esc,stage:()=> 'late',remain:()=> '已截止'});
 vm.runInContext(s.slice(s.indexOf('  const hasMissing ='),s.indexOf('  function cardHtml'))+';globalThis.tracked=trackedHomework;',c);
 const now=Date.now(),items=Array.from({length:8},(_,i)=>({id:'old'+i,name:'未交項目'+i,start:now-100*864e5,end:now-60*864e5,n:i,total:10}));
 const html=c.timelineHtml(items);assert.equal((html.match(/class="hwt-row/g)||[]).length,8);assert.match(html,/8 項/);assert.match(html,/逾期未交/);
 assert.equal(c.tracked({end:now-60*864e5,n:10,total:10},now),false);
 assert.equal(c.tracked({end:now-60*864e5,forMe:true,myDone:null,n:0,total:1},now),true);
 assert.equal(c.tracked({end:now-60*864e5,forMe:true,myDone:now,n:1,total:1},now),false);
});


test('swap gift dialog permits an owned card with zero points and rejects no inventory',()=>{
 const src=read('shop.js');let html='';const S={unlimited:false,held:{交換位置卡:1},coins:0,me:'student',classmates:['student','other']};
 const c=vm.createContext({S,esc,CARD_PRICE:()=>({'交換位置卡':100}),A:{sheetHead:(t,d)=>t+d,openSheet:(m,h)=>html=h}});
 vm.runInContext(src.slice(src.indexOf('  function openCardGift('),src.indexOf('  A.sheetHandlers.giftcard')),c);
 c.openCardGift('交換位置卡','🔀');assert.match(html,/不扣點數/);assert.ok(!html.includes('100'));assert.ok(!html.includes(' disabled'));
 S.held={};c.openCardGift('交換位置卡','🔀');assert.match(html,/你沒有可轉送/);assert.match(html,/ disabled/);
});


test('duty chip uses department and seat number without student names',()=>{
 const s=read('app.js'),button={setAttribute(){}};const c=vm.createContext({esc,$:()=>button,hasDuty:()=>true,duty:{list:['多01同學甲','料26同學乙']},deptOf:k=>k[0],DEPT_NAME:{多:'多媒科',料:'資料科'}});
 vm.runInContext(s.slice(s.indexOf('  function paintDuty()'),s.indexOf('  async function loadDuty()')),c);button.classList={toggle(){}};c.paintDuty();assert.match(button.innerHTML,/資料科<\/span><b class="duty-numbers">26/);assert.match(button.innerHTML,/多媒科<\/span><b class="duty-numbers">01/);assert.ok(!button.innerHTML.includes('同學'));
});

test('draw history separates metadata from unbroken result names',()=>{
 const s=read('draw.js');const c=vm.createContext({log:[{t:'11/02 11:57',by:'料10測試姓名',k:['多04長姓名測試','料25同學乙'],fx:[]}],esc,KEEP_DAYS:30,A:{isTeacher:()=>false}});
 vm.runInContext(s.slice(s.indexOf('  function histHtml()'),s.indexOf('  async function go()')),c);const html=c.histHtml();assert.match(html,/class="draw-history"/);assert.equal((html.match(/class="draw-history-name"/g)||[]).length,2);assert.match(html,/draw-history-meta/);
});


test('live seat choice commits its chart and advances the current student',()=>{
 const src=read('seats.js');let committed=false;const c=vm.createContext({liveRunning:()=>true,live:{order:['a','b'],idx:0,hist:[],started:true},chart:{},showSeatInfo(){},toast(){},popSeats:new Set(),saveLive(){},saveChart:(quiet,commit)=>committed=commit});
 vm.runInContext(src.slice(src.indexOf('  function liveSeat(id)'),src.indexOf('  async function liveAction')),c);c.liveSeat('A1');assert.equal(c.chart.A1,'a');assert.equal(c.live.idx,1);assert.equal(c.live.hist[0].k,'a');assert.equal(committed,true);
});

test('downloaded portraits render immediately even when another seat request fails',async()=>{
 const s=read('seats.js'),events=[];const c=vm.createContext({faces:{'料01':{t:1}},decos:{},weather:[],K:{},store:{set(){}},catalogP:Promise.resolve(),saveFaces(){},setTimeout(){},A:{api:async(action,p)=>{assert.equal(p.have['料01'],undefined);return {faces:{'料01':{t:1,d:'data:image/png;base64,AA==' }},codes:['料01']};},emit:e=>events.push(e)}});
 vm.runInContext(s.slice(s.indexOf('  async function loadFaces()'),s.indexOf('  let facesLoaded')),c);
 assert.equal(await c.loadFaces(),true);assert.ok(events.includes('faces'));assert.match(c.faces['料01'].d,/^data:image/);
});

test('completed expired items fold immediately; teacher closure stops timeline and UI penalty growth',()=>{
 const s=read('homework.js'),now=Date.now(),c=vm.createContext({Date,esc,LATE_PER:0.2});
 vm.runInContext(s.slice(s.indexOf('  const deadline ='),s.indexOf('  // 還沒交的人'))+';globalThis.minus=minus;globalThis.lateDays=lateDays;',c);
 const x={end:now-3*864e5,finalized:true,finalAt:now-2*864e5,legacyClosedAt:0,done:{},myFinalPenalty:true};
 assert.equal(c.minus(x), '−3.2'); assert.equal(c.minus(x,now+100*864e5),'−3.2'); assert.equal(c.lateDays(x),1);
 vm.runInContext(s.slice(s.indexOf('  const hasMissing ='),s.indexOf('  function cardHtml'))+';globalThis.tracked=trackedHomework;',c);
 assert.equal(c.tracked({end:now-1,n:2,total:2},now),false);
 assert.equal(c.tracked({end:now+864e5,n:2,total:2},now),true);
 assert.equal(c.tracked({...x,n:0,total:2},now),false);
 assert.match(s,/結案（未交各扣 3 分）/);assert.match(s,/每次統計都計入截至統計日/);
});

test('cleaning leave is separate from the seat daily leave map and refreshes on date changes',async()=>{
 const source=read('app.js'),snippet=source.slice(source.indexOf('  let leaveMap ='),source.indexOf('  // 單位的狀態'));
 let day='2026/11/24';
 const c=vm.createContext({settings:{gasUrl:'test'},TEST:false,fmtDate:()=>day,App:{emit(){}},api:async()=>({leaves:{'料01新名字':['病假 第1節～第4節'],'多02學生':['病假 第6節']},cleaningLeaves:{'多02學生':['病假 第6節']}})});
 vm.runInContext(snippet+';globalThis.service={loadLeaves,onLeave,onCleaningLeave};',c);
 await c.service.loadLeaves();
 assert.ok(c.service.onLeave('料1舊名字')); assert.equal(c.service.onCleaningLeave('料1舊名字'),null);
 assert.ok(c.service.onCleaningLeave('多０２'));
 day='2026/11/25'; assert.equal(c.service.onCleaningLeave('多02學生'),null);
 const clean=source.slice(source.indexOf('  // 單位的狀態'),source.indexOf('  // ── 測試模式'));
 assert.ok(source.includes('u0.owners.filter(onCleaningLeave)'));
 assert.ok(source.includes('if (onCleaningLeave(o)) return toast'));
});

test('leave calendar and period totals skip Saturday and Sunday',()=>{
 const s=read('leave.js'),c=vm.createContext({Date,A:{fmtDate:d=>`${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`}});
 vm.runInContext(s.slice(s.indexOf('  const schoolDay ='),s.indexOf('  const isT ='))+s.slice(s.indexOf('  function periods(x) {'),s.indexOf('  A.refreshLeave'))+s.slice(s.indexOf('  function dayRange(x, d) {'),s.indexOf('  // 第 1～7 節橫向'))+';globalThis.schoolDay=schoolDay;',c);
 const app=read('app.js');
 vm.runInContext(app.slice(app.indexOf('  function leavePeriodsOn('),app.indexOf('  // ── 今天請假的同學'))+';A.leavePeriodsOn=leavePeriodsOn;',c);
 const row={from:'2026/11/27',to:'2026/11/30',fromP:5,toP:2};
 assert.equal(c.periods(row),5);assert.equal(c.dayRange(row,'2026/11/28'),null);assert.equal(c.dayRange(row,'2026/11/29'),null);
 assert.equal(c.periods({from:'2026/11/28',to:'2026/11/29',fromP:1,toP:7}),0);
 assert.equal(c.schoolDay('2026-11-30'),true);assert.equal(c.schoolDay('2026-11-28'),false);
});

test('treasurer permissions follow current roster even with an old student login or renamed student',()=>{
 const s=read('app.js'),line=s.split('\n').find(x=>x.includes('const canPoints ='));
 const c=vm.createContext({settings:{me:'多09舊姓名',role:'student'},roster:{cadres:{'多09林綺岳':['總務']}},isTeacher:()=>false,isGuest:()=>false,canCheckOut:()=>false,ALL_SLOTS:[],inspectorName:()=>'',leaveCode:k=>(String(k).match(/^\\D+\\d+/)||[])[0]||''});
 c.leaveCode=k=>String(k).match(/^\D+\d+/)?.[0]||'';
 vm.runInContext(line+';globalThis.can=canPoints;',c);assert.equal(c.can(),true);
 c.settings.me='多10同學';assert.equal(c.can(),false);c.isGuest=()=>true;c.settings.me='多09舊姓名';assert.equal(c.can(),false);
});
test('portrait summary escapes record text and displays all ten cleaning days',()=>{
 const s=read('seats.js'),c=vm.createContext({esc});
 vm.runInContext(s.slice(s.indexOf('  function snapshotHtml('),s.indexOf('  async function loadSeatSnapshot')),c);
 const data={todayLeave:[{type:'病假'}],todayPeriods:[1,2],days:Array.from({length:10},(_,i)=>({date:'2026/12/'+String(i+1).padStart(2,'0'),school:true,good:1,leave:[]})),points:[{date:'2026/12/04',p:-1,cat:'其他',reason:'<script>bad</script>',by:'導師'}]};
 const html=c.snapshotHtml(data);assert.equal((html.match(/<span title=/g)||[]).length,10);assert.match(html,/2 節/);assert.ok(!html.includes('<script>'));assert.match(html,/出缺席登記/);
});

test('unified roster save carries outdoor inspectors and workers while preserving the indoor inspector',async()=>{
 const s=read('app.js'),sels=[{dataset:{rs:'J01:0'},value:'indoor'},{dataset:{rs:'out|I1'},value:'north'},{dataset:{rs:'out|I2'},value:'south'},{dataset:{rs:'out|J01:0'},value:'outside'}];let saved;
 const roster={outdoor:{jobs:{J01:['old']},inspectors:{I1:'oldNorth',I2:'oldSouth'},labels:{}}};
 const c=vm.createContext({sheetHandlers:{},roster,rosterClass:'商一甲',rosterPayload:o=>({jobs:{},inspectors:{I1:'environment'},labels:{},outdoor:o}),D:{jobs:[{id:'J01',slots:1,title:'內掃'}],outdoor:{jobs:[{id:'J01'}]}},outdoorTitle:()=> '外掃',className:()=>'',sheetBody:{querySelectorAll:selector=>selector==='[data-rs-cap]'?[]:sels},ask:async()=>true,saveRosterChanges:async r=>{saved=r;return {roster:r}},applyRoster:()=>{},renderMap:()=>{},renderJobs:()=>{},toast:()=>{},closeSheet:()=>{}});
 vm.runInContext(s.slice(s.indexOf('  sheetHandlers.roster = async'),s.indexOf('  // ── 自動更新：')),c);
 await c.sheetHandlers.roster('rosterSave',{});
 assert.equal(saved.inspectors.I1,'environment');assert.equal(saved.jobs.J01[0],'indoor');assert.equal(saved.outdoor.inspectors.I1,'north');assert.equal(saved.outdoor.inspectors.I2,'south');assert.equal(saved.outdoor.jobs.J01[0],'outside');
});


test('concurrent identical reads share one request, mutations stay distinct, and failed reads can retry',async()=>{
 const s=read('app.js'),calls=[];
 const c=vm.createContext({window:{},TEST:false,SIM:'',CFG:{},settings:{gasUrl:'url',sid:'one'},apiRequest:(action,payload)=>new Promise((resolve,reject)=>calls.push({action,resolve,reject}))});
 vm.runInContext(s.slice(s.indexOf('  const pendingReads='),s.indexOf('  async function apiRequest(')),c);
 const first=c.api('getStudents'),second=c.api('getStudents');
 assert.equal(calls.length,1);calls[0].resolve({ok:true});
 await Promise.all([first,second]);
 const retry=c.api('getStudents');assert.equal(calls.length,2);calls[1].reject(Error('offline'));
 await assert.rejects(retry,/offline/);
 const fresh=c.api('getStudents');assert.equal(calls.length,3);calls[2].resolve({ok:true});await fresh;
 const w1=c.api('addLeave',{}),w2=c.api('addLeave',{});
 assert.equal(calls.length,5);calls[3].resolve({ok:true});calls[4].resolve({ok:true});await Promise.all([w1,w2]);
});


test('staged leave conflict detection respects gaps, different people and cross-day boundaries',()=>{
 const s=read('leave.js'),app=read('app.js'),c=vm.createContext({A:{fmtDate:d=>d.toISOString().slice(0,10).replaceAll('-','/')}});
 vm.runInContext(app.slice(app.indexOf('  function leavePeriodsOn('),app.indexOf('  // ── 今天請假的同學'))+';A.leavePeriodsOn=leavePeriodsOn;',c);
 vm.runInContext(s.slice(s.indexOf('  function stagedOverlap('),s.indexOf('  // pre：欄位')),c);
 const row={key:'student',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:7,periods:[1,5,7]};
 assert.equal(c.stagedOverlap(row,{...row,periods:[6]}),false);
 assert.equal(c.stagedOverlap(row,{...row,periods:[5]}),true);
 assert.equal(c.stagedOverlap(row,{...row,key:'helper'}),false);
 assert.equal(c.stagedOverlap({...row,to:'2026/10/26',periods:null,toP:2},{...row,from:'2026/10/26',to:'2026/10/26',periods:[2]}),true);
});
