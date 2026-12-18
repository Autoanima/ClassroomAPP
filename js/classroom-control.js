'use strict';
(() => {
  const A = window.App, { $, esc, toast } = A;
  const canEdit = () => A.isTeacher() || A.canPoints();
  const call = command => A.api('classControl', { command });
  let jobsWhiteboard=false;
  let workMode = A.SIM === 'jobs' ? 'live' : null;
  let jobExam = 0;
  let duty = null, jobs = null, absenceRows = [], dutyBusy = false, jobsBusy = false;
  let dutyDraft = null, dutySaving = false, dutyVersion = 0;
  const options = (keys, selected) => `<option value="">請選擇</option>${keys.map(k => `<option value="${esc(k)}"${k === selected ? ' selected' : ''}>${esc(k)}</option>`).join('')}`;
  const error = (root, err, retry) => { root.innerHTML = `<div class="panel"><p class="hw-red">${esc(err.message)}</p><button class="btn" data-cc="${retry}">重新讀取</button></div>`; };

  async function loadDuty() {
    if (dutyBusy || dutySaving) return;
    dutyBusy = true;
    const version = dutyVersion;
    try {
      const next = await call({ act: 'duty' });
      if (version !== dutyVersion) return;
      duty = next;
      if (dutyDraft && dutyDraft.date !== duty.today.date) dutyDraft = null;
      A.updateDuty(duty.today);
      if (!document.activeElement?.closest('[data-duty-slot]')) renderDuty();
    }
    catch (err) {
      if (version !== dutyVersion) return;
      if (duty) toast('值日生更新失敗：' + err.message);
      else error($('#dutyRoot'), err, 'dutyReload');
    }
    finally { dutyBusy = false; }
  }
  function renderDuty() {
    const root = $('#dutyRoot');
    if (!duty) { root.innerHTML = '<div class="panel">讀取值日生中…</div>'; return; }
    const row = duty.today, editable = duty.canEdit;
    if (row.date !== A.fmtDate(new Date())) {
      root.innerHTML = '<div class="panel"><p>日期已變更，正在更新今日值日生…</p><button class="btn" data-cc="dutyReload">重新讀取</button></div>';
      return;
    }
    let h = `<div class="panel"><h2>🧹 值日生控制</h2><p>平日每科兩位，依座號輪值；今日請假或曠課自動補位。保留區一週內可手動補當。</p><p><b>${esc(row.date)}・${esc(row.by || '')}</b></p><button class="btn" data-cc="dutyReload">重新整理排班</button></div>`;
    h += `<div class="panel"><h3>今日名單</h3>`;
    for (const dept of ['多', '料']) {
      const keys = A.students().filter(k => k.startsWith(dept)), chosen = dutyDraft?.date === row.date ? [dutyDraft.slots[dept + ':0'], dutyDraft.slots[dept + ':1']] : row.list.filter(k => k.startsWith(dept));
      h += `<h4>${dept === '多' ? '多媒科' : '資料科'}</h4><div class="duty-pick">${[0, 1].map(i => `<select data-duty-slot="${dept}:${i}"${editable ? '' : ' disabled'}>${options(keys, chosen[i])}</select>`).join('')}</div>`;
    }
    if (dutyDraft) h += '<p class="muted">名單已修改，尚未儲存；自動更新會保留你的選擇。</p>';
    if (editable && row.by !== '非上課日') h += `<button class="btn btn--primary" data-cc="dutySave">儲存今日名單</button>`;
    h += `<ul class="control-list">${row.list.map(k => `<li><b>${esc(k)}</b><span>${esc(row.status?.[k] || '待完成')}</span>${editable ? `<button class="btn" data-cc="dutyGood" data-key="${esc(k)}">已完成</button><button class="btn btn--danger" data-cc="dutyBad" data-key="${esc(k)}">工作沒做好，隔日續任</button>` : ''}</li>`).join('')}</ul></div>`;
    h += `<div class="panel"><h3>📥 值日生工作保留區（${duty.hold.length}）</h3>${duty.hold.length ? `<ul class="control-list">${duty.hold.map(x => `<li><b>${esc(x.key)}</b><span>${esc(x.date)}・${esc(x.reason)}・保留至 ${esc(x.expires)}</span>${editable ? `<button class="btn" data-cc="dutyRestore" data-key="${esc(x.key)}">帶入今日名單補當</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">目前沒有待補當的同學。</p>'}</div>`;
    h += `<details class="panel"><summary>最近排班與紀錄</summary>${Object.keys(duty.history).sort().reverse().map(d => `<p><b>${esc(d)}</b> ${duty.history[d].list.map(esc).join('、')}<br><small>最後調整：${esc(duty.history[d].by)}</small></p>`).join('')}</details>`;
    root.innerHTML = h;
  }
  function defaultDefs() {
    const roster = A.roster(), existing = jobs?.defs || [], old = Object.fromEntries(existing.map(x => [x.id, x]));
    const defs = A.D.jobs.filter(j => !j.fixed).map(j => ({ id: 'in:' + j.id, name: '內掃：' + j.title, cap: j.slots }));
    if (roster?.outdoor) (A.D.outdoor?.jobs || []).forEach(j => defs.push({ id: 'out:' + j.id, name: '外掃：' + (roster.outdoor.labels?.[j.id] || j.title), cap: j.slots }));
    if(roster?.outdoor)for(const id of ['I1','I2'])defs.push({id:'out:'+id,name:id.endsWith('1')?'外掃北區檢查人員':'外掃南區檢查人員',cap:1});
    return defs.map(d => ({...(old[d.id] || d),name:d.id==='out:I1'?'外掃北區檢查人員':d.id==='out:I2'?'外掃南區檢查人員':(old[d.id]?.name||d.name)}));
  }
  function capacityHtml(defs, required, saved, fixed=0) {
    const sum=prefix=>defs.filter(d=>d.id.startsWith(prefix)).reduce((n,d)=>n+(Number(d.cap)||0),0);
    const inside=sum('in:'),outside=sum('out:'),total=inside+outside,shortage=Math.max(0,required-total);
    return `<p>全班 ${required+fixed} 人－固定環保股長 ${fixed} 人＝需選填 ${required} 人。</p><p class="${shortage?'hw-red':''}"><b>內掃 ${inside} ＋外掃 ${outside} ＝總名額 ${total} 個；需選填 ${required} 人。${shortage?`還差 ${shortage} 個名額。`:`名額足夠${total>required?`，多 ${total-required} 個名額`:''}。`}</b></p><p class="muted small">每人選一項工作，只加總可選掃區的設定人數；外掃包含兩個可選檢查職位，各 1 人；環保股長固定不選填，值日生工作不另外占名額。${saved?'目前顯示已儲存設定。':'這是尚未儲存的設定，請先儲存人數。'}</p>`;
  }
  async function loadJobs() {
    if (jobsBusy) return;
    jobsBusy = true;
    try {
      if (!A.students().length) await A.loadStudents();
      const next = await call({ act: 'jobs' });
      if (JSON.stringify(next) !== JSON.stringify(jobs)) {
        jobs = next;
        A.renderWorkPick();
      }
    }
    catch (err) { const root = $('#jobPickRoot'); if (root) error(root, err, 'jobsReload'); }
    finally { jobsBusy = false; }
  }
  A.renderWorkPick = () => {
    const sections = $('#workPickSections');
    if (!sections || !A.started()) return;
    if (!sections.firstElementChild) {
      sections.innerHTML = [['live', '🙋 現場依序選工作'], ['online', '🌐 線上選工作']].map(([mode, title]) =>
        `<details class="jobs-fold" data-work-mode="${mode}"${workMode === mode ? ' open' : ''}><summary>${title}</summary><div data-work-body></div></details>`).join('');
      sections.querySelectorAll('details').forEach(fold => fold.addEventListener('toggle', () => {
        if (!fold.isConnected) return;
        if (!fold.open) {
          if (workMode === fold.dataset.workMode) { workMode = null; A.endWorkWhiteboard(); A.renderWorkPick(); }
          return;
        }
        workMode = fold.dataset.workMode;
        sections.querySelectorAll('[data-work-mode][open]').forEach(other => { if (other !== fold) other.open = false; });
        A.endWorkWhiteboard();
        A.renderWorkPick();
        loadJobs();
      }));
    }
    const host = workMode && sections.querySelector(`[data-work-mode="${workMode}"] > [data-work-body]`);
    const existing = $('#jobPickRoot');
    if (!host) { existing?.remove(); return; }
    if (existing?.parentElement !== host) {
      existing?.remove();
      host.innerHTML = '<div id="jobPickRoot"></div>';
    }
    const root = $('#jobPickRoot'); if (!root || !A.started()) return;
    if (!jobs) { root.innerHTML = '<div class="panel">讀取工作選填中…</div>'; loadJobs(); return; }
    root.classList.toggle('work-whiteboard',jobsWhiteboard);
    document.body.classList.toggle('work-whiteboard-open',jobsWhiteboard);
    const online = workMode === 'online';
    const sameMode = (jobs.mode || 'live') === workMode;
    const active = jobs.open && sameMode;
    let h = `<div class="work-session"><h2>${online ? '線上選工作' : '現場依序選工作'}</h2><p>${online ? '依段考班名次輪流選填。輪到你時，用自己的帳號確認一項工作。' : '導師依段考班名次在現場逐位登記工作。'} 環保股長固定；紙容器、塑膠餐盒、廚餘由值日生負責。</p><button class="btn" data-cc="jobsReload">重新整理進度</button>`;
    if (!online) h += `<button class="btn work-screen-toggle" data-cc="jobsWhiteboard">${jobsWhiteboard?'↩ 離開選工作白板':'⛶ 選工作白板全畫面'}</button>`;
    if (!online && jobs.teacher && !A.SIM) h += '<a class="btn" href="?simulate=jobs" target="_blank" rel="noopener">🧪 模擬現場依序選工作</a>';
    if (jobs.teacher) {
      if (sameMode && jobs.session && (jobs.pendingSync || Object.keys(jobs.picks || {}).length)) h += `<button class="btn" data-cc="jobsApply">同步已選名單到掃地檢查</button>`;
      h += `<div id="jobCapacitySaved">${capacityHtml(jobs.defs.length?jobs.defs:defaultDefs(),jobs.capacity?.required ?? A.students().length,!!jobs.defs.length,jobs.capacity?.fixed || 0)}</div>`;
      h += `<details class="job-config"><summary>導師設定各掃區人數</summary><p>先停止選填再更改；每位同學一個工作，總名額須足夠全班。</p><div id="jobCapacityDraft">${capacityHtml(defaultDefs(),jobs.capacity?.required ?? A.students().length,!!jobs.defs.length,jobs.capacity?.fixed || 0)}</div><div class="job-cap-grid">${defaultDefs().map(d => `<label>${esc(d.name)}<input type="number" min="0" max="44" data-job-cap="${d.id}" data-name="${esc(d.name)}" value="${d.cap}"${jobs.open || /^out:I/.test(d.id) ? ' disabled' : ''}></label>`).join('')}</div><button class="btn" data-cc="jobsConfig"${jobs.open ? ' disabled' : ''}>儲存人數設定</button></details>`;
      h += `<div class="actions"><select id="jobPickExam">${['第一次','第二次','第三次'].map((x,i)=>`<option value="${i}"${i === jobExam ? ' selected' : ''}>${x}段考順序</option>`).join('')}</select><button class="btn btn--primary" data-cc="jobsStart"${jobs.open ? ' disabled' : ''}>開放新一輪選填</button>${online ? '' : `<button class="btn" data-cc="jobsSkip"${active ? '' : ' disabled'}>目前同學延後</button>`}<button class="btn" data-cc="jobsStop"${active ? '' : ' disabled'}>停止選填</button></div>`;
    }
    if (!sameMode) {
      root.innerHTML = h + `<p>${jobs.open ? '另一種選填方式正在進行。' : '目前尚未開放此方式的選填。'}</p></div>`;
      return;
    }
    const current = jobs.order?.[jobs.turn];
    h += `<p><b>${jobs.open ? `目前輪到：${esc(current || '')}` : jobs.order?.length ? '本輪已結束／停止' : '尚未開放'}</b>${jobs.myTurn ? '・輪到你了，請選擇下方工作！' : ''}</p><div class="work-session-layout"><div class="work-options">`;
    for (const d of jobs.defs) {
      const picked = Object.keys(jobs.picks || {}).filter(k => jobs.picks[k] === d.id), available = d.cap - picked.length;
      const canPick = online ? jobs.myTurn : jobs.teacher;
      h += `<div class="work-option"><b>${esc(d.name)}</b><span>${picked.length}／${d.cap} 人</span><small>${picked.map(esc).join('、') || '尚無人選'}</small>${(online ? !jobs.teacher : jobs.teacher) ? `<button class="btn btn--primary" data-cc="jobsPick" data-id="${d.id}"${active && canPick && available > 0 ? '' : ' disabled'}>${online ? '選這項工作' : '幫目前同學選這項'}</button>` : ''}</div>`;
    }
    h += `</div><aside class="work-queue"><h3>完整選填順序（${jobs.order?.length||0} 人）</h3><ol style="--queue-rows:${Math.max(1,Math.ceil((jobs.order?.length||0)/2))}">${(jobs.order||[]).map((k,i)=>`<li class="${jobs.picks?.[k]?'done':i===jobs.turn&&jobs.open?'cur':''}" title="${esc(k)}${jobs.picks?.[k]?'・'+esc(jobs.defs.find(d=>d.id===jobs.picks[k])?.name||'已選'):''}"><span>${i+1}. ${esc(k)}</span><b>${jobs.picks?.[k]?'✓':i===jobs.turn&&jobs.open?'◀':''}</b></li>`).join('')||'<li>尚未開放選填</li>'}</ol><p class="small">◀ 目前輪到　✓ 已選完</p></aside></div></div>`;
    root.innerHTML = h;
  };
  A.endWorkWhiteboard=()=>{jobsWhiteboard=false;document.body.classList.remove('work-whiteboard-open');$('#jobPickRoot')?.classList.remove('work-whiteboard');};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&jobsWhiteboard){A.endWorkWhiteboard();A.renderWorkPick();}});
  document.addEventListener('input',e=>{
    if (e.target.id === 'jobPickExam') jobExam = Number(e.target.value);
    if(!e.target.matches('[data-job-cap]'))return;
    const defs=[...document.querySelectorAll('[data-job-cap]')].map(el=>({id:el.dataset.jobCap,cap:Number(el.value)}));
    const root=$('#jobCapacityDraft');if(root)root.innerHTML=capacityHtml(defs,jobs.capacity?.required ?? A.students().length,false,jobs.capacity?.fixed || 0);
  });
  function captureDutyDraft() {
    if (!duty || duty.today.date !== A.fmtDate(new Date())) return;
    dutyDraft = { date: duty.today.date, slots: Object.fromEntries([...document.querySelectorAll('[data-duty-slot]')].map(el => [el.dataset.dutySlot, el.value])) };
  }
  document.addEventListener('change', e => {
    if (e.target.matches('[data-duty-slot]')) captureDutyDraft();
  });
  async function reloadWorkRoster() { try { await A.reloadWorkRoster(); } catch(err) { toast(err.message); } }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-cc]'); if (!b || b.disabled) return;
    const act = b.dataset.cc;
    if(act==='jobsWhiteboard'){jobsWhiteboard=!jobsWhiteboard;A.renderWorkPick();return;}
    if (act === 'dutyReload') return loadDuty();
    if (act === 'jobsReload') { await loadJobs(); return reloadWorkRoster(); }
    if (act === 'dutyRestore') {
      const dept = b.dataset.key[0], el = $(`[data-duty-slot="${dept}:0"]`); if (el) { el.value = b.dataset.key; captureDutyDraft(); }
      return toast('已帶入該科第一個名額，請確認四位名單後儲存');
    }
    if (act.startsWith('duty')) {
      if (dutySaving) return;
      if (!duty || duty.today.date !== A.fmtDate(new Date())) {
        dutyDraft = null;
        toast('日期已變更，請確認更新後的今日名單再操作');
        await loadDuty();
        return;
      }
      let command = { act: 'dutyChange' };
      if (act === 'dutySave') command.list = [...document.querySelectorAll('[data-duty-slot]')].map(x=>x.value);
      else { command.action = act === 'dutyBad' ? 'bad' : 'good'; command.key = b.dataset.key; }
      if (act === 'dutyBad' && !await A.ask(`讓 ${b.dataset.key} 下一個上課日繼續當值日生？`, '登記未完成')) return;
      dutySaving = true;
      dutyVersion++;
      b.disabled = true;
      try {
        duty = await call(command);
        if (act === 'dutySave') dutyDraft = null;
        A.updateDuty(duty.today); renderDuty();
        toast('值日生已更新，操作人已記錄');
      } catch(err) { toast('值日生更新失敗：' + err.message); b.disabled = false; }
      finally { dutySaving = false; }

    } else if (act.startsWith('jobs')) {
      let command = { act, mode: workMode, session: jobs.session };
      if (act === 'jobsApply') {
        command.session = jobs.session;
        if (!await A.ask('同步目前已選的名單？尚未選填的同學會留在順序中，未選掃區暫時留空。', '同步名單')) return;
      }
      if (act === 'jobsConfig') command.defs = [...document.querySelectorAll('[data-job-cap]')].map(x=>({id:x.dataset.jobCap,name:x.dataset.name,cap:Number(x.value)}));
      if (act === 'jobsStart') {
        const draft=[...document.querySelectorAll('[data-job-cap]')];
        if(!jobs.defs.length||draft.some(el=>Number(el.value)!==jobs.defs.find(d=>d.id===el.dataset.jobCap)?.cap)){await A.ask('名額設定尚未儲存。請先按「儲存人數設定」，再開放選填。','設定未儲存');return;}
        const cap=jobs.capacity;
        if(cap?.shortage){await A.ask(`內掃 ${cap.inside} ＋外掃 ${cap.outside} ＝ ${cap.total} 個名額；需選填 ${cap.required} 人，還差 ${cap.shortage} 個名額。請調整後儲存。`,'總名額不足');return;}
        command.exam = Number($('#jobPickExam').value); if (!await A.ask('開始新一輪依序選工作？可選掃區的舊人員會清空，保留固定環保股長。每選一位，掃地檢查就會更新。', '開放選填')) return; }
      if (act === 'jobsPick') { command.id = b.dataset.id; command.current = jobs.order[jobs.turn]; if (!await A.ask('確定選擇這項工作？會留下選填紀錄。', '選這項')) return; }
      b.disabled = true;
      try { jobs = await call(command); A.renderWorkPick(); await reloadWorkRoster(); toast('已更新工作選填'); } catch(err) { toast(err.message); b.disabled = false; }
    }
  });

  A.renderAbsences = async () => {
    const root = $('#absenceControl'); if (!root || !canEdit()) return;
    const date = A.fmtDate(new Date()).replace(/\//g,'-');
    root.innerHTML = `<details class="panel"><summary><b>🚫 曠課登記（導師／幹部）</b></summary><p class="small">每筆保留登記人及時間，並供值日生自動排班判斷。</p><div class="attendance-form"><select id="absStudent">${options(A.students())}</select><input type="date" id="absDate" value="${date}"><label>從第 <input type="number" id="absFrom" min="0" max="7" value="1"> 節</label><label>到第 <input type="number" id="absTo" min="0" max="7" value="7"> 節</label><input id="absNote" maxlength="200" placeholder="說明（選填）"><button class="btn btn--primary" data-attendance="add">登記曠課</button></div><div id="absenceRows">讀取紀錄中…</div></details>`;
    try {
      const r = await call({act:'absences'}); absenceRows = r.rows || [];
      const rows = $('#absenceRows'); if (!rows) return;
      rows.innerHTML = absenceRows.map(x=>`<div class="absence-row"><b>${esc(x.key)}・${esc(x.from)} 第${x.fromP}～${x.toP}節</b><small>登記：${esc(x.by)}・${esc(x.time)}${x.status==='已取消' ? `・已取消（${esc(x.cancelBy)}）` : ''}</small>${x.status!=='已取消'?`<button class="btn" data-attendance="cancel" data-id="${esc(x.id)}">取消錯誤紀錄</button>`:''}</div>`).join('') || '<p class="muted">目前沒有曠課紀錄。</p>';
    } catch(err) { const rows=$('#absenceRows'); if(rows)rows.textContent=err.message; }
  };
  document.addEventListener('click', async e => {
    const b=e.target.closest('[data-attendance]');if(!b||b.disabled)return;
    b.disabled=true;
    try {
      if(b.dataset.attendance==='add') await call({act:'absence',key:$('#absStudent').value,date:$('#absDate').value.replace(/-/g,'/'),fromP:Number($('#absFrom').value),toP:Number($('#absTo').value),note:$('#absNote').value});
      else { if(!await A.ask('取消這筆曠課？原紀錄與取消人會保留。','取消曠課',true)){b.disabled=false;return;} await A.api('cancelLeave',{id:b.dataset.id}); }
      toast('已更新曠課紀錄');A.renderAbsences();A.loadLeaves(null,true);
      // 更新請假日曆與名單。
      A.refreshLeave?.();
    }catch(err){toast(err.message);b.disabled=false;}
  });
  const resumeDuty = () => {
    if (document.hidden || !A.started() || A.isGuest()) return;
    if (duty && duty.today.date !== A.fmtDate(new Date())) { dutyDraft = null; renderDuty(); }
    loadDuty();
  };
  document.addEventListener('visibilitychange', resumeDuty);
  window.addEventListener('pageshow', resumeDuty);
  A.tabHooks.duty = () => { renderDuty(); loadDuty(); };
  A.on('start', () => { if (!A.isGuest()) loadDuty(); if(A.currentTab()==='jobs')loadJobs(); });
  setInterval(() => {
    if(document.hidden||!A.started()||A.isGuest())return;
    if(A.currentTab()==='duty'&&!document.activeElement?.closest('[data-duty-slot]'))loadDuty();
  },15000);
  setInterval(() => {
    if (!document.hidden && A.started() && A.currentTab() === 'jobs' && workMode && !document.activeElement?.closest('.job-config, #jobPickExam')) loadJobs();
  }, 5000);

  // 示範模式與正式資料隔離，讓白板和控制頁可在本機試用。
  const fixedDemo = () => A.students().includes(A.roster()?.inspectors?.I1) ? [A.roster().inspectors.I1] : [];
  const previousTest = A.testSeatApi;
  A.testSeatApi = async (action, p = {}) => {
    const me = A.isTeacher() ? A.D.teacherLabel : A.me(), key = 'indoor.control.v2.test';
    const state = A.store.get(key, { duty: null, jobs: { open:false,order:[],turn:0,picks:{},defs:[] }, repeat:{} });
    if (action === 'boardPrefs') {
      const r = await previousTest(action,p); return {...r,repeat:state.repeat[me]||[]};
    }
    if(action !== 'classControl') return previousTest ? previousTest(action,p) : null;
    const c = p.command || {}, today = A.fmtDate(new Date());
    const save = () => A.store.set(key,state);
    if(c.act === 'boardRepeat') {
      state.repeat[me]=(state.repeat[me]||[]).filter(id=>id!==c.id);if(c.repeat)state.repeat[me].push(c.id);save();
      return {ok:true,repeat:state.repeat[me]};
    }
    if(c.act === 'absences') return {ok:true,rows:A.store.get('indoor.leave.v1.test',[]).filter(x=>x.type==='曠課').reverse()};
    if(c.act === 'absence') {
      if(!canEdit())throw new Error('只有幹部可登記曠課');
      const rows=A.store.get('indoor.leave.v1.test',[]);
      rows.push({id:'abs'+Date.now(),t:Date.now(),time:A.fmtTime(new Date()),key:c.key,type:'曠課',from:c.date,to:c.date,fromP:c.fromP,toP:c.toP,by:me,status:'已確認',cards:[],note:c.note||''});
      A.store.set('indoor.leave.v1.test',rows);return {ok:true};
    }
    if(c.act?.startsWith('jobs')) {
      const s=state.jobs;
      if(s.defs.length&&A.SIM)for(const id of ['out:I1','out:I2'])if(!s.defs.some(d=>d.id===id))s.defs.push({id,name:id.endsWith('1')?'外掃北區檢查人員':'外掃南區檢查人員',cap:1});
      if(!s.defs.length) { s.defs=defaultDefs();const missing=A.students().length-fixedDemo().length-s.defs.reduce((n,d)=>n+d.cap,0);if(A.SIM&&missing>0&&s.defs.length)(s.defs.find(d=>/玻璃/.test(d.name))||s.defs[0]).cap+=missing; }
      if(c.act==='jobsConfig'){if(!A.isTeacher())throw new Error('只有導師可設定');if(s.open)throw new Error('請先停止選填');s.defs=c.defs.filter(d=>/^(in|out):J\d+$|^out:I[12]$/.test(d.id)).map(d=>({...d,cap:/^out:I[12]$/.test(d.id)?1:Math.max(0,Math.min(44,Math.floor(Number(d.cap)||0)))}));}
      if(c.act==='jobsStart'){if(!A.isTeacher())throw new Error('只有導師可開放');if(s.open)throw new Error('請先停止本輪選填');if(s.defs.reduce((n,d)=>n+d.cap,0)<A.students().length-fixedDemo().length)throw new Error(`總名額不足：目前 ${s.defs.reduce((n,d)=>n+d.cap,0)} 個名額；需選填 ${A.students().length-fixedDemo().length} 人，還差 ${A.students().length-fixedDemo().length-s.defs.reduce((n,d)=>n+d.cap,0)} 個名額。請調整並儲存。`);const r=await A.testSeatApi('rankOrder',{exam:c.exam});s.order=r.order.filter(k=>!fixedDemo().includes(k));s.mode=c.mode;s.turn=0;s.picks={};s.open=true;s.session='demo-'+Date.now();s.appliedAt=0;}
      if(c.act==='jobsStop'){if(!A.isTeacher())throw new Error('只有導師可停止');s.open=false;}
      if(c.act==='jobsSkip'&&s.open){if(!A.isTeacher())throw new Error('只有導師可延後');s.order.push(s.order.splice(s.turn,1)[0]);}
      if(c.act==='jobsPick'){
        if (s.mode === 'live' && !A.isTeacher()) throw new Error('現場選填由導師登記');
        if (s.mode === 'online' && A.isTeacher()) throw new Error('線上選填由輪到的同學自行選擇');
        if(!s.open||(!A.isTeacher()&&s.order[s.turn]!==me))throw new Error('還沒輪到你');
        const d=s.defs.find(x=>x.id===c.id);if(!d||Object.values(s.picks).filter(x=>x===c.id).length>=d.cap)throw new Error('人數已滿');
        s.picks[s.order[s.turn++]]=c.id;
        if(s.turn>=s.order.length)s.open=false;
      }
      if (c.act === 'jobsApply' && (!A.isTeacher() || s.session !== c.session)) throw new Error('無法同步這輪名單');
      if (c.act === 'jobsStart' || c.act === 'jobsApply' || (c.act === 'jobsPick' && (!s.open || s.appliedAt))) {
        const roster = JSON.parse(JSON.stringify(A.roster()));
        for (const def of s.defs) {
          const names = Object.keys(s.picks).filter(key => s.picks[key] === def.id);
          const [area,id] = def.id.split(':');
          if (area === 'in') roster.jobs[id] = names;
          else if (roster.outdoor) {
            if (id.startsWith('I')) roster.outdoor.inspectors[id] = names[0] || '';
            else roster.outdoor.jobs[id] = names;
          }
        }
        s.appliedAt = Date.now();
        A.store.set('indoor.demoroster.v1.test', roster);
      }
      const inside=s.defs.filter(d=>d.id.startsWith('in:')).reduce((n,d)=>n+d.cap,0),outside=s.defs.filter(d=>d.id.startsWith('out:')).reduce((n,d)=>n+d.cap,0),fixed=fixedDemo().length,required=A.students().length-fixed;
      save();return {ok:true,...s,capacity:{inside,outside,total:inside+outside,fixed,students:A.students().length,required,shortage:Math.max(0,required-inside-outside)},teacher:A.isTeacher(),myTurn:s.open&&s.order[s.turn]===me};
    }
    if(!state.duty||state.duty.today.date!==today||(!state.duty.today.list.length && A.students().length)){
      const list=['多','料'].flatMap(d=>A.students().filter(k=>k.startsWith(d)).slice(0,2));
      state.duty={ok:true,today:{date:today,list,status:{},by:'測試自動排班'},hold:[],history:{},repeat:[]};
    }
    const d=state.duty;d.canEdit=canEdit();
    if(c.act==='dutyChange'){
      if(!canEdit())throw new Error('只有幹部可調整');
      if(c.action==='bad'){d.today.status[c.key]='工作未完成，隔日續任';d.repeat=[...new Set([...d.repeat,c.key])];}
      else if(c.action==='good'){d.today.status[c.key]='已完成';d.repeat=d.repeat.filter(k=>k!==c.key);}
      else d.today.list=c.list;
      d.today.by=me;
    }
    d.history[today]=d.today;save();return d;
  };
})();
