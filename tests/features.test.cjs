const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../gas/Code.gs'), 'utf8');

class Sheet {
  constructor() { this.rows = []; }
  deleteRow(row) { this.rows.splice(row-1,1); }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return 1000; }
  setFrozenRows() {}
  appendRow(r) { this.rows.push([...r]); }
  getRange(row, col, nr = 1, nc = 1) {
    const s = this;
    return {
      getValues() { return Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => s.rows[row+i-1]?.[col+j-1] ?? '')); },
      getValue() { return this.getValues()[0][0]; },
      getDisplayValues() { return this.getValues().map(r=>r.map(v=>String(v))); },
      setValues(v) { for(let i=0;i<nr;i++) for(let j=0;j<nc;j++) { s.rows[row+i-1] ||= []; s.rows[row+i-1][col+j-1] = v[i][j]; } return this; },
      setValue(v) { return this.setValues([[v]]); },
      clearContent() { return this.setValue(''); },
      setNumberFormat() { return this; }, setFontWeight() { return this; }, setBackground() { return this; },
    };
  }
}
function setup(when = '2026-10-23T08:00:00Z') {
  let clock = Date.parse(when), seq = 0;
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  const sheets = {}, props = {}, mails = [], spend = [];
  const db = { getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = new Sheet() };
  const local = d => new Date(d.getTime()+8*3600000);
  const c = vm.createContext({ Date: ClockDate, console,
    Logger: {log(){}},
    PropertiesService: {getScriptProperties: () => ({getProperty:k=>props[k] ?? null,setProperty(k,v){props[k]=v;}})},
    Utilities: {
      getUuid: () => 'uuid-'+ ++seq,
      formatDate(d,tz,f) { const x=local(d), day=x.toISOString().slice(0,10).replaceAll('-','/'); if(f==='u') return String(x.getUTCDay()||7); if(f==='HHmm') return x.toISOString().slice(11,16).replace(':',''); if(f==='yyyy/MM/dd') return day; return day+' '+x.toISOString().slice(11,16); },
      parseDate(s,tz,f) { return new ClockDate(s.replaceAll('/','-')+(s.length===10?'T00:00:00+08:00':'+08:00')); },
    },
  });
  vm.runInContext(source, c);
  Object.assign(c, {
    getSS: () => db, withLock: fn=>fn(), botMail: (list,from)=>mails.push(...list.map(x=>({to:x[0],text:x[1],from}))),
    getStudents:()=>({students:['cadre','inspector','helper','student']}),
    cadreRoles:k=>k==='cadre'?['班長']:[], courseHelperRoles:k=>k==='helper'?['英文小老師']:[], isInspector:k=>k==='inspector',
    scoringKeys:()=>['cadre','inspector','helper'],
    spendRows:()=>spend, addSpend:(who,points,use,target,note)=>spend.push({who,points,use,target,note,t:clock}),
    getLeave:()=>({ok:true}), resetAt:()=>0,
  });
  return {c,sheets,props,mails,spend, Date:ClockDate,setTime:t=>clock=Date.parse(t),eval:s=>vm.runInContext(s,c)};
}
function seedLeave(t, status='已上傳假卡') {
  const sh = t.eval('leaveSheet()');
  sh.appendRow(['leave1',new t.Date('2026-10-15T08:00:00Z'),'student','病假','2026/10/15',1,'2026/10/15',7,'',status,'photo1','','student',new t.Date(),new t.Date('2026-10-17T08:00:00Z'),'']);
  return sh;
}

test('parent contact is teacher-only, persistent and independent of leave approval and penalties',()=>{
  const t=setup(), sh=seedLeave(t), teacher={teacher:true,key:'導師'};
  const before=JSON.stringify(sh.rows), penalties=JSON.stringify(t.c.leaveLatePenalties(0));
  assert.throws(()=>t.c.setLeaveParentContact({key:'student'},'leave1',true),/只有導師/);
  assert.throws(()=>t.c.setLeaveParentContact(teacher,'missing',true),/找不到/);
  assert.throws(()=>t.c.setLeaveParentContact(teacher,'leave1','true'),/正確/);
  t.c.setLeaveParentContact(teacher,'leave1',true);
  assert.equal(t.eval("controlRead('LEAVE_PARENT:leave1',{}).contacted"),true);
  assert.ok(t.eval("controlRead('LEAVE_PARENT:leave1',{}).time"));
  t.c.setLeaveParentContact(teacher,'leave1',false);
  assert.equal(t.eval("controlRead('LEAVE_PARENT:leave1',{}).contacted"),false);
  assert.equal(JSON.stringify(sh.rows),before);
  assert.equal(JSON.stringify(t.c.leaveLatePenalties(0)),penalties);
});

test('invalid card resumes full overdue period, extra -0.3 only once per upload',()=>{
  const t=setup(), sh=seedLeave(t);
  assert.equal(t.c.leaveLatePenalties(0).length,0);
  t.c.setLeaveStatus({teacher:true},'leave1','假卡上傳錯誤','重新上傳');
  assert.equal(sh.rows[1][14],'');
  assert.equal(t.c.leaveLatePenalties(0)[0].p,-0.3);
  t.c.setLeaveStatus({teacher:true},'leave1','假卡上傳錯誤','重新上傳');
  assert.equal(t.sheets['加扣分紀錄'].rows.length,2);
  assert.equal(t.sheets['加扣分紀錄'].rows[1][2],-0.3);
  sh.rows[1][14]=new t.Date(); sh.rows[1][9]='已上傳假卡';
  t.setTime('2026-10-25T08:00:00Z');
  assert.equal(t.c.leaveLatePenalties(0)[0].p,-0.3);
  t.c.setLeaveStatus({teacher:true},'leave1','假卡上傳錯誤','再次錯誤');
  assert.equal(t.sheets['加扣分紀錄'].rows.length,3);
  assert.equal(t.c.leaveLatePenalties(0)[0].p,-0.5);
});
test('students cannot invalidate cards; unuploaded card cannot be penalized',()=>{
  const t=setup(), sh=seedLeave(t);
  assert.throws(()=>t.c.setLeaveStatus({key:'student'},'leave1','假卡上傳錯誤',''),/只有導師/);
  sh.rows[1][14]='';
  assert.throws(()=>t.c.setLeaveStatus({teacher:true},'leave1','假卡上傳錯誤',''),/沒有新的假卡/);
});
test('homework late rate is -0.2 per started day, stopped at submission',()=>{
  const t=setup();
  t.c.hwRows=()=>[{end:Date.parse('2026-10-22T07:00:00Z'),target:'all',done:{student:Date.parse('2026-10-22T08:00:00Z')},name:'作業'}];
  t.c.hwTargets=()=>['student','cadre'];
  const rows=t.c.hwLatePenalties(0);
  assert.equal(rows[0].p,-0.2); assert.equal(rows[1].p,-0.4);
});
test('scoring includes outside inspectors and course helpers, excludes ordinary students',()=>{
  const {c}=setup();
  for(const k of ['cadre','inspector','helper']) assert.equal(c.canScoreKey(k),true);
  assert.equal(c.canScoreKey('student'),false);
  assert.throws(()=>c.addPoints([{student:'student',points:1,reason:'test'}],{key:'student'}),/不能登記/);
});
test('Friday reminders are sent once; next week missing self-score costs -0.1 once',()=>{
  const t=setup(); t.c.weeklyCadreTick(); t.c.weeklyCadreTick();
  assert.deepEqual(t.mails.map(x=>x.to).sort(),['cadre','helper','inspector']);
  const ps=t.eval('pointsSheet()');
  ps.appendRow([new t.Date(),'cadre',1,'其他','努力','cadre',new t.Date(),'manual']);
  // Someone else giving the helper points is not self-scoring.
  ps.appendRow([new t.Date(),'helper',1,'其他','努力','cadre',new t.Date(),'other']);
  t.setTime('2026-10-26T00:00:00Z'); t.c.weeklyCadreTick(); t.c.weeklyCadreTick();
  const penalties=ps.rows.slice(1).filter(r=>r[2]<0);
  assert.equal(penalties.length,2); assert.ok(penalties.every(r=>r[2]===-0.1));
  assert.deepEqual(penalties.map(r=>r[1]).sort(),['helper','inspector']);
});
test('weekly button grants once; normal self-score prevents a duplicate grant',()=>{
  const t=setup(); let eggs=0; t.c.petLay=()=>++eggs;
  t.c.weeklySelfPoint({key:'inspector'});
  assert.throws(()=>t.c.weeklySelfPoint({key:'inspector'}),/已經/);
  assert.equal(eggs,1);
  const ps=t.eval('pointsSheet()');
  ps.appendRow([new t.Date(),'helper',1,'其他','努力','helper',new t.Date(),'manual']);
  assert.throws(()=>t.c.weeklySelfPoint({key:'helper'}),/已經/);
  assert.throws(()=>t.c.weeklySelfPoint({key:'student'}),/只有/);
});
test('announcement visibility is per account and expires Monday',()=>{
  const t=setup();t.c.getBoard=()=>[{id:'p1'}];
  t.c.setBoardPref({key:'student'},'p1',true);
  assert.equal(t.c.boardPrefs({key:'student'}).hidden.length,1);
  assert.equal(t.c.boardPrefs({key:'cadre'}).hidden.length,0);
  t.c.setBoardPref({key:'student'},'p1',false);
  assert.equal(t.c.boardPrefs({key:'student'}).hidden.length,0);
  t.c.setBoardPref({key:'student'},'p1',true);
  t.setTime('2026-10-26T00:00:00Z');
  assert.equal(t.c.boardPrefs({key:'student'}).hidden.length,0);
});
test('gift bonus is once per person/box; full-capacity eggs stay pending',()=>{
  const t=setup();let room=false, eggs=0;
  t.c.petRows=()=>[]; t.c.petLay=()=>room ? ++eggs : 0;
  t.c.boxBonus({key:'student'},'box1'); t.c.boxBonus({key:'student'},'box1');
  assert.equal(t.c.boxBonusRows().length,1);assert.equal(t.c.boxBonusRows()[0].points,3);
  assert.equal(t.c.boxBonusRows()[0].egg,'');
  room=true;t.c.claimBoxEggs('student');t.c.claimBoxEggs('student');
  assert.equal(eggs,1);assert.equal(t.c.boxBonusRows()[0].egg,'已領');
  t.c.boxBonus({key:'cadre'},'box1');assert.equal(t.c.boxBonusRows().length,2);
  assert.equal(t.c.boxBonus({teacher:true},'box1'),false);
});
test('incubator costs 5, consumes once, stacks 10/20/40/80/100 and rejects others/due eggs',()=>{
  const t=setup(); const egg={id:'egg',owner:'student',status:'待孵',hatch:0};
  t.c.petRows=()=>[egg];t.c.coinsOf=()=>({coins:5});t.c.shopState=()=>({ok:true});t.c.getPets=()=>({ok:true});
  t.c.buyIncubator({key:'student'});assert.equal(t.spend[0].points,5);
  t.c.useIncubator({key:'student'},'egg');assert.equal(t.c.incubatorsOf('student'),0);
  assert.throws(()=>t.c.useIncubator({key:'student'},'egg'),/購買/);
  for(let i=0;i<3;i++){t.c.buyIncubator({key:'student'});t.c.useIncubator({key:'student'},'egg');}
  t.c.buyIncubator({key:'student'});
  assert.throws(()=>t.c.useIncubator({key:'student'},'egg'),/100%/);
  assert.equal(t.c.incubatorsOf('student'),1);
  assert.throws(()=>t.c.useIncubator({key:'cadre'},'egg'),/自己/);
  egg.status='蛋';egg.hatch=t.Date.now()-1;
  assert.throws(()=>t.c.useIncubator({key:'student'},'egg'),/揭曉/);
  t.c.coinsOf=()=>({coins:4});assert.throws(()=>t.c.buyIncubator({key:'student'}),/5 點/);
});
test('actual hatching uses stacked boosts and caps success at 100%',()=>{
  for(const [uses, random, expected] of [[0,.15,'飛走'],[1,.15,'寵物'],[2,.35,'寵物'],[3,.75,'寵物'],[4,.999,'寵物']]) {
    const t=setup(), sheet=t.eval('petSheet()');
    const egg={row:2,id:'egg',owner:'student',status:'蛋',hatch:t.Date.now()-1000,hp:10,decay:'',cap:10};
    t.c.petRows=()=>[egg];t.c.petGiveAway=()=>{};t.c.petFix=()=>{};
    for(let i=0;i<uses;i++) t.spend.push({who:'student',use:'使用孵蛋器',target:'egg'});
    t.eval(`Math.random = () => ${random}`);
    t.c.petTick();assert.equal(sheet.rows[1][9],expected);
  }
});
test('gift coins are spendable income without adding grade points or creating extra eggs',()=>{
  const t=setup();t.c.petRows=()=>[];t.c.petLay=()=>0;
  t.c.boxBonus({key:'student'},'box1');
  t.c.invRows=()=>[];t.c.salesOf=()=>({items:[],income:0});t.c.packsFor=()=>[];t.c.investAwardsFor=()=>[];
  const coins=t.c.coinsOf('student');
  assert.equal(coins.coins,3);assert.equal(coins.earned,3);
  assert.equal(t.eval('pointsSheet().getLastRow()'),1);
});
test('opening the same gift box twice does not duplicate random reward, points or egg',()=>{
  const t=setup();let eggs=0;
  t.c.boxRows=()=>[{id:'box1',by:'導師'}];t.c.pickBoxReward=()=> '煙火';
  t.c.petRows=()=>[];t.c.petLay=()=>++eggs;
  const first=t.c.openGiftBox({key:'student',role:'S'},'box1',true);
  const again=t.c.openGiftBox({key:'student',role:'S'},'box1',true);
  assert.equal(first.bonus,true);assert.equal(again.bonus,false);
  assert.equal(t.c.boxBonusRows().length,1);assert.equal(eggs,1);
  assert.equal(t.eval('getSheet(SHEET_CARDS, HEAD_CARDS).getLastRow()'),2);
});
test('setup installs one hourly trigger, including when repeated',()=>{
  const t=setup(), triggers=[];
  t.c.ScriptApp={getProjectTriggers:()=>triggers,newTrigger:name=>({timeBased(){return this;},everyHours(n){assert.equal(n,1);return this;},create(){triggers.push({getHandlerFunction:()=>name});}})};
  t.c.setupFeatureUpdates();t.c.setupFeatureUpdates();
  assert.equal(triggers.length,1);
});
test('an inspector with an existing student session can score both self and classmates',()=>{
  const t=setup();t.c.readSession=()=> 'S|inspector';t.c.json=x=>x;t.c.petLay=()=>0;
  const rows=['inspector','student'].map(student=>({student,date:'2026/10/23',points:1,reason:'做好工作'}));
  const result=t.c.doPost({postData:{contents:JSON.stringify({sid:'test-session',action:'addPoints',rows})}});
  assert.equal(result.ok,true);assert.equal(t.eval('pointsSheet().getLastRow()'),3);
});

test('manual scoring preserves fractional credits and deductions and rejects invalid values',()=>{
  const t=setup();t.c.petLay=()=>0;
  const row=points=>({student:'student',date:'2026/10/23',points,reason:'工作紀錄'});
  t.c.addPoints([row(0.1),row(-0.3),row(1.5)],{teacher:true,key:'導師'});
  assert.deepEqual(Array.from(t.eval('pointsSheet().getRange(2,3,3,1).getValues()'),r=>r[0]),[0.1,-0.3,1.5]);
  for(const n of [0,NaN,Infinity,-Infinity,101]) assert.throws(()=>t.c.addPoints([row(n)],{teacher:true,key:'導師'}),/有效分數/);
  assert.equal(t.eval('pointsSheet().getLastRow()'),4);
});
test('temporary egg-delivery failure keeps gift entitlement without duplicating the random prize',()=>{
  const t=setup();t.c.boxRows=()=>[{id:'box1',by:'導師'}];t.c.pickBoxReward=()=> '煙火';t.c.petRows=()=>[];
  t.c.petLay=()=>{throw new Error('temporary failure');};
  assert.equal(t.c.openGiftBox({key:'student',role:'S'},'box1',true).bonus,true);
  t.c.openGiftBox({key:'student',role:'S'},'box1',true);
  assert.equal(t.c.boxBonusRows().length,1);assert.equal(t.c.boxBonusRows()[0].egg,'');
  assert.equal(t.eval('getSheet(SHEET_CARDS, HEAD_CARDS).getLastRow()'),2);
});
test('students can read ranking order and score details, but guests cannot',()=>{
  const t=setup();
  t.c.examRanks=()=>({per:[{rank:{cadre:1,student:2},deptRank:{cadre:1,student:2},pct:{cadre:.1,student:.2},bonus:{cadre:1,student:-1},score:{cadre:91,student:79}}]});
  t.c.rankSheetUrl=()=>'';t.c.readSession=()=> 'S|student';t.c.json=x=>x;
  const r=t.c.doPost({postData:{contents:JSON.stringify({sid:'student-session',action:'rankOrder',exam:0})}});
  assert.equal(r.ok,true);assert.equal(r.order[0],'cadre');assert.equal(r.detail.student.score,79);
  assert.throws(()=>t.c.rankOrder({key:'student',role:'G'},0),/本班同學/);
});
test('student selection view exposes queue and ranks without exposing other wishes',()=>{
  const t=setup();
  const r=t.eval(`SelEngine.view({v:1,status:'ready',order:['cadre','student'],ranks:{cadre:1,student:2},turn:0,picks:{},deferred:{},wishes:{cadre:['A1'],student:['A2']},how:{},blocked:[],seats:['A1','A2']},'student',Date.now())`);
  assert.deepEqual([...r.order],['cadre','student']);assert.equal(r.ranks.cadre,1);
  assert.deepEqual([...r.myWishes],['A2']);assert.equal(r.wishes,undefined);
});

function dutySetup() {
  const t=setup('2026-11-02T00:00:00Z');
  t.c.getStudents=()=>({students:['多01','多02','多03','多04','料01','料02','料03','料04']});
  t.c.getDuty=()=>({date:t.eval('ymd(new Date())'),list:[]});
  t.c.cleanLeaves=()=>({leaves:{}});
  return t;
}
test('daily duty chooses two per department, avoids leave and keeps a seven-day reserve',()=>{
  const t=dutySetup();t.c.cleanLeaves=()=>({leaves:{'多01':['病假']}});
  const r=t.c.dutyStateV2({teacher:true});
  assert.equal(r.today.list.length,4);assert.equal(r.today.list.filter(k=>k.startsWith('多')).length,2);
  assert.ok(!r.today.list.includes('多01'));assert.equal(r.hold[0].key,'多01');assert.equal(r.hold[0].expires,'2026/11/09');
  const again=t.c.dutyStateV2({teacher:true});assert.deepEqual([...again.today.list],[...r.today.list]);
});
test('manual department correction advances that department from the corrected second slot',()=>{
  const t=dutySetup();t.c.dutyStateV2({teacher:true});
  t.c.dutyChangeV2({teacher:true},{list:['多02','多03','料01','料02']});
  t.setTime('2026-11-03T00:00:00Z');
  const next=t.c.dutyStateV2({teacher:true});
  assert.deepEqual([...next.today.list],['多04','多01','料03','料04']);
  assert.deepEqual([...t.c.dutyStateV2({teacher:true}).today.list],[...next.today.list]);
});
test('old manual duty state repairs the next cursor without replacing today or repeating the migration',()=>{
  const t=dutySetup();
  t.eval("controlSave('DUTY_AUTO_V2',{last:'2026/11/02',cursor:{多:0,料:2},hold:[],repeat:[],days:{'2026/11/02':{list:['多02','多03','料01','料02'],by:'導師',status:{}}}})");
  assert.deepEqual([...t.c.dutyStateV2({teacher:true}).today.list],['多02','多03','料01','料02']);
  t.setTime('2026-11-03T00:00:00Z');
  assert.deepEqual([...t.c.dutyStateV2({teacher:true}).today.list],['多04','多01','料03','料04']);
});
test('restoring a reserved student does not rewind the normal duty queue',()=>{
  const t=dutySetup();t.c.dutyStateV2({teacher:true});
  t.eval("const s=controlRead('DUTY_AUTO_V2',{});s.hold=[{key:'多04',expires:'2026/11/09'}];controlSave('DUTY_AUTO_V2',s)");
  t.c.dutyChangeV2({teacher:true},{list:['多04','多02','料01','料02']});
  t.setTime('2026-11-03T00:00:00Z');
  assert.deepEqual([...t.c.dutyStateV2({teacher:true}).today.list],['多03','多04','料03','料04']);
});
test('teacher can record parent contact during leave creation; student input cannot set it',()=>{
  const t=setup();t.c.notifyNewLeave=()=>{};
  const row={key:'student',type:'事假',from:'2026/10/23',fromP:1,to:'2026/10/23',toP:2,parentContact:true};
  t.c.addLeave({teacher:true,key:'導師'},row);
  const first=t.c.leaveRows()[0];
  assert.equal(t.eval(`controlRead('LEAVE_PARENT:${first.id}',{}).contacted`),true);
  t.c.addLeave({key:'student'},{...row,fromP:3,toP:4});
  const merged=t.c.leaveRows();
  assert.equal(merged.length,1);
  assert.equal(t.eval(`controlRead('LEAVE_PARENT:${first.id}',{}).contacted`),true);
});
test('unfinished duty remains queued across same-day reads and continues next school day',()=>{
  const t=dutySetup(),r=t.c.dutyStateV2({teacher:true}),key=r.today.list[0];
  t.c.dutyChangeV2({teacher:true},{action:'bad',key});t.c.dutyStateV2({teacher:true});
  assert.ok(t.eval("controlRead('DUTY_AUTO_V2',{})").repeat.includes(key));
  t.setTime('2026-11-03T00:00:00Z');
  assert.ok(t.c.dutyStateV2({teacher:true}).today.list.includes(key));
});
test('newly registered leave replaces a scheduled duty student; manual restoration completes reserve',()=>{
  const t=dutySetup(),first=t.c.dutyStateV2({teacher:true}),key=first.today.list[0];
  t.c.cleanLeaves=()=>({leaves:{[key]:['曠課']}});
  const second=t.c.dutyStateV2({teacher:true});assert.ok(!second.today.list.includes(key));assert.ok(second.hold.some(x=>x.key===key));
  t.c.cleanLeaves=()=>({leaves:{}});
  const list=[...second.today.list],i=list.findIndex(k=>k[0]===key[0]);list[i]=key;
  const restored=t.c.dutyChangeV2({teacher:true},{list});assert.ok(restored.today.list.includes(key));assert.ok(!restored.hold.some(x=>x.key===key));
  assert.throws(()=>t.c.dutyChangeV2({key:'student'},{list}),/只有導師或幹部/);
});
test('cadres can register absence with author and time; ordinary students cannot',()=>{
  const t=setup('2026-11-02T00:00:00Z');
  assert.throws(()=>t.c.recordAbsence({key:'student'},{key:'student',date:'2026/11/02'}),/只有/);
  t.c.recordAbsence({key:'cadre'},{key:'student',date:'2026/11/02',fromP:1,toP:7});
  const row=t.c.leaveRows()[0];assert.equal(row.type,'曠課');assert.equal(row.by,'cadre');assert.ok(row.t>0);
  assert.equal(t.c.cleanLeaves('2026/11/02').leaves.student.length,1);
  assert.throws(()=>t.c.recordAbsence({key:'cadre'},{key:'student',date:'2026/11/02',fromP:1,toP:7}),/已有/);
});
test('teacher removal reduces actual free-card inventory without charging or refunding coins',()=>{
  const t=setup();t.c.shopState=()=>({ok:true});t.c.adminItemList=()=>[{key:'student',items:[{type:'card',id:'煙火',name:'煙火',n:2}]}];
  t.eval("getSheet(SHEET_CARDS,HEAD_CARDS).appendRow([new Date(),'student','煙火',2,'贈送'])");
  t.c.adminRemoveItem({teacher:true},{key:'student',type:'card',id:'煙火',n:1});
  assert.equal(t.c.heldCards('student').煙火,1);assert.equal(t.spend.length,0);
  assert.throws(()=>t.c.adminRemoveItem({key:'cadre'},{key:'student',type:'card',id:'煙火'}),/只有導師/);
});
test('work selection enforces turn, capacity and locked roles, then persists more than two assignees',()=>{
  const t=setup();t.c.rosterWithOutdoor=()=>({jobs:{J06:['old']}});t.c.getRoster=()=>({inspectors:{I1:'student'}});t.c.rankOrder=()=>({order:['cadre','inspector','helper'],label:'第一次段考'});
  assert.throws(()=>t.c.workPickConfigure({key:'cadre'},{defs:[]}),/只有導師/);
  t.c.workPickConfigure({teacher:true},{defs:[{id:'in:J06',name:'玻璃',cap:3},{id:'in:DUTY',name:'值日生',cap:4},{id:'in:I1',name:'環保',cap:1}]});
  assert.equal(t.c.workDefinitions().length,3);
  t.eval("getSheet(SHEET_ROSTER,HEAD_ROSTER).appendRow(['J06','玻璃','old',''])");
  t.c.workPickStart({teacher:true},{exam:0,mode:'online'});
  assert.equal(t.eval("getSheet(SHEET_ROSTER,HEAD_ROSTER).rows[1][2]"),'');
  assert.equal(t.eval("controlRead('WORK_PREVIOUS_ROSTER',{}).roster.jobs.J06[0]"),'old');
  assert.throws(()=>t.c.workPickChoose({key:'helper'},{id:'in:J06'}),/還沒輪到/);
  assert.throws(()=>t.c.workPickChoose({teacher:true},{id:'in:J06'}),/自行選擇/);
  t.c.workPickChoose({key:'cadre'},{id:'in:J06'});
  assert.equal(t.eval("controlRead('ROSTER_EXTRA_IN',{}).J06[0]"),'cadre');
  for(const key of ['inspector','helper'])t.c.workPickChoose({key},{id:'in:J06'});
  assert.equal(t.eval("controlRead('ROSTER_EXTRA_IN',{})").J06.length,3);
  assert.equal(t.c.workPickView({key:'helper'}).open,false);
});
test('online seats start from the selected exam and only advance after the current student picks',()=>{
  const t=setup(), cache=new Map();
  t.c.CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})};
  t.c.PropertiesService={getScriptProperties:()=>({
    getProperty:k=>t.props[k]??null, setProperties:values=>Object.assign(t.props,values),
    deleteProperty:k=>{delete t.props[k];},
  })};
  t.c.rankOrder=(_who,exam)=>{
    assert.equal(exam,1);
    return {label:'第二次段考班名次',order:['cadre','student'],noRank:[],detail:{cadre:{rank:1},student:{rank:2}}};
  };
  t.c.readSession=s=>s==='cadre'?'C|cadre':'S|student';
  t.c.json=x=>x;
  const post=req=>t.c.doPost({postData:{contents:JSON.stringify(req)}});
  const started=t.c.selLoad({teacher:true},{exam:1,seats:['1-1','1-2']}).sel;
  assert.equal(started.waiting,'cadre');
  assert.equal(started.deadline,0);
  assert.equal(post({action:'stuState',sid:'cadre'}).sel.myTurn,true);
  assert.match(post({action:'selCmd',sid:'cadre',cmd:'reset'}).error,/權限|導師/);
  assert.match(post({action:'stuPick',sid:'student',round:started.loadedAt,seat:'1-1'}).error,/還沒輪到/);
  assert.match(post({action:'stuPick',sid:'cadre',round:1,seat:'1-1'}).error,/輪次已變更/);
  assert.equal(post({action:'stuPick',sid:'cadre',round:started.loadedAt,seat:'1-1'}).ok,true);
  assert.equal(post({action:'stuState',sid:'student'}).sel.myTurn,true);
  assert.match(post({action:'stuPick',sid:'student',round:started.loadedAt,seat:'1-1'}).error,/已經被選/);
  assert.equal(post({action:'stuPick',sid:'student',round:started.loadedAt,seat:'1-2'}).sel.status,'done');
});
test('daily repeat preference remains per-user and can retain an older announcement',()=>{
  const t=setup();t.c.getBoard=()=>[{id:'post'}];
  t.c.boardRepeat({key:'student'},{id:'post',repeat:true});
  assert.deepEqual([...t.c.boardPrefs({key:'student'}).repeat],['post']);
  assert.equal(t.c.boardPrefs({key:'cadre'}).repeat.length,0);
  t.c.boardRepeat({key:'student'},{id:'post',repeat:false});assert.equal(t.c.boardPrefs({key:'student'}).repeat.length,0);
});
test('absence supports morning period zero and keeps original author after a cadre cancels',()=>{
  const t=setup('2026-11-02T00:00:00Z');
  t.c.recordAbsence({key:'cadre'},{key:'student',date:'2026/11/02',fromP:0,toP:0});
  const first=t.c.leaveRows()[0];assert.equal(first.toP,0);
  t.c.cancelLeave({key:'helper'},first.id);
  const row=t.c.leaveRows()[0];assert.equal(row.by,'cadre');assert.equal(row.cancelBy,'helper');assert.equal(row.status,'已取消');
  assert.equal(t.c.cleanLeaves('2026/11/02').leaves.student,undefined);
});
test('control data chunks preserve a large Chinese roster within script-property size limits',()=>{
  const t=setup();t.eval(`controlSave('BIG', {data:'同學名單'.repeat(2000)})`);
  assert.equal(t.eval(`controlRead('BIG',{}).data.length`),8000);
  assert.ok(Object.values(t.props).every(x=>Buffer.byteLength(x,'utf8')<9000));
});
test('teacher removal of an active weather card actually expires the effect',()=>{
  const t=setup();t.c.shopState=()=>({ok:true});t.c.adminItemList=()=>[{key:'student',items:[{type:'effect',id:'wx1',name:'小太陽卡',n:1}]}];
  t.eval(`getSheet(SHEET_SPEND,HEAD_SPEND).appendRow([new Date(),'student',5,'小太陽卡','student','2099/01/01','wx1'])`);
  t.c.adminRemoveItem({teacher:true},{key:'student',type:'effect',id:'wx1'});
  assert.equal(t.eval(`getSheet(SHEET_SPEND,HEAD_SPEND).getRange(2,6).getValue()`),'1900/01/01');
  assert.equal(t.eval(`getSheet(SHEET_SPEND,HEAD_SPEND).getRange(2,3).getValue()`),5);
});


test('weather expiry normalizes Sheets Date cells and rejects malformed expiry',()=>{
  const t=setup('2026-11-02T08:00:00Z');
  // Restore the real parser, which Sheets uses for date-formatted notes.
  vm.runInContext(source.slice(source.indexOf('function spendRows()'),source.indexOf('function addSpend(')),t.c);
  const sh=t.eval('getSheet(SHEET_SPEND, HEAD_SPEND)');
  sh.appendRow([new t.Date(),'student',5,'小太陽卡','student',new t.Date('2026-10-30T04:00:00Z'),'expired']);
  sh.appendRow([new t.Date(),'student',5,'小雨傘卡','student',new t.Date('2026-11-02T04:00:00Z'),'today']);
  sh.appendRow([new t.Date(),'student',5,'小太陽卡','student','not a date','invalid']);
  assert.equal(t.eval('spendRows()[0].note'),'2026/10/30');
  assert.equal(t.c.weatherList().length,1);assert.equal(t.c.weatherList()[0].kind,'rain');
  t.setTime('2026-11-02T16:00:00Z');assert.equal(t.c.weatherList().length,0);
});


test('work capacity reports exact deficit and unsaved settings separately',()=>{
 const t=setup();t.c.rosterWithOutdoor=()=>({jobs:{J06:['old']}});t.c.getStudents=()=>({students:['a','b','c','d','fixed']});t.c.getRoster=()=>({inspectors:{I1:'fixed'}});t.c.rankOrder=()=>({order:['a','b','c','d'],label:'測試'});
 assert.throws(()=>t.c.workPickStart({teacher:true},{exam:0}),/尚未儲存/);
 t.c.workPickConfigure({teacher:true},{defs:[{id:'in:J01',name:'內掃',cap:0},{id:'out:J01',name:'外掃',cap:1}]});
 const c=t.c.workPickView({teacher:true}).capacity;
 assert.equal(c.inside,0);assert.equal(c.outside,3);assert.equal(c.total,3);assert.equal(c.required,4);assert.equal(c.shortage,1);
 assert.throws(()=>t.c.workPickStart({teacher:true},{exam:0}),/還差 1 個名額/);
 t.c.workPickConfigure({teacher:true},{defs:[{id:'in:J01',name:'內掃',cap:1},{id:'out:J01',name:'外掃',cap:1}]});
 assert.equal(t.c.workPickView({teacher:true}).capacity.shortage,0);t.c.workPickStart({teacher:true},{exam:0});
});


test('only indoor environmental officer is fixed; outdoor inspectors can be replaced by picks',()=>{
 const t=setup();t.c.rosterWithOutdoor=()=>({jobs:{J06:['old']}});t.c.getRoster=()=>({inspectors:{},jobs:{}});t.c.cadreMap=()=>({cadre:['衛生']});t.c.rankOrder=()=>({order:['cadre','inspector','helper','student'],label:'測試'});
 t.c.workPickConfigure({teacher:true},{defs:[{id:'in:J01',name:'掃地',cap:1}]});
 const cap=t.c.workPickView({teacher:true}).capacity;assert.equal(cap.fixed,1);assert.equal(cap.required,3);assert.equal(cap.total,3);assert.equal(cap.shortage,0);
 const started=t.c.workPickStart({teacher:true},{exam:0});assert.deepEqual(Array.from(started.order),['inspector','helper','student']);
 t.c.workPickChoose({key:'inspector'},{id:'out:I1'});t.c.workPickChoose({key:'helper'},{id:'out:I2'});t.c.workPickChoose({key:'student'},{id:'in:J01'});
 const rows=t.eval('getSheet(SHEET_OUT,HEAD_ROSTER).rows');assert.ok(rows.some(r=>r[0]==='I1'&&r[2]==='inspector'));assert.ok(rows.some(r=>r[0]==='I2'&&r[2]==='helper'));
 assert.equal(t.eval("controlRead('ROSTER_EXTRA_OUT',{})").I1,undefined);
});


test('earned swap card transfers one owned card without buying or charging points',()=>{
 const t=setup();t.c.shopState=()=>({ok:true});t.c.coinsOf=()=>{throw Error('must not charge or check points for transfer');};
 t.eval("getSheet(SHEET_CARDS,HEAD_CARDS).appendRow([new Date(),'student','交換位置卡',1,'段考獎勵'])");
 assert.equal(t.c.heldCards('student').交換位置卡,1);
 t.c.giftCard({key:'student'},'交換位置卡','cadre');
 assert.equal(t.c.heldCards('student').交換位置卡,undefined);assert.equal(t.c.heldCards('cadre').交換位置卡,1);
 assert.equal(t.spend.length,1);assert.equal(t.spend[0].points,0);assert.equal(t.spend[0].use,'轉送道具');
 assert.throws(()=>t.c.giftCard({key:'student'},'交換位置卡','helper'),/沒有可轉送/);assert.equal(t.spend.length,1);
 t.c.giftCard({key:'cadre'},'交換位置卡','helper');assert.equal(t.c.heldCards('helper').交換位置卡,1);
 assert.throws(()=>t.c.giftCard({key:'helper'},'交換位置卡','helper'),/請選擇/);
});


test('all held special cards transfer without points or accidentally activating effects',()=>{
 const t=setup();t.c.shopState=()=>({ok:true});t.c.coinsOf=()=>{throw Error('must not charge');};t.c.drawWeights=()=>({});
 for(const card of ['交換位置卡','竊盜卡','抽籤必中卡','煙火','小太陽卡','小雨傘卡','抽籤轉移卡']){
   t.eval(`getSheet(SHEET_CARDS,HEAD_CARDS).appendRow([new Date(),'student',${JSON.stringify(card)},1,'獎勵'])`);
   t.c.giftCard({key:'student'},card,'cadre');assert.equal(t.c.heldCards('student')[card],undefined);assert.equal(t.c.heldCards('cadre')[card],1);
 }
 assert.equal(t.c.fireworksList().length,0);assert.equal(t.c.weatherList().length,0);assert.equal(t.c.drawFx().sure.length,0);assert.equal(t.c.drawFx().transfers.length,0);assert.ok(t.spend.every(x=>x.points===0));
 for(const card of ['禮物盒','信紙','創造卡'])assert.throws(()=>t.c.giftCard({key:'student'},card,'cadre'),/不能送人/);
 t.spend.push({who:'student',points:5,use:'購買孵蛋器'});t.c.giftCard({key:'student'},'孵蛋器','cadre');assert.equal(t.c.incubatorsOf('student'),0);assert.equal(t.c.incubatorsOf('cadre'),1);
 assert.throws(()=>t.c.giftCard({key:'student'},'孵蛋器','helper'),/沒有可轉送/);
});

test('vehicle transfer moves ownership, unmounts sender pets and rejects duplicate or missing vehicles',()=>{
 const t=setup();t.c.shopState=()=>({ok:true});t.c.coinsOf=()=>{throw Error('must not charge');};t.c.petRows=()=>[{owner:'student',id:'pet1'}];
 vm.runInContext(source.slice(source.indexOf('function spendRows()'),source.indexOf('function addSpend(')),t.c);
 const sh=t.eval('getSheet(SHEET_SPEND,HEAD_SPEND)');sh.appendRow([new t.Date(),'student',10,'寵物交通工具','car','','original']);t.props.PET_RIDE=JSON.stringify({pet1:{v:'car'}});
 t.c.giftRide({key:'student'},'car','cadre');assert.equal(t.c.ridesOf(t.c.spendRows(),'student').length,0);assert.deepEqual(Array.from(t.c.ridesOf(t.c.spendRows(),'cadre')),['car']);assert.equal(JSON.parse(t.props.PET_RIDE).pet1,undefined);
 assert.throws(()=>t.c.giftRide({key:'helper'},'car','cadre'),/已經有/);assert.throws(()=>t.c.giftRide({key:'student'},'car','helper'),/沒有可轉送/);
 t.c.giftRide({key:'cadre'},'car','helper');assert.deepEqual(Array.from(t.c.ridesOf(t.c.spendRows(),'helper')),['car']);assert.equal(t.c.ridesOf(t.c.spendRows(),'cadre').length,0);
 assert.equal(sh.rows.slice(2).reduce((n,r)=>n+Number(r[2]),0),0);
});

test('missing leave card reminders go only to students, never the teacher',()=>{
 const t=setup();const sh=seedLeave(t,'已登記');sh.getRange(2,15).setValue('');t.c.leaveTick();assert.equal(t.mails.length,1);assert.equal(t.mails[0].to,'student');t.c.leaveTick();assert.equal(t.mails.length,1);
});


test('homework never ages out and only teacher term reset releases old penalties without deleting records',()=>{
 const t=setup();const all=[{id:'old',name:'舊未交',start:Date.now()-100*864e5,end:Date.parse('2026-08-01T08:00:00Z'),t:1,target:'all',done:{},by:'導師',to:'導師',list:[]}];t.c.hwRows=()=>all;
 const before=t.c.getHomework({teacher:true});assert.equal(before.items.length,1);assert.equal(before.items[0].previousTerm,false);assert.ok(t.c.hwLatePenalties(Date.now()).length>0);
 assert.throws(()=>t.c.resetHomeworkTerm({key:'cadre',role:'C'}),/只有導師/);
 const result=t.c.resetHomeworkTerm({teacher:true});assert.equal(result.items[0].previousTerm,true);assert.equal(all.length,1);assert.deepEqual(all[0].done,{});assert.equal(t.c.hwLatePenalties(0).length,0);
 all.push({...all[0],id:'new',name:'新作業'});assert.ok(t.c.hwLatePenalties(0).every(x=>x.name==='新作業'));assert.equal(t.c.getHomework({teacher:true}).items.find(x=>x.id==='new').previousTerm,false);
});

test('exam awards use department ranks, one card each, once per exam despite edits',()=>{
  const t=setup(), keys=['多01甲','多02乙','多03丙','料01丁','料02戊','料03己','料04庚'];
  const ranks=Object.fromEntries(keys.map((k,i)=>[k,i<3?i+1:i-2]));
  const R={latest:0,label:'第一次段考',cuts:[Date.parse('2026-10-01T00:00:00Z'),0,0],list:keys.map(key=>({key,dept:key[0]})),per:[{deptRank:ranks}]};
  t.c.examRanks=()=>R;t.c.getStudents=()=>({students:keys});
  t.c.grantRankCards();assert.equal(t.sheets['道具卡'],undefined);
  t.c.grantRankCards(true);
  const sh=t.sheets['道具卡'];assert.equal(sh.rows.length,6);
  assert.deepEqual(sh.rows.slice(1).map(r=>r[1]).sort(),keys.filter(k=>k!=='多03丙'&&k!=='料04庚').sort());
  assert.ok(sh.rows.slice(1).every(r=>r[3]===1));
  ranks['多03丙']=1;R.cuts[0]+=86400000;t.c.grantRankCards(true);assert.equal(sh.rows.length,6);
  Object.keys(t.props).filter(k=>k.startsWith('RANK_AWARD_')).forEach(k=>delete t.props[k]);
  t.c.grantRankCards(true);assert.equal(sh.rows.length,6); // ledger also prevents a duplicate after a failed marker write
  R.latest=1;R.label='第二次段考';R.cuts[1]=Date.parse('2026-11-01T00:00:00Z');R.per[1]={deptRank:ranks};
  t.c.grantRankCards(true);assert.equal(sh.rows.length,12);
  R.latest=0;R.label='第一次段考';R.cuts[0]=Date.parse('2027-03-01T00:00:00Z');
  t.c.grantRankCards(true);assert.equal(sh.rows.length,18); // next semester is a new award
});

test('legacy exam awards are retained and do not trigger another award on upgrade',()=>{
  const t=setup();t.c.getStudents=()=>({students:['多01甲','料01乙']});
  t.c.examRanks=()=>({latest:0,label:'第一次段考',cuts:[Date.parse('2026-10-01T00:00:00Z')],list:[{key:'多01甲',dept:'多'},{key:'料01乙',dept:'料'}],per:[{deptRank:{'多01甲':1,'料01乙':1}}]});
  const sh=t.eval('getSheet(SHEET_CARDS, HEAD_CARDS)');sh.appendRow([new t.Date('2026-09-25T00:00:00Z'),'多01甲','交換位置卡',2,'扣分統計・第一次段考 第 1 名']);
  t.c.grantRankCards(true);assert.equal(sh.rows.length,2);assert.equal(sh.rows[1][3],2);
});

test('exam top ten receive five usable incubators each once, separately from prior card awards',()=>{
  const t=setup(), keys=Array.from({length:12},(_,i)=>(i<6?'多':'料')+String(i+1).padStart(2,'0')+'生');
  const deptRank=Object.fromEntries(keys.map((k,i)=>[k,i%6+1])), rank=Object.fromEntries(keys.map((k,i)=>[k,12-i]));
  const R={latest:0,label:'第一次段考',cuts:[Date.parse('2026-10-01T00:00:00Z')],list:keys.map(key=>({key,dept:key[0]})),per:[{deptRank,rank}]};
  t.c.examRanks=()=>R;t.c.getStudents=()=>({students:keys});
  t.props['RANK_AWARD_2026-8_0']='already sent cards';
  t.c.grantRankCards(true);const sh=t.sheets['點數使用'];assert.equal(sh.rows.length,51);assert.equal(t.sheets['道具卡'],undefined);
  vm.runInContext(source.slice(source.indexOf('function spendRows()'),source.indexOf('function addSpend(')),t.c);
  keys.forEach((k,i)=>assert.equal(t.c.incubatorsOf(k),i>=2?5:0));assert.ok(sh.rows.slice(1).every(r=>r[2]===0));
  rank[keys[0]]=1;t.c.grantRankCards(true);assert.equal(sh.rows.length,51);
  delete t.props['EXAM_INCUBATOR_2026-8_0'];t.c.grantRankCards(true);assert.equal(sh.rows.length,51);
  R.latest=1;R.label='第二次段考';R.cuts[1]=Date.parse('2026-11-01T00:00:00Z');R.per[1]={deptRank,rank};t.c.grantRankCards(true);assert.equal(t.c.incubatorsOf(keys[11]),10);
});

test('selling owned cards and incubators pays half once and never alters grades',()=>{
 const t=setup();vm.runInContext(source.slice(source.indexOf('function spendRows()'),source.indexOf('/** 竊盜卡：')),t.c);
 t.c.catalog=()=>[];t.c.petRows=()=>[];t.c.shopState=()=>({ok:true});t.c.packsFor=()=>[];t.c.investAwardsFor=()=>[];
 const cs=t.eval('getSheet(SHEET_CARDS,HEAD_CARDS)');cs.appendRow([new t.Date(),'student','交換位置卡',1,'段考獎勵']);
 t.eval("addSpend('student',0,'轉入孵蛋器','','段考獎勵')");
 assert.throws(()=>t.c.sellItem({key:'helper'},'card','交換位置卡'),/已沒有/);
 t.c.sellItem({key:'student'},'card','交換位置卡');assert.equal(t.c.freeSwapCards('student'),0);assert.equal(t.c.coinsOf('student').coins,50);
 assert.throws(()=>t.c.sellItem({key:'student'},'card','交換位置卡'),/已沒有/);
 t.c.sellItem({key:'student'},'incubator','incubator');assert.equal(t.c.incubatorsOf('student'),0);assert.equal(t.c.coinsOf('student').coins,52.5);assert.equal(t.eval('pointsSheet().getLastRow()'),1);
 assert.throws(()=>t.c.sellItem({key:'student',role:'G'},'card','交換位置卡'),/只有本班/);
});

test('selling accessories preserves purchase history and removes wear; rides can be bought again',()=>{
 const t=setup();vm.runInContext(source.slice(source.indexOf('function spendRows()'),source.indexOf('/** 竊盜卡：')),t.c);
 t.c.catalog=()=>[{id:'acc1',price:12}];t.c.petRows=()=>[{id:'pet1',owner:'student'}];t.c.shopState=()=>({ok:true});
 const inv=t.eval('getSheet(SHEET_INV,HEAD_INV)');inv.appendRow(['inv1','student','acc1','配件',12,'student','2026/10/20','2026/10/30','']);
 t.c.sellItem({key:'student'},'acc','inv1');assert.equal(t.c.invRows()[0].owner,'');assert.equal(t.c.invRows()[0].price,12);assert.equal(t.c.invRows()[0].buyer,'student');assert.throws(()=>t.c.stealAcc({key:'cadre'},'inv1'),/找不到/);assert.throws(()=>t.c.sellItem({key:'student'},'acc','inv1'),/已沒有/);
 t.eval("addSpend('student',0,'寵物交通工具','car','收到贈送')");t.props.PET_RIDE=JSON.stringify({pet1:{v:'car'},other:{v:'car'}});
 t.c.sellItem({key:'student'},'ride','car');assert.equal(t.c.ridesOf(t.c.spendRows(),'student').length,0);assert.equal(JSON.parse(t.props.PET_RIDE).pet1,undefined);assert.ok(JSON.parse(t.props.PET_RIDE).other);
 t.eval("addSpend('student',10,'寵物交通工具','car','重買')");assert.deepEqual(Array.from(t.c.ridesOf(t.c.spendRows(),'student')),['car']);
 assert.equal(t.c.spendRows().filter(x=>x.use==='賣出道具').reduce((n,x)=>n-x.points,0),11);
});

test('one login endpoint distinguishes teacher, guest, cadre and student without widening guest access',()=>{
 const t=setup();t.c.rosterWithOutdoor=()=>({});t.c.newSession=(r,k)=>r+'|'+k;t.c.keyOfId=id=>id==='A123456789'?'cadre':id==='B123456789'?'student':'';t.c.Utilities.sleep=()=>{};
 t.c.outdoorRoles=()=>[];t.props.GUEST_CODE='visitor';
 assert.equal(t.c.unifiedLogin(t.eval('CONFIG.TOKEN')).role,'teacher');
 assert.equal(t.c.unifiedLogin(' ＶＩＳＩＴＯＲ ').role,'guest');assert.equal(t.c.unifiedLogin('visitor').sid,'G|任課老師');
 assert.equal(t.c.unifiedLogin('A123456789').role,'cadre');assert.equal(t.c.unifiedLogin('B123456789').role,'student');
 assert.equal(t.c.unifiedLogin('wrong').ok,false);assert.equal(t.c.unifiedLogin('').ok,false);
 t.props.GUEST_CODE='';assert.equal(t.c.unifiedLogin('wrong').ok,false);
 assert.equal(t.eval('GUEST_OK.getFaces'),1);assert.equal(t.eval('GUEST_OK.saveSeats'),undefined);assert.equal(t.eval('GUEST_OK.sellItem'),undefined);
 assert.equal(t.eval('STUDENT_OK.sellItem'),1);assert.equal(t.eval('CADRE_OK.sellItem'),1);
});

test('guest portrait response succeeds independently of optional classroom effects',()=>{
 const t=setup();t.c.faceNameMap=()=>({});t.c.linkedFaceFolder=()=>null;t.c.getFaceFolder=()=>null;
 t.c.decoMap=()=>{throw Error('optional effect unavailable');};
 const result=t.c.getFaces({},true);assert.equal(result.ok,true);assert.deepEqual(Object.keys(result.faces),[]);
 assert.throws(()=>t.c.getFaces({}),/optional effect/);
});

test('leave rejects overlapping periods across dates and lets only the teacher convert absence',()=>{
  const t=setup();
  t.c.recordAbsence({key:'cadre'},{key:'student',date:'2026/10/22',fromP:2,toP:4});
  const absence=t.c.leaveRows()[0];
  const row={type:'病假',from:'2026/10/21',fromP:7,to:'2026/10/22',toP:2};
  assert.throws(()=>t.c.addLeave({key:'student'},row),/已有請假或曠課/);
  assert.throws(()=>t.c.editLeave({key:'student'},absence.id,row),/只有導師/);
  t.c.editLeave({teacher:true},absence.id,row);
  assert.equal(t.c.leaveRows()[0].type,'病假');
  assert.equal(t.c.leaveRows()[0].status,'已登記');
  assert.equal(t.c.leaveRows()[0].by,'cadre');
  t.c.addLeave({key:'student'},{...row,from:'2026/10/22',fromP:3,toP:4});
  assert.throws(()=>t.c.editLeave({teacher:true},absence.id,{...row,toP:3}),/已有請假或曠課/);
});

test('leave deadline skips weekends and registered whole-day absences',()=>{
  const t=setup(), item={key:'student',to:'2026/11/13'};
  const absent={key:'student',from:'2026/11/16',to:'2026/11/16',fromP:1,toP:7,status:'已確認'};
  assert.equal(t.c.leaveCardDeadline(item,[]),Date.parse('2026-11-19T00:00:00+08:00'));
  assert.equal(t.c.leaveCardDeadline(item,[absent]),Date.parse('2026-11-20T00:00:00+08:00'));
});

test('only teacher can finalize; missing students receive one extra -3 and daily penalties freeze',()=>{
  const t=setup('2026-11-23T08:00:00Z'), sh=t.eval('hwSheet()');
  sh.appendRow(['hw','作業','導師',new t.Date('2026-11-20T08:00:00Z'),new t.Date('2026-11-22T08:00:00Z'),'custom','',JSON.stringify({cadre:Date.parse('2026-11-22T08:00:00Z')}),new t.Date(),'','cadre','["student","cadre"]','','']);
  assert.throws(()=>t.c.homeworkCollection({key:'cadre'},{id:'hw',close:true}),/只有導師/);
  t.c.homeworkCollection({teacher:true},{id:'hw',to:'helper'});
  const result=t.c.homeworkCollection({teacher:true},{id:'hw',close:true});
  assert.equal(result.items[0].finalMissing,1); assert.equal(result.items[0].finalized,true);
  assert.equal(t.c.hwLatePenalties(0).find(x=>x.key==='student').p,-3.2);
  assert.equal(t.c.hwLatePenalties(0).some(x=>x.key==='cadre'),false);
  t.setTime('2026-12-23T08:00:00Z');
  t.c.homeworkCollection({teacher:true},{id:'hw',close:true});
  assert.equal(t.c.hwLatePenalties(0).find(x=>x.key==='student').p,-3.2);
  assert.throws(()=>t.c.markHomework({teacher:true},'hw',{student:true}),/已結案/);
  assert.equal(t.c.hwLatePenalties(0,Date.parse('2026-11-22T20:00:00Z'))[0].p,-0.2);
});
test('completed homework is removed after two calendar months while scoring survives cleanup and reset',()=>{
  const t=setup('2026-11-23T08:00:00Z'), sh=t.eval('hwSheet()');
  const doneAt=Date.parse('2026-11-23T08:00:00Z');
  sh.appendRow(['complete','全交','導師',new t.Date('2026-11-20T08:00:00Z'),new t.Date('2026-11-22T08:00:00Z'),'custom','',JSON.stringify({student:doneAt}),new t.Date(),'','導師','["student"]','','']);
  sh.appendRow(['missing','仍未交','導師',new t.Date('2026-11-20T08:00:00Z'),new t.Date('2026-11-22T08:00:00Z'),'custom','','{}',new t.Date(),'','導師','["student"]','','']);
  const first=t.c.getHomework({teacher:true});
  assert.equal(first.items.find(x=>x.id==='complete').archiveAt,Date.parse('2027-01-23T08:00:00Z'));
  t.setTime('2027-01-23T07:59:59Z'); assert.equal(t.c.getHomework({teacher:true}).items.length,2);
  t.setTime('2027-01-23T08:00:00Z'); assert.equal(t.c.getHomework({teacher:true}).items.length,1);
  assert.equal(sh.rows.length,2); assert.equal(t.c.homeworkArchivedRows().length,1);
  assert.equal(t.c.hwLatePenalties(0).find(x=>x.name==='全交').p,-0.2);
  t.c.homeworkCleanup(); assert.equal(t.c.homeworkArchivedRows().length,1);
  t.c.resetHomeworkTerm({teacher:true}); assert.equal(t.c.hwLatePenalties(0).length,0);
});
test('homework penalties are cumulative across exam windows and respect the requested end date',()=>{
  const t=setup('2026-11-23T08:00:00Z');
  t.c.hwRows=()=>[{id:'old',name:'第一次段考前未交',end:Date.parse('2026-09-23T08:00:00Z'),target:'custom',list:['student'],done:{}}];
  const first=t.c.hwLatePenalties(Date.parse('2026-10-23T08:00:00Z'),Date.parse('2026-10-23T08:00:00Z'))[0];
  const second=t.c.hwLatePenalties(Date.parse('2026-11-23T08:00:00Z'))[0];
  assert.equal(first.p,-6); assert.equal(second.p,-12.2);
  const section=source.slice(source.indexOf('// 繳交追蹤：逾期每天扣分'),source.indexOf('// 導師填的段考成績：先讀出來'));
  assert.match(section,/hwLatePenalties\(rst, toT\)/); assert.ok(!section.includes('fromT'));
});

test('weekly investment funds accrue once per week, survive refresh, and preserve pre-launch teacher capital',()=>{
  const t=setup('2026-11-21T08:00:00Z'), E=t.c.InvestEngine;
  assert.equal(E.weeklyGrants('2026/11/20').length,0);
  assert.equal(E.weeklyGrants('2026/11/22').length,1);
  assert.equal(E.weeklyGrants('2026/11/23').length,2);
  assert.equal(E.weeklyGrants('2026/11/30').length,3);
  assert.equal(t.c.investBook([],{},[],'student').avail,1010);
  assert.equal(t.c.investBook([],{},[],'student').avail,1010);
  assert.equal(t.c.investBook([],{},[],t.eval('CONFIG.TEACHER_NAME')).avail,1000);
  t.setTime('2026-11-30T00:00:00Z');
  assert.equal(t.c.investBook([],{},[],'student').avail,1030);
});
test('teacher receives ten investment coins each Monday from launch without duplication or retroactive funding',()=>{
  const t=setup('2026-12-13T08:00:00Z'), key=t.eval('CONFIG.TEACHER_NAME');
  assert.equal(t.c.investBook([],{},[],key).avail,1000);
  t.setTime('2026-12-14T00:00:00Z');
  assert.equal(t.c.investBook([],{},[],key).avail,1010);
  assert.equal(t.c.investBook([],{},[],key).avail,1010);
  t.setTime('2026-12-20T08:00:00Z');
  assert.equal(t.c.investBook([],{},[],key).avail,1010);
  t.setTime('2026-12-21T00:00:00Z');
  assert.equal(t.c.investBook([],{},[],key).avail,1020);
});
test('weekly funds cover orders and do not inflate investment returns or trade eligibility',()=>{
  const t=setup('2026-11-30T08:00:00Z'), E=t.c.InvestEngine;
  const P={'2330':{'2026/11/23':{c:100},'2026/11/30':{c:100}}}, days=E.tradingDays(P);
  const b=t.c.investBook([],P,days,'student');
  assert.equal(b.value,1030); assert.equal(b.total,0); assert.equal(b.eligible,false);
  assert.equal(E.seasonStats(b,'2026/11').ret,0);
  assert.equal(E.seasonStats(b,'2026/11').vol,0);
  const tr=[{id:'buy',side:'買',code:'2330',ymd:'2026/11/23',hm:'10:00',t:1,amount:1015}];
  const bought=t.c.investBook(tr,P,days,'student');
  assert.equal(bought.cash,15); assert.equal(bought.pending.length,0);
  assert.ok(bought.total<0); // only the trading fee is a loss
});
test('browser and Apps Script investment engines stay identical',()=>{
  const web=fs.readFileSync(require('node:path').join(__dirname,'../js/invest-engine.js'),'utf8');
  const engine=s=>s.slice(s.indexOf('var InvestEngine = (function () {')).split('})();')[0];
  assert.equal(engine(web),engine(source));
});

test('early teacher finalization charges -3 without inventing overdue days',()=>{
  const t=setup('2026-11-23T08:00:00Z'),sh=t.eval('hwSheet()');
  sh.appendRow(['early','提早結案','導師',new t.Date('2026-11-20T08:00:00Z'),new t.Date('2026-11-30T08:00:00Z'),'custom','','{}',new t.Date(),'','導師','["student"]','','']);
  t.c.homeworkCollection({teacher:true},{id:'early',close:true});
  const penalty=t.c.hwLatePenalties(0)[0];assert.equal(penalty.p,-3);assert.equal(penalty.days,0);
});

test('cleaning pauses only for leave covering period 6 while daily leave information stays complete',()=>{
 const t=setup('2026-11-24T06:00:00Z'),d='2026/11/24';
 const leave=(key,fromP,toP,from=d,to=d,status='已登記')=>({key,fromP,toP,from,to,status,type:'病假'});
 t.c.leaveRows=()=>[leave('morning',1,4),leave('fifth',5,5),leave('sixth',6,6),leave('seventh',7,7),leave('whole',0,7),leave('multiMorning',6,4,'2026/11/23',d),leave('multiAfternoon',6,4,d,'2026/11/25'),leave('interior',7,1,'2026/11/23','2026/11/25'),leave('cancelled',6,6,d,d,'已取消')];
 const r=t.c.cleanLeaves(d);
 assert.equal(Object.keys(r.leaves).length,8);
 assert.deepEqual(Object.keys(r.cleaningLeaves).sort(),['interior','multiAfternoon','sixth','whole'].sort());
 assert.ok(r.leaves.morning); assert.ok(!r.cleaningLeaves.morning);
});

test('weekend leave endpoints and absence are rejected; Friday through Monday remains valid',()=>{
 const t=setup('2026-11-30T00:00:00Z');
 assert.throws(()=>t.c.assertLeaveSchoolDays('2026/11/28','2026/11/28'),/星期六、日/);
 assert.throws(()=>t.c.assertLeaveSchoolDays('2026/11/29','2026/11/30'),/星期六、日/);
 assert.throws(()=>t.c.assertLeaveSchoolDays('2026/11/27','2026/11/29'),/星期六、日/);
 assert.doesNotThrow(()=>t.c.assertLeaveSchoolDays('2026/11/27','2026/11/30'));
 assert.throws(()=>t.c.assertLeaveSchoolDays('2026/02/30','2026/03/02'),/有效日期/);
 assert.throws(()=>t.c.recordAbsence({teacher:true},{key:'student',date:'2026/11/28'}),/星期六、日/);
 t.c.leaveRows=()=>[{key:'student',from:'2026/11/27',to:'2026/11/30',fromP:1,toP:7,type:'病假',status:'已登記'}];
 assert.equal(Object.keys(t.c.cleanLeaves('2026/11/28').leaves).length,0);
 assert.equal(Object.keys(t.c.cleanLeaves('2026/11/30').leaves).length,1);
});

test('teacher pet equipment requires the owner inventory and never grants a vehicle implicitly',()=>{
 const t=setup();t.c.petRows=()=>[{id:'pet',owner:'student',status:'寵物'}];t.c.getPets=()=>({ok:true});
 assert.throws(()=>t.c.petRide({teacher:true},'pet',{v:'car'}),/主人尚未持有/);
 assert.equal(t.spend.length,0);
 t.spend.push({who:'student',use:'寵物交通工具',target:'car',t:Date.now()});
 assert.equal(t.c.petRide({teacher:true},'pet',{v:'car'}).ok,true);
 assert.equal(t.spend.length,1);assert.equal(JSON.parse(t.props.PET_RIDE).pet.v,'car');
 assert.throws(()=>t.c.petRide({key:'other'},'pet',{v:'car'}),/只有寵物的主人/);
});
test('student portrait summarizes exactly ten dates including today with current cleaning and private attendance',()=>{
 const t=setup('2026-12-04T08:00:00Z');
 const live=t.eval('liveSheet()');
 live.appendRow(['2026/12/04','unit1',JSON.stringify({status:{student:'不好'}})]);
 live.appendRow(['2026/12/04','unit1',JSON.stringify({status:{student:'好'}})]);
 live.appendRow(['2026/12/03','unit2',JSON.stringify({status:{student:'不好'},absent:{student:true}})]);
 live.appendRow(['2026/11/24','old',JSON.stringify({status:{student:'不好'}})]);
 const ps=t.eval('pointsSheet()');ps.appendRow([new t.Date('2026-12-04T00:00:00Z'),'student',-1,'其他','未評分','導師',new t.Date(),'p1']);
 t.c.leaveRows=()=>[{key:'student',status:'已登記',type:'病假',from:'2026/12/04',to:'2026/12/04',fromP:1,toP:3,note:'不可外洩',cards:['secret']},{key:'student',status:'已確認',type:'曠課',from:'2026/12/03',to:'2026/12/03',fromP:1,toP:1}];
 const r=t.c.studentSnapshot({teacher:true},'student');
 assert.equal(r.days.length,10);assert.equal(r.days[0].date,'2026/11/25');
 assert.equal(r.days[9].date,'2026/12/04');assert.equal(r.days[9].good,1);assert.equal(r.days[9].bad,0);
 assert.deepEqual([...r.todayPeriods],[1,2,3]);assert.equal(r.points[0].p,-1);
 assert.ok(!JSON.stringify(r).includes('不可外洩'));assert.ok(!JSON.stringify(r).includes('secret'));
 assert.throws(()=>t.c.studentSnapshot({key:'other'},'student'),/僅導師/);
 assert.throws(()=>t.c.studentSnapshot({role:'G',key:'guest'},'student'),/請先登入/);
 assert.equal(t.c.studentSnapshot({key:'student'},'student').ok,true);
});
test('a stale session student name resolves to the current roster key before cadre authorization',()=>{
 const t=setup();t.c.readSession=()=> 'S|多09舊姓名';t.c.getStudents=()=>({students:['多09林綺岳']});
 t.c.cadreRoles=k=>k==='多09林綺岳'?['總務']:[];t.c.json=x=>x;t.c.addPoints=(rows,who)=>({ok:true,key:who.key});
 const r=t.c.doPost({postData:{contents:JSON.stringify({action:'addPoints',sid:'existing',rows:[]})}});
 assert.equal(r.ok,true);assert.equal(r.key,'多09林綺岳');
});

test('completed or empty work-pick flags do not block manual roster saves',()=>{
 const t=setup();t.c.rosterWithOutdoor=()=>({jobs:{},inspectors:{}});t.c.saveOutdoor=()=>{};
 t.eval("controlSave('WORK_PICK',{open:true,order:['student'],turn:0,picks:{student:'out:I1'},session:'old'})");
 assert.equal(t.c.saveRoster({jobs:{J01:['student']},inspectors:{}},{teacher:true}).ok,true);
 const state=t.eval("controlRead('WORK_PICK',{})");assert.equal(state.open,false);assert.equal(state.pendingSync,false);assert.ok(state.manualEditAt);
 t.eval("controlSave('WORK_PICK',{open:true})");assert.equal(t.c.saveRoster({jobs:{},inspectors:{}},{teacher:true}).ok,true);
});
test('active work selection requires teacher confirmation, backs up once, and cannot overwrite a manual edit later',()=>{
 const t=setup();t.c.rosterWithOutdoor=()=>({jobs:{J01:['cadre']}});let outside;
 t.c.saveOutdoor=x=>outside=x;
 t.eval("controlSave('WORK_PICK',{open:true,order:['cadre','student'],turn:1,picks:{cadre:'in:J01'},session:'round1'})");
 const request={jobs:{J01:['helper']},inspectors:{I1:'inspector'},outdoor:{jobs:{J01:['student']},inspectors:{I1:'cadre'}}};
 assert.throws(()=>t.c.saveRoster(request,{teacher:true}),/尚有 1 人未選/);
 assert.throws(()=>t.c.saveRoster(request,{key:'cadre'},{stopWorkPick:true,workSession:'round1'}),/工作選填/);
 assert.throws(()=>t.c.saveRoster(request,{teacher:true},{stopWorkPick:true,workSession:'new-round'}),/輪次已變更/);
 t.c.saveRoster(request,{teacher:true},{stopWorkPick:true,workSession:'round1'});
 assert.equal(outside.inspectors.I1,'cadre');assert.equal(t.eval("controlRead('WORK_PICK',{}).open"),false);
 assert.equal(t.eval("controlRead('WORK_MANUAL_BACKUP',{}).state.picks.cadre"),'in:J01');
 assert.throws(()=>t.c.workPickApply({teacher:true},{session:'round1'}),/人工修改/);
});
test('reading finished work selection persists a closed status instead of leaving a stale flag',()=>{
 const t=setup();t.c.workFixedKeys=()=>['inspector'];t.c.workDefinitions=()=>[];
 t.eval("controlSave('WORK_PICK',{open:true,order:['student'],turn:0,picks:{student:'out:I2'}})");
 assert.equal(t.c.workPickView({teacher:true}).open,false);
 assert.equal(t.eval("controlRead('WORK_PICK',{}).open"),false);
});


test('discontinuous leave keeps gaps available and merges pending same-day entries without resetting deadlines',()=>{
 const t=setup('2026-10-23T00:00:00Z');
 const r={type:'病假',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:7,periods:[1,5,7],note:'first'};
 t.c.addLeave({key:'student'},r);
 const first=t.c.leaveRows()[0];
 assert.deepEqual(Array.from(first.periods),[1,5,7]);
 assert.equal(t.c.cleanLeaves(r.from).cleaningLeaves.student,undefined);
 t.c.addLeave({key:'student'},{...r,periods:[6]});
 const merged=t.c.leaveRows();
 assert.equal(merged.length,1);assert.equal(merged[0].id,first.id);assert.equal(merged[0].t,first.t);
 assert.deepEqual(Array.from(merged[0].periods),[1,5,6,7]);
 assert.ok(t.c.cleanLeaves(r.from).cleaningLeaves.student);
 assert.throws(()=>t.c.addLeave({key:'student'},{...r,periods:[5]}),/已有請假/);
 assert.doesNotThrow(()=>t.c.addLeave({key:'student'},{...r,type:'事假',periods:[2]}));
 assert.throws(()=>t.c.prepareLeave('student',{...r,periods:[8]},['student']),/有效/);
 assert.throws(()=>t.c.prepareLeave('student',{...r,to:'2026/10/26'},['student']),/同一天/);
 assert.ok(t.mails.every(m=>m.to==='student'));
});

test('editing a discontinuous leave preserves exact periods and checks overlap with absence',()=>{
 const t=setup(),r={type:'病假',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:7,periods:[1,5,7]};
 t.c.addLeave({key:'student'},r);const id=t.c.leaveRows()[0].id;
 t.c.editLeave({teacher:true},id,{...r,periods:[1,4]});
 assert.deepEqual(Array.from(t.c.leaveRows()[0].periods),[1,4]);
 t.c.recordAbsence({teacher:true},{key:'student',date:r.from,fromP:6,toP:6});
 assert.throws(()=>t.c.editLeave({teacher:true},id,{...r,periods:[6]}),/已有請假或曠課/);
 assert.deepEqual(Array.from(t.c.leaveRows().find(x=>x.id===id).periods),[1,4]);
 assert.ok(t.mails.every(m=>m.to==='student'));
});

test('lunch donation requires an actual order and period four leave, and falls back when preferred student is absent',()=>{
 const t=setup(),day='2026/10/23';
 const leave=(key,periods,status='已登記',type='事假')=>({key,from:day,to:day,fromP:0,toP:7,periods,status,type});
 // Persist through the production helper so property naming stays opaque to the test.
 t.eval("controlSave('LUNCH_RECIPIENT:student','helper')");
 let rows=[leave('student',[4]),leave('inspector',[1,2]),leave('cadre',[4],'已取消')];
 let result=t.c.lunchDonationsForDay(day,rows,['student','inspector','cadre']);
 assert.equal(result.length,1);assert.equal(result[0].recipient,'helper');
 rows.push(leave('helper',[4]));
 result=t.c.lunchDonationsForDay(day,rows,['student']);
 assert.equal(result[0].recipient,'');
 assert.equal(t.c.lunchDonationsForDay(day,[leave('student',[5])],['student']).length,0);
 assert.equal(t.c.lunchDonationsForDay(day,[leave('student',[4])],[]).length,0);
 assert.equal(t.c.lunchDonationsForDay(day,[leave('student',[4],'已確認','曠課')],['student']).length,0);
});

test('actual lunch date follows the previous order week and extended two-week plans',()=>{
 const t=setup('2026-10-23T00:00:00Z');
 t.c.lunchRows=week=>week==='2026/10/12'?{student:{choice:'要'}}:{helper:{choice:'不要'}};
 assert.deepEqual(Array.from(t.c.lunchOrdersForDay('2026/10/23')),['student']);
 assert.deepEqual(Array.from(t.c.lunchOrdersForDay('2026/10/24')),[]);
 t.props['LUNCH_ADJ_2026/10/05']=JSON.stringify({days:10});
 t.c.lunchRows=week=>week==='2026/10/05'?{inspector:{choice:'要'}}:{};
 assert.deepEqual(Array.from(t.c.lunchOrdersForDay('2026/10/23')),['inspector']);
 t.props['LUNCH_ADJ_2026/10/05']=JSON.stringify({days:0});
 assert.deepEqual(Array.from(t.c.lunchOrdersForDay('2026/10/23')),[]);
});

test('magic cans cost five and add one capacity without healing or exceeding the owner total',()=>{
 const t=setup(),sh=t.eval('petSheet()');
 sh.appendRow(['pet','student','',new t.Date(),'', 'cat','',2,'','寵物','','',5,'']);
 sh.appendRow(['egg','student','',new t.Date(),'', '','',3,'','待孵','','',3,'']);
 t.c.petTick=()=>{};t.c.getPets=()=>({ok:true});t.c.coinsOf=()=>({coins:10});
 t.c.magicPetCan({key:'student'},'pet');
 assert.equal(t.c.petRows()[0].cap,6);assert.equal(t.c.petRows()[0].hp,2);assert.equal(t.spend[0].points,5);
 assert.throws(()=>t.c.magicPetCan({key:'helper'},'pet'),/自己/);
 t.c.magicPetCan({key:'student'},'pet');
 assert.equal(t.c.petRows()[0].cap,7);
 assert.throws(()=>t.c.magicPetCan({key:'student'},'pet'),/已達 10/);
 assert.equal(t.spend.length,2);
 sh.getRange(2,13).setValue(5);t.c.coinsOf=()=>({coins:4});
 assert.throws(()=>t.c.magicPetCan({key:'student'},'pet'),/點數不足/);
 assert.equal(t.c.petRows()[0].cap,5);
 t.c.coinsOf=()=>({coins:10});t.c.addSpend=()=>{throw Error('write failed');};
 assert.throws(()=>t.c.magicPetCan({key:'student'},'pet'),/write failed/);
 assert.equal(t.c.petRows()[0].cap,5);
});

test('image-only announcements stay visible and image reads require a visible post',()=>{
 const t=setup();
 const sh=t.c.getSheet('公布欄',['時間','內容','發布人','編號','狀態','修改紀錄','圖片']);
 sh.appendRow([new t.Date(),'','student','picture','','','private-image']);
 sh.appendRow([new t.Date(),'hidden','student','deleted','已刪除','','private-hidden']);
 const posts=t.c.getBoard({key:'student'});
 assert.equal(posts.length,1);assert.equal(posts[0].image,true);assert.equal(posts[0].text,'');
 assert.throws(()=>t.c.getBoardImage({key:'student'},'deleted'),/找不到/);
 t.c.DriveApp={getFileById:id=>({getBlob:()=>({getContentType:()=> 'image/png',getBytes:()=>[1,2,3]})})};
 t.c.Utilities.base64Encode=()=> 'AQID';
 assert.equal(t.c.getBoardImage({key:'student'},'picture').data,'data:image/png;base64,AQID');
 assert.throws(()=>t.c.boardImageBlob('data:image/svg+xml;base64,QQ=='),/格式/);
 assert.throws(()=>t.c.boardImageBlob('data:image/png;base64,'+'A'.repeat(14000004)),/10 MB/);
});


test('teacher bulk leave supports every leave type and overlapping batches write no partial records',()=>{
 const t=setup(),row={keys:['student','helper'],type:'病假',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:2};
 t.c.addLeave({teacher:true},row);
 assert.equal(t.c.leaveRows().length,2);
 assert.equal(new Set(t.c.leaveRows().map(x=>x.key)).size,2);
 assert.throws(()=>t.c.addLeave({teacher:true},{...row,keys:['cadre','student']}),/已有請假/);
 assert.equal(t.c.leaveRows().length,2);
 assert.equal(t.c.leaveRows().some(x=>x.key==='cadre'),false);
});

test('lunch history covers the last three retained registration weeks and preserves recorded payment',()=>{
 const t=setup('2026-12-24T00:00:00Z');
 t.c.lunchRows=week=>({student:{choice:'要',paid:week==='2026/12/14',time:'12:00'},helper:{choice:'不要'}});
 const result=t.c.getLunchHistory({teacher:true});
 assert.deepEqual(Array.from(result.history,x=>x.week),['2026/12/14','2026/12/07','2026/11/30']);
 assert.equal(result.history[0].rows.find(x=>x.key==='student').paid,true);
 assert.equal(result.history[1].rows.find(x=>x.key==='student').paid,false);
 assert.throws(()=>t.c.getLunchHistory({role:'G'}),/班級帳號/);
});

test('teacher feature notes persist across reads and reject stale or unauthorized edits',()=>{
 const t=setup(),teacher={teacher:true};
 assert.throws(()=>t.c.saveFeatureNote({key:'student'},{text:'x'}),/只有導師/);
 let result=t.c.saveFeatureNote(teacher,{id:'note',text:'需要修改'});
 assert.equal(result.notes[0].text,'需要修改');
 const version=result.notes[0].version;
 t.setTime('2026-10-23T08:01:00Z');
 result=t.c.saveFeatureNote(teacher,{id:'note',text:'已修改',done:true,version});
 assert.equal(result.notes.length,1);assert.equal(result.notes[0].done,true);
 assert.throws(()=>t.c.saveFeatureNote(teacher,{id:'note',text:'舊裝置的內容',version}),/其他裝置更新/);
 assert.equal(t.c.getFeatureNotes(teacher).notes[0].text,'已修改');
});

test('cleaning checks skip lunch schedule reads outside the reminder window and on historical dates',()=>{
 const t=setup('2026-12-24T06:00:00Z');
 let calls=0;t.c.lunchOrdersForDay=()=>{calls++;return [];};
 t.c.cleanLeaves('2026/12/24');t.c.cleanLeaves('2026/12/23');
 assert.equal(calls,0);
});


test('one batch accepts different students, leave types, dates and exact periods',()=>{
 const t=setup(),teacher={teacher:true},day='2026/10/23';
 const batch=[
  {key:'student',type:'病假',from:day,to:day,fromP:1,toP:2,parentContact:true},
  {key:'helper',type:'事假',from:day,to:day,fromP:5,toP:7},
  {key:'student',type:'公假',from:'2026/10/26',to:'2026/10/26',periods:[1,5],fromP:1,toP:5}
 ];
 t.c.addLeave(teacher,{batch,batchId:'mixed-batch'});
 const rows=t.c.leaveRows();assert.equal(rows.length,3);
 assert.equal(rows[0].type,'病假');assert.equal(rows[0].fromP,1);assert.equal(rows[0].toP,2);
 assert.equal(rows[1].key,'helper');assert.equal(rows[1].type,'事假');assert.equal(rows[1].fromP,5);
 assert.deepEqual(Array.from(rows[2].periods),[1,5]);assert.equal(rows[2].from,'2026/10/26');
 assert.equal(t.eval("controlRead('LEAVE_PARENT:'+leaveRows()[0].id,{}).contacted"),true);
 assert.equal(t.eval("controlRead('LEAVE_PARENT:'+leaveRows()[1].id,{}).contacted"),undefined);
 const mails=t.mails.length;
 t.c.addLeave(teacher,{batch,batchId:'mixed-batch'});
 assert.equal(t.c.leaveRows().length,3);assert.equal(t.mails.length,mails);
 assert.throws(()=>t.c.addLeave({key:'student'},{batch}),/只有導師/);
});

test('overlap inside a staged batch is rejected before any row is written',()=>{
 const t=setup(),row={key:'student',type:'事假',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:3};
 assert.throws(()=>t.c.addLeave({teacher:true},{batch:[row,{...row,type:'病假',fromP:3,toP:4}]}),/第 2 筆.*已有/);
 assert.equal(t.c.leaveRows().length,0);
 assert.equal(t.mails.length,0);
});

test('same-day matching pending leave merges within one staged batch without filling gaps',()=>{
 const t=setup(),row={key:'student',type:'病假',from:'2026/10/23',to:'2026/10/23',fromP:1,toP:1};
 t.c.addLeave({teacher:true},{batch:[row,{...row,fromP:5,toP:7}]});
 assert.equal(t.c.leaveRows().length,1);
 assert.deepEqual(Array.from(t.c.leaveRows()[0].periods),[1,5,6,7]);
});
