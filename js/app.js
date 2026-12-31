'use strict';
(() => {
  const D = window.MAP_DATA;
  const CFG = window.APP_CONFIG || {};
  const RESET_MS = (Number(CFG.resetHours) || 20) * 3600e3;
  const STATUSES = ['好', '有瑕疵', '不好', '未出席'];
  const ST_CLASS = { '好': 'good', '有瑕疵': 'flaw', '不好': 'bad', '未出席': 'absent' };
  // 清潔程度：「好／有瑕疵／不好」三選一；「未出席」可以另外加上去（例如「好＋未出席」＝有人幫忙掃好了，但本人沒來）
  // 紀錄：status[同學]＝'好'／'不好'／''，absent[同學]＝true（舊資料的 status＝'未出席' 也當作未出席）
  const stOf = (r, o) => { const s = r?.status?.[o] || ''; return { base: s === '未出席' ? '' : s, absent: s === '未出席' || !!r?.absent?.[o] }; };
  const stText = x => [x.base, x.absent ? '未出席' : ''].filter(Boolean).join('、');
  // 詳細說明：每位負責人分開寫（notes[同學]）；舊資料的整區說明（note）也一起顯示
  const noteOf = (r, o) => [r?.notes?.[o], r?.note].map(s => String(s || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('；');
  const BADGE = { good: '✓', flaw: '△', bad: '✕', absent: '缺', partial: '…' };
  // 測試模式：密碼輸入 test。使用示範名單，資料另外存放，不會寫入雲端
  const LS_MODE = 'indoor.mode.v1';
  const SIM = ['seats', 'jobs'].includes(new URLSearchParams(location.search).get('simulate')) ? new URLSearchParams(location.search).get('simulate') : '';
  const TEST = !!SIM || (() => { try { return localStorage.getItem(LS_MODE) === 'test'; } catch { return false; } })();
  const SFX = SIM ? '.sim' : TEST ? '.test' : '';
  const storage = SIM ? sessionStorage : localStorage;
  const storageKey = k => SIM ? 'classroom.sim.' + k : k;
  const LS = {
    state: 'indoor.state.v1' + SFX, settings: 'indoor.settings.v1' + SFX, queue: 'indoor.queue.v1' + SFX,
    roster: 'indoor.roster.v1' + SFX, students: 'indoor.students.v1' + SFX, ui: 'indoor.ui.v1',
  };
  // 測試模式用的名單：姓名中間以○遮住（去識別化），GitHub 上不會出現完整姓名
  const DEMO_STUDENTS = ["多01杜○昊", "多02林○廷", "多03邱○家", "多04陳○方", "多05曾○瑄", "多06謝○翰", "多07呂○晏", "多08羅○倚", "多09林○岳", "多10柯○伶", "多11張○珮", "多12張○讌", "多13陳○頎", "多14廖○涵", "多15趙○昀", "多16歐○晴", "多17歐○曦", "多18賴○瞳", "料01方○聖", "料02吳○祐", "料03張○愷", "料04許○皓", "料05鄒○軒", "料06朱○潔", "料07李○慧", "料08李○萱", "料09林○廷", "料10張○寧", "料11張○葳", "料12張○敏", "料13陳○靚", "料14陳○芊", "料15陳○琳", "料16陳○微", "料17陳○婷", "料18陳○澖", "料19彭○晴", "料20葉○芸", "料21趙○釩", "料22劉○琪", "料23蔡○芳", "料24繆○恬", "料25蘇○妮", "料26蘇○莙"];
  const DEMO_ROSTER = { inspectors: {
    I1: '料01方○聖', C1: '多08羅○倚', C2: '料07李○慧', C3: '多03邱○家', C4: '料04許○皓', C5: '多07呂○晏', C6: '多17歐○曦',
    C7: '多09林○岳', C8: '料25蘇○妮', C9: '多07呂○晏', C10: '料22劉○琪',
  }, jobs: {
    J01: ['多14廖○涵', '料02吳○祐'], J02: ['料20葉○芸', '料09林○廷'], J03: ['多02林○廷', '多16歐○晴'],
    J04: ['多03邱○家', '多15趙○昀'], J05: ['多06謝○翰', '多05曾○瑄'], J06: ['料05鄒○軒', '料08李○萱'],
    J07: ['料07李○慧', '多08羅○倚'], J08: ['料06朱○潔', '多12張○讌'], J09: ['料13陳○靚', '料22劉○琪'],
    J10: ['料11張○葳', '料16陳○微'], J11: ['料17陳○婷'], J12: ['多13陳○頎'], J13: ['多11張○珮'],
    J14: ['多10柯○伶', '多09林○岳'], J15: ['多04陳○方'], J16: ['料25蘇○妮'], CLASS: ['商一甲'],
  }, outdoor: { name: '外掃檢查紀錄（測試）', labels: {}, inspectors: { I1: '料26蘇○莙', I2: '料10張○寧' }, jobs: {
    J01: ['料15陳○琳'], J02: ['料18陳○澖'], J03: ['料04許○皓'], J04: ['料21趙○釩'], J05: ['料03張○愷'], J06: ['料19彭○晴', '料14陳○芊'],
    J07: ['多18賴○瞳'], J08: ['料24繆○恬'], J09: ['多17歐○曦'], J10: ['多07呂○晏'], J11: ['料23蔡○芳'], J12: ['多01杜○昊', '料12張○敏'],
  } } };
  // 測試模式：修改的名單只存在這台裝置
  const LS_DEMO_ROSTER = 'indoor.demoroster.v1.test';
  const demoRoster = () => (TEST && store.get(LS_DEMO_ROSTER, null)) || DEMO_ROSTER;

  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = n => String(n).padStart(2, '0');
  const WEEK = '日一二三四五六';
  const fmtDate = d => `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
  const fmtDateW = d => `${fmtDate(d)}（${WEEK[d.getDay()]}）`;
  const fmtTime = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const fmtStamp = d => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;

  // ── 儲存 ──
  const store = {
    get(k, d) { try { const v = storage.getItem(storageKey(k)); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { storage.setItem(storageKey(k), JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { storage.removeItem(storageKey(k)); } catch { /* ignore */ } },
  };
  const idb = (() => {
    let dbp;
    const open = () => dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open('indoormap' + SFX, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('photos', mode);
        const req = fn(t.objectStore('photos'));
        t.oncomplete = () => res(req && req.result);
        t.onerror = () => rej(t.error);
      });
    };
    return {
      put: (k, v) => tx('readwrite', s => s.put(v, k)),
      get: k => tx('readonly', s => s.get(k)),
      del: k => tx('readwrite', s => s.delete(k)),
      clear: () => tx('readwrite', s => s.clear()),
    };
  })();

  // role：staff（老師、環保股長，用密碼）／student（學生，用身分證字號登入選位）
  let settings = Object.assign({ gasUrl: '', token: '', inspector: '', role: '', sid: '', me: '' }, store.get(LS.settings, {}));
  if (SIM && !settings.role) Object.assign(settings, { role: 'staff', inspector: D.teacherLabel, token: 'test' });
  if(SIM==='seats')Object.assign(settings,{role:'staff',inspector:D.teacherLabel,token:'test',me:'',sid:''});
  settings.gasUrl ||= CFG.gasUrl || '';
  const migrateBackend=!TEST&&CFG.backendRevision&&settings.backendRevision!==CFG.backendRevision
    &&(settings.gasUrl===CFG.gasUrl||(CFG.previousGasUrls||[]).includes(settings.gasUrl));
  if(migrateBackend){settings.gasUrl=CFG.gasUrl;settings.backendRevision=CFG.backendRevision;}
  const saveSettings = () => store.set(LS.settings, settings);
  if(migrateBackend)saveSettings();
  const ui = Object.assign({ view: 'student', tab: SIM || 'clean', area: 'in', zoom: {}, mapInfo: true }, store.get(LS.ui, {}));   // mapInfo：地圖上預設顯示「不好」的負責人和說明
  ui.whiteboard = false;
  const saveUi = () => store.set(LS.ui, ui);
  // role：staff＝導師（統一密碼）／cadre＝幹部（自己的身分證字號）／student＝學生（身分證字號，只能選位）
  const isStudent = () => settings.role === 'student';
  const isCadre = () => settings.role === 'cadre';
  const isGuest = () => settings.role === 'guest'; // 任課老師：只能抽籤、看座位表
  const isStaff = () => settings.role === 'staff' || isCadre();
  const isTeacher = () => settings.role === 'staff';
  const usesSid = () => isStudent() || isCadre() || isGuest();

  let roster = store.get(LS.roster, null);
  const emptyState = () => ({ sessionId: null, startedAt: null, records: {} });
  let state = Object.assign(emptyState(), store.get(LS.state, {}));
  let queue = store.get(LS.queue, []);

  function save() {
    if (!store.set(LS.state, state)) toast('手機儲存空間不足，請先同步後清空紀錄');
  }
  // parts：分組的單位裡，哪些地方有狀況（{ 物件代號: true }）
  const rec = id => state.records[id] ||= { status: {}, absent: {}, notes: {}, issue: false, parts: {}, note: '', photos: [], updatedAt: 0 };
  function ensureSession() {
    if (state.startedAt) return;
    const now = new Date();
    state.startedAt = now.getTime();
    state.sessionId = 'S' + fmtStamp(now) + '-' + Math.random().toString(36).slice(2, 6);
  }

  // ── 物件名稱（同名的自動編號，由上到下）──
  const jobById = Object.fromEntries(D.jobs.map(j => [j.id, j]));
  const itemById = {};
  (() => {
    const groups = {};
    D.items.forEach(it => {
      it.owners = [];
      (groups[it.name] ||= []).push(it);
      itemById[it.id] = it;
    });
    Object.values(groups).forEach(arr => {
      arr.sort((a, b) => a.y - b.y || a.x - b.x);
      arr.forEach((it, i) => {
        it.no = arr.length > 1 ? i + 1 : '';
        it.title = it.no ? `${it.name} ${it.no}` : it.name;
        it.full = it.title;
        it.where = jobById[it.job]?.title || '';
        it.area = 'in';
      });
    });
  })();
  // 外掃區的物件（代號前面加 O:，和內掃的分開）
  const OUT_ITEMS = D.outdoor.items.map(o => ({
    ...o, id: 'O:' + o.id, oid: o.id, area: 'out', owners: [],
    title: `${o.name} ${o.no}`, full: `外掃 ${o.name} ${o.no}`, where: `外掃・${D.outdoor.zones[o.zone]}`,
  }));
  OUT_ITEMS.forEach(it => { itemById[it.id] = it; });
  const ALL_ITEMS = [...D.items, ...OUT_ITEMS];
  // ── 檢查單位：同一個工作分成好幾個地方（花圃 1～5、玻璃 A～H…）時合成一組，一次記錄 ──
  // 清潔程度整組只記一次（扣分也只算一次），各個地方可以分別勾「有狀況」。外掃依南區／北區分開。
  const UNITS = [], unitOf = {};
  (() => {
    const groups = {};
    ALL_ITEMS.forEach(it => { (groups[`${it.area}:${it.job}:${it.zone || ''}`] ||= []).push(it); });
    Object.entries(groups).forEach(([k, its]) => {
      if (its.length === 1) { const it = its[0]; it.items = its; UNITS.push(it); unitOf[it.id] = it; return; }
      const a = its[0];
      const u = {
        id: 'G:' + k, group: true, items: its, area: a.area, job: a.job, zone: a.zone, where: a.where,
        get owners() { return a.owners; },
        get title() { return a.area === 'in' ? jobById[a.job].title : its.map(i => i.title).join('、'); },
        get full() { return (a.area === 'out' ? '外掃 ' : '') + this.title; },
      };
      UNITS.push(u);
      itemById[u.id] = u;
      its.forEach(i => { unitOf[i.id] = u; });
    });
  })();
  D.seats = [];
  D.seatCols.forEach((c, ci) => {
    for (let r = 0; r < c.n; r++) D.seats.push({ id: `${ci + 1}-${r + 1}`, col: ci + 1, row: r + 1, x: c.x, y: D.seatRows[r], w: D.seatW, h: D.seatH });
  });

  const jobItems = id => D.items.filter(it => it.job === id);
  const inspectorName = slotId => roster?.inspectors?.[slotId] || '';
  const className = () => roster?.jobs?.CLASS?.[0] || '';
  const withClass = name => (name && className() ? `${className()} ${name}` : name);
  // 環保股長＋其他幹部，依 cadreOrder 排列（沒列到的放最後）
  const ALL_SLOTS = (() => {
    const all = [...D.inspectorSlots, ...(D.cadreSlots || [])];
    const rank = id => { const i = (D.cadreOrder || []).indexOf(id); return i < 0 ? 999 : i; };
    return all.sort((a, b) => rank(a.id) - rank(b.id));
  })();
  // 使用人：導師＋環保股長＋其他幹部（同一人兼好幾個職位只列一次）
  const userList = () => {
    const out = [{ value: D.teacherLabel, text: D.teacherLabel }];
    ALL_SLOTS.forEach(s => {
      const v = inspectorName(s.id);
      if (!v) return;
      const had = out.find(o => o.value === v);
      if (had) had.text += '、' + (s.short || s.label);
      else out.push({ value: v, text: `${s.short || s.label}：${v}` });
    });
    D.outdoor.inspectors.forEach(s => {
      const v = roster?.outdoor?.inspectors?.[s.id];
      if (!v) return;
      const had = out.find(o => o.value === v);
      if (had) had.text += '、' + s.label; else out.push({ value: v, text: `${s.label}：${v}` });
    });
    return out;
  };
  const jobOwners = id => jobById[id]?.fixed ? [...jobById[id].fixed] : (roster?.jobs?.[id] || []).filter(Boolean);
  // 誰可以檢查哪裡：導師＝全部；環保股長＝內掃；外掃檢查人員1／2＝外掃北區／南區
  const outZone = () => {
    if (isTeacher()) return '';
    const O = roster?.outdoor;
    const s = O && D.outdoor.inspectors.find(p => O.inspectors[p.id] && O.inspectors[p.id] === settings.me);
    return s ? s.zone : null;
  };
  const canCheckIn = () => isTeacher() || (isCadre() && D.inspectorSlots.some(s => inspectorName(s.id) === settings.me));
  const canCheckOut = () => !!roster?.outdoor && outZone() != null;
  const isChecker = () => canCheckIn() || canCheckOut();
  const canPoints = () => !isGuest() && (isTeacher() || canCheckOut() || Object.keys(roster?.cadres || {}).some(k=>leaveCode(k)===leaveCode(settings.me)) || ALL_SLOTS.some(s=>inspectorName(s.id) && leaveCode(inspectorName(s.id))===leaveCode(settings.me)) || Object.values(roster?.courseHelpers || {}).some(keys=>Array.isArray(keys)&&keys.some(k=>leaveCode(k)===leaveCode(settings.me))));
  const checkable = it => (it.area === 'in' ? canCheckIn() : canCheckOut() && (!outZone() || it.zone === outZone()));
  const scopeUnits = () => UNITS.filter(u => checkable(u.items[0]));
  // 某位同學的掃地工作與幹部職位
  function jobsOf(k) {
    const O = roster?.outdoor;
    return {
      jobs: [
        ...D.jobs.filter(j => !j.fixed && (roster?.jobs?.[j.id] || []).includes(k)).map(j => j.title),
        ...(O ? D.outdoor.jobs.filter(j => (O.jobs[j.id] || []).includes(k)).map(j => '外掃：' + outdoorTitle(j.id)) : []),
        ...(O ? D.outdoor.inspectors.filter(s => O.inspectors[s.id] === k).map(s => '外掃：' + s.label) : []),
      ],
      roles: roster?.cadres ? roster.cadres[k] || [] : ALL_SLOTS.filter(s => inspectorName(s.id) === k).map(s => s.short || s.label),
    };
  }
  // 外掃工作的名稱以外掃試算表裡的為準
  const outdoorTitle = id => D.outdoor.jobs.find(j => j.id === id)?.title || roster?.outdoor?.labels?.[id] || id;

  // 試算表「幹部名單」：同學 → 職位；依職位名稱排入幹部欄位（風紀、學藝各兩位；衛生＝環保股長）
  function slotsFromCadres(cadres) {
    const out = {}, used = {};
    ALL_SLOTS.forEach(s => {
      const label = s.short || s.label;
      const match = role => (label === '環保' ? /衛生|環保/.test(role) : role === label || role === label + '股長');
      const u = used[label] ||= new Set();
      const hit = Object.entries(cadres).find(([k, roles]) => !u.has(k) && roles.some(match));
      if (hit) { out[s.id] = hit[0]; u.add(hit[0]); }
    });
    return out;
  }
  const cadresFromSheet = () => !!roster?.cadres;
  function applyRoster(r) {
    // outdoor：外掃區的工作分配（沒連結時 null）
    const next = { jobs: r?.jobs || {}, inspectors: r?.inspectors || {}, labels: r?.labels || {}, outdoor: r && 'outdoor' in r ? r.outdoor : roster?.outdoor ?? null };
    next.workCaps = r?.workCaps || {};
    next.courseHelpers = r?.courseHelpers || {};
    if (r?.cadres) { next.cadres = r.cadres; next.inspectors = { ...next.inspectors, ...slotsFromCadres(r.cadres) }; }
    const changed = JSON.stringify(next) !== JSON.stringify(roster);
    roster = next;
    store.set(LS.roster, roster);
    // 工作內容以試算表「工作分配」裡寫的為準（沒寫就用內建的）
    D.jobs.forEach(j => { j.defTitle ??= j.title; j.title = roster.labels?.[j.id] || j.defTitle; if (!j.fixed && roster.workCaps['in:' + j.id] != null) j.slots = roster.workCaps['in:' + j.id]; });
    D.items.forEach(it => { it.owners = jobOwners(it.job); if (it.area === 'in') it.where = jobById[it.job]?.title || ''; });
    (D.outdoor?.jobs || []).forEach(j => { if (roster.workCaps['out:' + j.id] != null) j.slots = roster.workCaps['out:' + j.id]; });
    OUT_ITEMS.forEach(it => { it.owners = (roster.outdoor?.jobs?.[it.job] || []).filter(Boolean); });
    return changed;
  }

  function leavePeriodsOn(x, day) {
    if (day < x.from || day > x.to || !schoolDayForLeave(day)) return [];
    if (x.from===x.to && Array.isArray(x.periods)) return x.periods;
    const first=day===x.from?Number(x.fromP):0, last=day===x.to?Number(x.toP):7;
    return Array.from({length:Math.max(0,last-first+1)},(_,i)=>first+i);
  }
  function schoolDayForLeave(day) {
    const weekday=new Date(day.replace(/\//g,'-')+'T12:00').getDay();
    return weekday>0 && weekday<6;
  }
  function leavePeriodText(periods) {
    const groups=[];
    [...new Set(periods)].sort((a,b)=>a-b).forEach(p=>{
      const tail=groups[groups.length-1];
      if(tail && p===tail[1]+1)tail[1]=p; else groups.push([p,p]);
    });
    const name=p=>p===0?'早自習':`第${p}節`;
    return groups.map(([a,b])=>name(a)+(a===b?'':'～'+name(b))).join('、');
  }

  // ── 今天請假的同學：檢查視窗裡變灰色、不能登記 ──
  let leaveMap = {}, cleaningLeaveMap = {}, leaveDay = '', leaveAt = 0, leaveError = '', leaveLoading = null;
  let lunchDonations = [];
  // 座位表可能保留舊姓名或只存座號；以科別＋座號核對同一位同學。
  const leaveCode = k => {
    const m = String(k || '').normalize('NFKC').replace(/\s+/g, '').match(/^(\D+?)(\d+)/);
    return m ? m[1] + Number(m[2]) : '';
  };
  const lookupLeave = (o, map) => {
    if (leaveDay !== fmtDate(new Date())) return null;
    if (map[o]) return map[o];
    const code = leaveCode(o);
    const key = code && Object.keys(map).find(k => leaveCode(k) === code);
    return key ? map[key] : null;
  };
  const onLeave = o => lookupLeave(o, leaveMap);
  const onCleaningLeave = o => lookupLeave(o, cleaningLeaveMap);
  const leaveState = () => ({ date: leaveDay, leaves: leaveDay === fmtDate(new Date()) ? leaveMap : {}, donations: leaveDay === fmtDate(new Date()) ? lunchDonations : [], loading: !!leaveLoading, error: leaveError });
  async function loadLeaves(after, force = false) {
    if (!settings.gasUrl && !TEST) return;
    if (leaveLoading) return leaveLoading.then(() => after?.());
    const day = fmtDate(new Date());
    if (!force && leaveDay === day && Date.now() - leaveAt < 5 * 60e3) return;
    leaveError = '';
    leaveLoading = (async () => {
      try {
        const r = await api('cleanLeaves', { date: day });
        if (!r.leaves || typeof r.leaves !== 'object' || Array.isArray(r.leaves)) throw new Error('請假資料格式不正確，請確認後端部署已更新');
        lunchDonations = r.donations || []; leaveMap = r.leaves; cleaningLeaveMap = r.cleaningLeaves && typeof r.cleaningLeaves === 'object' && !Array.isArray(r.cleaningLeaves) ? r.cleaningLeaves : {}; leaveDay = day; leaveAt = Date.now();
      } catch (err) { leaveError = err.message || '無法讀取今日請假'; }
    })();
    App.emit('leaves');
    try { await leaveLoading; }
    finally { leaveLoading = null; after?.(); App.emit('leaves'); }
  }
  // 單位的狀態（整組一起）
  function unitSummary(u) {
    const r = state.records[u.id];
    if (!r) return { st: 'none', issue: false, photos: [] };
    const xs = u.owners.map(o => stOf(r, o)).filter(x => x.base || x.absent);
    let st = 'none';
    if (xs.length) {
      if (xs.some(x => x.base === '不好')) st = 'bad';
      else if (xs.some(x => x.base === '有瑕疵')) st = 'flaw';
      else if (xs.some(x => x.absent)) st = 'absent';
      else if (xs.length >= u.owners.filter(o => !onCleaningLeave(o)).length) st = 'good';
      else st = 'partial';
    }
    return { st, issue: false, note: (r.note || '').trim(), photos: r.photos || [] };
  }
  // 地圖上單一物件的狀態：清潔程度跟著整組；有狀況、照片看這個地方自己的
  function summary(item) {
    const u = unitOf[item.id] || item;
    const s = unitSummary(u);
    if (!u.group) return s;
    const r = state.records[u.id];
    return { st: s.st, issue: false, note: s.note, photos: s.photos.filter(p => p.part === item.id) };
  }
  const issueParts = u => (u.group ? u.items.filter(i => state.records[u.id]?.parts?.[i.id]) : []);

  // ── 地圖繪製 ──
  // 老師視角＝整張圖轉 180 度：位置對調，但文字保持正向
  const flipOn = () => ui.view === 'teacher';
  const indoorFlipOn = () => ui.indoorReversed ?? flipOn();

  // ── 緊縮排列：物件寬度不變，只把物件之間橫向的空隙縮到 GAP，讓整間教室塞進手機寬度 ──
  // 座位、玻璃、花圃等「實體」物件會擋住壓縮；地板、走廊、黑板（stretch）跟著縮窄；
  // float 物件（講桌、下方垃圾桶…）寬度不變、依中心點移動，彼此不重疊。
  const GAP = 12;
  const ORIGINAL = { deco: D.deco, items: D.items, seats: D.seats, cols: D.seatCols, box: D.box, seatBox: D.seatBox };
  let compactCache = null;
  function compactLayout() {
    if (compactCache) return compactCache;
    const elastic = s => s.floor || s.stretch || (s.cls && !s.id && s.cls !== 'winbg'); // 裝飾（除了窗戶底色）也跟著縮
    const solid = s => !elastic(s) && !s.float;
    // 實體物件佔用的橫向區間，合併重疊的
    const spans = [...D.deco, ...D.items, ...D.seats].filter(solid).map(s => [s.x, s.x + s.w]).sort((a, b) => a[0] - b[0]);
    const merged = [];
    spans.forEach(([a, b]) => {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b); else merged.push([a, b]);
    });
    // 每個區間的新起點：和前一個區間只留 GAP（原本比 GAP 小就不動）
    const x0 = D.box.x0;
    let pos = x0;
    const map = merged.map(([a, b], i) => {
      const prevEnd = i ? merged[i - 1][1] : x0;
      const na = pos + Math.min(a - prevEnd, GAP);
      pos = na + (b - a);
      return { a, b, na };
    });
    const lastEnd = merged[merged.length - 1][1];
    const nx1 = pos + Math.min(D.box.x1 - lastEnd, GAP);
    // 原座標 → 新座標（區間內平移，空隙內線性壓縮）
    const X = x => {
      let prevA = x0, prevNA = x0;
      for (const m of map) {
        if (x < m.a) return prevNA + (x - prevA) * ((m.na - prevNA) / Math.max(1e-6, m.a - prevA));
        if (x <= m.b) return m.na + (x - m.a);
        prevA = m.b; prevNA = m.na + (m.b - m.a);
      }
      return prevNA + (x - prevA) * ((nx1 - prevNA) / Math.max(1e-6, D.box.x1 - prevA));
    };
    const shiftPts = (pts, dx) => pts && pts.map(([px, py]) => [px + dx, py]);
    const move = s => {
      if (elastic(s)) {
        const nx = X(s.x);
        return { ...s, x: nx, w: X(s.x + s.w) - nx, poly: s.poly && s.poly.map(([px, py]) => [X(px), py]), labelAt: s.labelAt && [X(s.labelAt[0]), s.labelAt[1]] };
      }
      const nx = s.float ? X(s.x + s.w / 2) - s.w / 2 : X(s.x);
      return { ...s, x: nx, poly: shiftPts(s.poly, nx - s.x), labelAt: s.labelAt && [s.labelAt[0] + nx - s.x, s.labelAt[1]] };
    };
    const items = D.items.map(move);
    // float 物件如果和同一高度的其他 float 重疊，就往右推開
    // float 物件：同一高度的排成一列，彼此不重疊、不超過右邊的障礙物（黑板、牆）
    const sameRow = (p, s) => p.y < s.y + s.h && s.y < p.y + p.h;
    const wallR = X(1430);
    const floats = items.filter(s => s.float).sort((a, b) => a.x - b.x);
    const rows = [];
    floats.forEach(s => { const r = rows.find(g => g.some(p => sameRow(p, s))); if (r) r.push(s); else rows.push([s]); });
    rows.forEach(g => {
      g.sort((a, b) => a.x - b.x);
      const L = g[0].x;
      const R = items.filter(o => !o.float && !o.floor && g.some(s => sameRow(o, s)) && o.x > L).reduce((m, o) => Math.min(m, o.x - 6), wallR);
      const sum = g.reduce((t, s) => t + s.w, 0), need = sum + 6 * (g.length - 1);
      if (need > R - L) {
        // 真的放不下才等比例縮小（垃圾桶維持圓形）
        const f = Math.max(0.5, (R - L - 6 * (g.length - 1)) / sum);
        let x = L;
        g.forEach(s => { s.y += (s.h - s.h * f) / 2; s.w *= f; s.h *= f; s.x = x; x += s.w + 6; });
        return;
      }
      g.forEach((s, i) => { if (i && s.x < g[i - 1].x + g[i - 1].w + 6) s.x = g[i - 1].x + g[i - 1].w + 6; });
      // 超出右邊界就整排往左收
      let right = R;
      [...g].reverse().forEach(s => { if (s.x + s.w > right) s.x = right - s.w; right = s.x - 6; });
    });
    // 座位放大、間距收窄：左右空隙 GAP→4、前後空隙 24→8（只有緊縮排列時）
    const seats = D.seats.map(move).map(s => ({ ...s, x: s.x - (GAP - 4) / 2, w: s.w + GAP - 4, y: s.y - 8, h: s.h + 16 }));
    compactCache = {
      deco: D.deco.map(move), items, seats, colLabelY: D.colLabelY - 10,
      cols: D.seatCols.map(c => ({ ...c, x: X(c.x) })),
      box: { ...D.box, x1: nx1 }, seatBox: { ...D.seatBox, x0: X(D.seatBox.x0), x1: Math.min(nx1, X(D.seatBox.x1)) },
    };
    return compactCache;
  }
  // 座位圖一律緊縮排列（沒有開關）；其他地圖依「緊縮」按鈕
  const isCompact = mode => mode === 'seats' || !!ui.compact;
  const layout = mode => (isCompact(mode) ? compactLayout() : ORIGINAL);
  const boxOf = mode => (mode === 'seats' ? layout(mode).seatBox : layout(mode).box);
  const pc = f => (f * 100).toFixed(3) + '%';
  function rectStyle(s, box, flipped) {
    const W = box.x1 - box.x0, H = box.y1 - box.y0;
    let x = s.x, y = s.y;
    if (flipped) { x = box.x0 + box.x1 - s.x - s.w; y = box.y0 + box.y1 - s.y - s.h; }
    return `left:${pc((x - box.x0) / W)};top:${pc((y - box.y0) / H)};width:${pc(s.w / W)};height:${pc(s.h / H)};`;
  }
  function relPt(s, [px, py], flipped) {
    let fx = (px - s.x) / s.w, fy = (py - s.y) / s.h;
    if (flipped) { fx = 1 - fx; fy = 1 - fy; }
    return [fx, fy];
  }
  const clipStyle = (s, flipped) => (s.poly ? `clip-path:polygon(${s.poly.map(p => relPt(s, p, flipped).map(pc).join(' ')).join(',')});` : '');
  const inBox = (s, b) => s.x < b.x1 && s.x + s.w > b.x0 && s.y < b.y1 && s.y + s.h > b.y0;
  const vert = s => s.h > s.w * 1.3;
  const atStyle = (s, p, flipped) => { const [fx, fy] = relPt(s, p, flipped); return `left:${pc(fx)};top:${pc(fy)}`; };

  function mapHtml(mode, opts = {}) {
    const box = boxOf(mode);
    const L = layout(mode);
    const live = mode !== 'seats';
    const flipped = mode === 'clean' ? indoorFlipOn() : flipOn();
    let h = '';
    // 座位圖只畫教室牆壁和黑板溝，不畫掃地用的東西
    L.deco.forEach(s => {
      if (!inBox(s, box) || (!live && !['room', 'ledge'].includes(s.cls))) return;
      const r = !live && s.cls === 'room' ? { ...s, h: box.y1 - s.y - 2 } : s; // 座位圖：後牆畫在範圍底部
      h += `<div class="d d--${s.cls}" style="${rectStyle(r, box, flipped)}"></div>`;
    });
    L.items.forEach(it => {
      if (!inBox(it, box)) return;
      if (!live && !it.seatShow) return; // 座位圖：只留黑板、講桌、前後門
      const cls = `it it--${it.cls}${it.floor ? ' floor' : ''}${it.bin ? (it.square ? ' bin sq' : ' bin') : ''}${!live ? ' clear' : ''}`;
      const label = (!live && it.seatLabel) || it.short || (it.no && !it.bin ? it.name + it.no : it.name);
      let inner;
      if (it.floor) {
        inner = `<span class="floor-chip" style="${atStyle(it, it.labelAt, flipped)}">${live ? '🧹 ' : ''}${esc(label)}${live ? '<span class="badge"></span>' : ''}</span>`;
      } else if (it.bin) {
        inner = '';
      } else if (it.labelAt) {
        inner = `<span class="lbl at${vert(it) ? ' v' : ''}" style="${atStyle(it, it.labelAt, flipped)}">${esc(label)}</span>`;
      } else {
        inner = `<span class="lbl${vert(it) ? ' v' : ''}">${esc(label)}</span>`;
      }
      const style = rectStyle(it, box, flipped) + clipStyle(it, flipped);
      if (live) {
        h += `<button type="button" class="${cls}" data-id="${it.id}" aria-label="${esc(it.full)}" style="${style}">${inner}${it.floor ? '' : '<span class="badge"></span>'}<span class="mk"></span></button>`;
      } else {
        h += `<div class="${cls} deco${it.id === 'desk' ? ' desk' : ''}"${['desk', 'board'].includes(it.id) ? ' data-tch="1"' : ''} style="${style}">${inner}</div>`;
      }
      if (it.bin && live) {
        h += `<div class="binlbl" style="${rectStyle({ x: it.x - 8, y: it.y + it.h + 10, w: it.w + 16, h: 118 }, box, flipped)}"><span>${esc(it.name)}</span></div>`;
      }
    });
    L.cols.forEach((c, i) => {
      h += `<div class="collbl" style="${rectStyle({ x: c.x - 10, y: L.colLabelY ?? D.colLabelY, w: D.seatW + 20, h: 28 }, box, flipped)}">第${i + 1}排</div>`;
    });
    L.seats.forEach(s => {
      if (mode === 'seats') {
        h += `<button type="button" class="seat ${opts.seatClass ? opts.seatClass(s) : ''}" data-seat="${s.id}" aria-label="第${s.col}排第${s.row}個" style="${rectStyle(s, box, flipped)}">${opts.seatHtml ? opts.seatHtml(s) : ''}</button>`;
      } else {
        h += `<div class="seat ghost" style="${rectStyle(s, box, flipped)}"><span>第${s.row}個</span></div>`;
      }
    });
    return h;
  }

  // 每個地圖：縮放（--u＝每單位幾 px）與重畫
  const maps = {};
  const MIN_U = { clean: 0.46, jobs: 0.46, seats: 0.78 };
  function mountMap(name, mode, opts = {}) {
    const wrap = $(`[data-map="${name}"]`);
    maps[name] = { name, mode, opts, wrap, el: wrap.querySelector('.map') };
    wrap.parentElement.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => zoomMap(name, +b.dataset.zoom)));
    return maps[name];
  }
  function renderMap(name) {
    const m = maps[name];
    if (!m) return;
    m.el.innerHTML = mapHtml(m.mode, m.opts);
    m.el.classList.toggle('compact', isCompact(m.mode));
    sizeMap(name);
    if (name === 'clean') { if (ui.area === 'out') renderOutClean(); refresh(); }
    m.opts.after?.();
  }
  function levels(m) {
    const box = boxOf(m.mode), W = box.x1 - box.x0;
    const fit = m.wrap.clientWidth / W;
    return { fit, list: [...new Set([fit, 0.46, 0.62, 0.78, 1, 1.25].filter(v => v >= fit - 1e-6))].sort((a, b) => a - b) };
  }
  function sizeMap(name) {
    const m = maps[name];
    if (!m || !m.wrap.clientWidth) return;
    const box = boxOf(m.mode), W = box.x1 - box.x0, H = box.y1 - box.y0;
    const { fit } = levels(m);
    // 緊縮排列時預設「剛好塞進畫面寬度」
    // 座位圖：永遠剛好塞進畫面，放大縮小只改大頭照（座位排列不變）
    const want = m.mode === 'seats' ? fit : ui.zoom[name] ?? (isCompact(m.mode) ? fit : Math.max(fit, MIN_U[name] || fit));
    const u = m.mode === 'seats' && ui.whiteboard ? Math.min(fit, Math.max(.05, (m.wrap.clientHeight - 60) / H)) : Math.max(fit, want);
    m.u = u;
    m.el.style.width = Math.floor(W * u) + 'px';
    m.el.style.height = Math.floor(H * u) + 'px';
    m.el.style.setProperty('--u', u.toFixed(4));
    const zo = m.wrap.parentElement.querySelector('.zoom-val');
    if (m.mode === 'seats') { const f = ui.faceZoom || 1; m.el.style.setProperty('--fz', f); if (zo) zo.textContent = Math.round(f * 100) + '%'; return; }
    if (zo) zo.textContent = Math.round(u / fit * 100) + '%';
  }
  const FACE_ZOOM = [0.7, 0.85, 1, 1.2, 1.4, 1.7, 2];
  function zoomMap(name, dir) {
    const m = maps[name];
    if (m.mode === 'seats') { // 大頭照放大縮小
      const i = FACE_ZOOM.findIndex(v => v >= (ui.faceZoom || 1) - 1e-6);
      ui.faceZoom = FACE_ZOOM[Math.max(0, Math.min(FACE_ZOOM.length - 1, i + dir))]; saveUi();
      sizeMap(name);
      return;
    }
    const { list } = levels(m);
    let i = list.findIndex(v => v >= m.u - 1e-6);
    if (i < 0) i = list.length - 1;
    const next = list[Math.max(0, Math.min(list.length - 1, i + dir))];
    const cx = (m.wrap.scrollLeft + m.wrap.clientWidth / 2) / m.el.offsetWidth;
    ui.zoom[name] = next; saveUi();
    sizeMap(name);
    m.wrap.scrollLeft = cx * m.el.offsetWidth - m.wrap.clientWidth / 2;
  }
  window.addEventListener('resize', () => Object.keys(maps).forEach(sizeMap));

  // ── 學生視角／老師視角 ──
  function paintView() {
    const t = flipOn();
    $('#viewBtn').setAttribute('aria-pressed', t);
    $('#viewBtn').setAttribute('aria-label', t ? '目前是老師視角，按一下切換為學生視角' : '目前是學生視角，按一下切換為老師視角');
    document.querySelectorAll('.orient').forEach(el => { el.textContent = t ? '⬇ 黑板在下' : '⬆ 黑板在上'; el.title = t ? '老師視角：從講台往學生看' : '學生視角：學生面向黑板'; });
  }
  // ── 班級名稱「商?甲」的年級：導師點標題可以改成 1、2、3（存在雲端，大家都一樣）──
  const GRADE_KEY = 'indoor.grade.v1' + SFX;
  function paintTitle(g) {
    const t = '商' + (g || '?') + '甲';
    $('#appTitle').textContent = t;
    document.title = t;
    $('#appTitle').classList.toggle('can-edit', isTeacher());
    $('#appTitle').title = isTeacher() ? '點一下可以改年級' : '';
  }
  paintTitle(store.get(GRADE_KEY, ''));
  $('#appTitle').addEventListener('click', () => {
    if (!isTeacher()) return;
    const cur = store.get(GRADE_KEY, '');
    let h = sheetHead('改年級', '「商?甲」中間的字；大家的 App 都會一起改');
    h += `<div class="grade-pick">${['1', '2', '3', ''].map(g => `<button type="button" class="btn${g === cur ? ' btn--primary' : ''}" data-act="grade" data-g="${g}">商${g || '?'}甲</button>`).join('')}</div>`;
    // sheetHandlers 在後面才宣告，所以第一次點的時候才登記
    sheetHandlers.grade ||= async (act, b) => {
      if (act !== 'grade') return;
      b.disabled = true;
      try {
        const r = await api('setGrade', { grade: b.dataset.g });
        store.set(GRADE_KEY, r.grade || ''); paintTitle(r.grade || '');
        closeSheet(); toast(`✓ 已改成「商${r.grade || '?'}甲」`);
      } catch (err) { toast(err.message); b.disabled = false; }
    };
    openSheet({ kind: 'grade' }, h);
  });
  $('#viewBtn').addEventListener('click', () => {
    ui.view = flipOn() ? 'student' : 'teacher';
    saveUi();
    paintView();
    Object.values(maps).forEach(m => {
      const w = m.wrap, maxX = w.scrollWidth - w.clientWidth, sx = w.scrollLeft;
      renderMap(m.name);
      w.scrollLeft = maxX - sx; // 轉 180 度後，原本看的位置在另一邊
    });
    toast(flipOn() ? '老師視角：黑板在下方' : '學生視角：黑板在上方', { top: true });
  });

  // ── 除霧模式（導師、任課老師）：暫時隱藏大家大頭照上的配件，只影響這台裝置，不影響同學看到的樣子 ──
  // 任課老師預設就是除霧（看不到配件），按 🌫️ 才會顯示
  const defogOn = () => (isTeacher() ? !!ui.defog : isGuest() ? ui.defogGuest !== false : false);
  function paintDefog() {
    const on = defogOn();
    $('#defogBtn').hidden = !isTeacher() && !isGuest();
    $('#defogBtn').setAttribute('aria-pressed', on);
    document.body.classList.toggle('defog', on);
  }
  $('#defogBtn').addEventListener('click', () => {
    if (isGuest()) ui.defogGuest = !defogOn(); else ui.defog = !ui.defog;
    saveUi(); paintDefog();
    toast(defogOn() ? '🌫️ 除霧模式：已暫時拿掉大家的配件（只有你看得到）' : '已顯示同學大頭照上的配件');
  });

  // ── 夜間模式：按月亮／太陽切換，記在這台裝置；沒選過就跟著手機設定 ──
  const darkNow = () => document.documentElement.dataset.theme === 'dark';
  function paintTheme() {
    $('#themeBtn').textContent = darkNow() ? '☀️' : '🌙';
    $('#themeBtn').setAttribute('aria-label', darkNow() ? '切換成白天模式' : '切換成夜間模式');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkNow() ? '#1f2127' : '#ffffff');
  }
  $('#themeBtn').addEventListener('click', () => {
    ui.theme = darkNow() ? 'light' : 'dark';
    document.documentElement.dataset.theme = ui.theme;
    saveUi();
    paintTheme();
    toast(darkNow() ? '🌙 夜間模式' : '☀️ 白天模式');
  });
  paintTheme();

  // ── 緊縮排列開關（手機第一次打開時預設開啟）──
  if (ui.compact == null) ui.compact = window.innerWidth < 600;
  function paintCompact() {
    document.querySelectorAll('[data-compact]').forEach(b => {
      b.setAttribute('aria-pressed', !!ui.compact);
      b.textContent = ui.compact ? '↔ 緊縮：開' : '↔ 緊縮';
    });
  }
  document.querySelectorAll('[data-compact]').forEach(b => b.addEventListener('click', () => {
    ui.compact = !ui.compact;
    ui.zoom = {}; // 換成新的寬度，縮放重新以「塞進畫面」為準
    saveUi();
    paintCompact();
    Object.values(maps).forEach(m => { renderMap(m.name); m.wrap.scrollLeft = 0; });
    toast(ui.compact ? '緊縮排列：已去掉多餘的空隙' : '已恢復原本的比例');
  }));
  paintCompact();

  // ── 分頁 ──
  const TABS = ['points', 'clean', 'seats', 'lunch', 'leave', 'tt', 'hw', 'shop', 'fund', 'invest', 'arena', 'draw', 'line', 'jobs', 'pboard', 'pet', 'duty'];
  const tabHooks = {};
  const allowedTabs = () => (isGuest() ? ['draw', 'seats', 'tt'] : isStudent() ? [...(canPoints() ? ['points'] : []), 'seats', 'clean', 'draw', 'shop', 'invest', 'arena', 'line', 'jobs', 'lunch', 'leave', 'tt', 'hw', 'fund', 'pboard', 'pet', 'duty']
    : TABS.filter(t => (t === 'points' ? canPoints() : true)));
  const isViewer = () => !isChecker(); // 不能檢查的人（學生、一般幹部）：掃地地圖只能看
  function showTab(name) {
    if (!allowedTabs().includes(name)) name = allowedTabs()[0];
    if (name !== 'seats') { ui.whiteboard = false; document.body.classList.remove('whiteboard-mode'); }
    if(name!=='jobs')App.endWorkWhiteboard?.();
    ui.tab = name; saveUi();
    TABS.forEach(t => {
      $(`#tab-${t}`).hidden = t !== name;
      const b = $(`.tabs [data-tab="${t}"]`);
      b.hidden = !allowedTabs().includes(t);
      b.setAttribute('aria-selected', t === name);
    });
    document.body.dataset.tab = name;
    Object.values(maps).forEach(m => sizeMap(m.name));
    tabHooks[name]?.();
  }
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ── 掃地檢查地圖 ──
  function refresh() {
    const root = $('#tab-clean');
    if (!maps.clean?.el) return;
    // 進度以「檢查單位」計算（花圃 1～5 算一項）；有狀況以地方計算
    const mine = scopeUnits().filter(u => u.area === ui.area);
    const checked = mine.filter(u => ['good', 'flaw', 'bad', 'absent'].includes(unitSummary(u).st)).length;
    const bads = mine.filter(u => unitSummary(u).st === 'bad').length;
    ALL_ITEMS.forEach(it => {
      const s = summary(it);
      const el = root.querySelector(`[data-id="${it.id}"]`);
      if (!el) return;
      el.classList.toggle('out-scope', !isViewer() && !checkable(it));
      el.classList.remove('st-good', 'st-flaw', 'st-bad', 'st-absent', 'st-partial', 'is-issue');
      if (s.st !== 'none') el.classList.add('st-' + s.st);
      // 地圖資訊開關：「不好」的地方顯示負責人和詳細說明
      const u0 = unitOf[it.id] || it;
      const away = u0.owners.filter(onCleaningLeave);
      let cross = el.querySelector(':scope > .leave-pause');
      if (away.length) {
        if (!cross) { cross = document.createElement('span'); cross.className = 'leave-pause'; el.appendChild(cross); }
        cross.textContent = '⏸︎'; cross.title = away.map(o => o + '：' + onCleaningLeave(o).join('、')).join('；');
        cross.setAttribute('aria-label', '14:00～15:00 請假，暫停掃地工作：' + cross.title);
      } else cross?.remove();
      let mi = el.querySelector(':scope > .minfo');
      const showInfo = ui.mapInfo && s.st === 'bad' && (!u0.group || u0.items[0].id === it.id);
      if (showInfo) {
        if (!mi) { mi = document.createElement('span'); mi.className = 'minfo'; el.appendChild(mi); }
        const rr0 = state.records[u0.id], cut = t => (t.length > 40 ? t.slice(0, 40) + '…' : t);
        mi.innerHTML = u0.owners.filter(o => stOf(rr0, o).base === '不好')
          .map(o => `<b>${esc(nm2(o))}</b>${noteOf(rr0, o) ? `<span>${esc(cut(noteOf(rr0, o)))}</span>` : ''}`).join('');
      } else mi?.remove();
      el.classList.toggle('has-info', !!showInfo);
      const lr = state.records[(unitOf[it.id] || it).id];
      if (el.tagName === 'BUTTON') el.title = lr?.by && lr.updatedAt ? `${lr.by} 已檢查 ${fmtTime(new Date(lr.updatedAt))}` : '';
      const b = el.querySelector('.badge');
      if (b) b.textContent = BADGE[s.st] || '';
      const mk = el.querySelector('.mk');
      if (mk) {
        mk.innerHTML = waveHtml(it) + (s.st === 'bad' && (!u0.group || u0.items[0].id === it.id) ? '<span class="flag">!</span>' : '')
          + (s.photos.length ? `<span class="phc" data-lb="${(unitOf[it.id] || it).id}" data-i="${(state.records[(unitOf[it.id] || it).id]?.photos || []).indexOf(s.photos[0])}" role="button" aria-label="查看照片">📷${s.photos.length > 1 ? s.photos.length : ''}</span>` : '');
      }
    });
    paintMine();
    const zoneName = ui.area === 'out' && outZone() ? D.outdoor.zones[outZone()] : '';
    $('#progress').textContent = `${ui.area === 'out' ? '外掃' + zoneName : '內掃'} 已檢查 ${checked} / ${mine.length}`;
    const chip = $('#issueChip');
    chip.hidden = !bads;
    chip.textContent = `✕ ${bads} 處不好`;
    const ic = $('#infoChip');
    if (ic) { ic.setAttribute('aria-pressed', !!ui.mapInfo); ic.hidden = !bads && !ui.mapInfo; }
    paintCurrentDate();
    updateResetInfo();
  }

  function paintCurrentDate() {
    const d = new Date();
    $('#dateLabel').textContent = `${d.getMonth() + 1}/${d.getDate()}(${WEEK[d.getDay()]})`;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paintCurrentDate(); });
  window.addEventListener('pageshow', paintCurrentDate);
  setInterval(() => { if (!document.hidden) paintCurrentDate(); }, 30000);

  function updateResetInfo() {
    const el = $('#resetInfo');
    if (!state.startedAt) { el.textContent = '尚未開始'; return; }
    const end = new Date(state.startedAt + RESET_MS);
    el.textContent = `${end.getMonth() + 1}/${end.getDate()} ${fmtTime(end)} 自動清空`;
  }

  function onCleanClick(e) {
    const w = e.target.closest('[data-wave]');
    if (w) { e.stopPropagation(); return openWave(w.dataset.wave); }
    const tk = e.target.closest('[data-talk]');
    if (tk) { e.stopPropagation(); return openTalk(tk.dataset.talk); }
    const t = e.target.closest('[data-lb]');
    if (t) { e.stopPropagation(); openLightbox(t.dataset.lb, Math.max(0, +t.dataset.i || 0)); return; }
    const o = e.target.closest('[data-id]');
    if (!o) return;
    const it = itemById[o.dataset.id];
    if (isViewer()) return showDuty(it);
    if (!checkable(it)) return toast(it.area === 'out' && outZone() ? `這裡不在你的檢查範圍（你負責外掃${D.outdoor.zones[outZone()]}）` : '這裡不在你的檢查範圍');
    openItem(it.id);
  }
  // 只能看的人點地圖：顯示這裡是誰負責
  function showDuty(it) {
    const out = it.area === 'out';
    const owners = out ? (roster?.outdoor?.jobs?.[it.job] || []).filter(Boolean) : jobOwners(it.job);
    const title = out ? outdoorTitle(it.job) : jobById[it.job]?.title || it.full;
    const mine = owners.includes(settings.me);
    let h = sheetHead(esc(it.full), out ? '外掃區' : '內掃區');
    h += `<div class="job-card big${mine ? ' mine' : ''}"><div class="jt">${esc(title)}</div><div class="jn">${nameChips(owners, !out && jobById[it.job]?.fixed)}</div></div>`;
    if (mine) {
      h += `<p class="center"><b>⭐ 這是你負責的打掃區域</b></p>`;
      const u = unitOf[it.id] || it, done = checkins.find(c => c.unit === u.id && c.key === settings.me);
      h += `<div class="ci-box">${done
        ? `<p class="ci-done">👋 你今天 ${esc(done.time)} 已經簽到了（掃區乾淨）</p>`
        : `<label class="ci-clean"><input type="checkbox" id="ciClean"> 我已經掃好了，<b>掃區乾淨</b></label>
           <button type="button" class="btn btn--primary wide" data-act="ciSend" data-unit="${esc(u.id)}" data-place="${esc(u.full || u.title || it.full)}" disabled>👋 簽到送出</button>`}
        <p class="muted small">簽到會在地圖上顯示 👋，讓大家知道你來過、掃好了；僅供參考，最後還是以檢查的同學檢查的結果為準。</p></div>`;
    }
    const uu = unitOf[it.id] || it, rr = state.records[uu.id];
    if (rr && (mine || isChecker())) {
      const res = uu.owners.map(o => ({ o, x: stOf(rr, o) })).filter(y => y.x.base || y.x.absent);
      if (res.length) {
        h += `<div class="ap-res"><b>🧹 今天的檢查結果</b>${rr.by ? `<span class="muted small">（${esc(rr.by)} ${rr.updatedAt ? fmtTime(new Date(rr.updatedAt)) : ''}）</span>` : ''}
          ${res.map(y => `<div class="ap-line"><span>${esc(y.o)}</span><span class="tag ${y.x.base === '不好' ? 'bad' : y.x.base === '有瑕疵' ? 'flaw' : y.x.absent ? 'absent' : 'good'}">${esc(stText(y.x))}</span></div>${noteOf(rr, y.o) ? `<div class="small ap-note">📝 ${esc(noteOf(rr, y.o))}</div>` : ''}`).join('')}</div>`;
      }
    }
    if (canTalk(uu)) {
      const n = appeals.filter(a => a.unit === uu.id).length;
      h += `<div class="actions"><button type="button" class="btn${n ? '' : ' btn--primary'} wide" data-act="talk" data-unit="${esc(uu.id)}">💬 ${n ? `看意見對話（${n}）` : '對檢查結果有意見'}</button></div>`;
    }
    const others = checkins.filter(c => c.unit === (unitOf[it.id] || it).id && c.key !== settings.me);
    if (others.length) h += `<p class="muted small">👋 ${others.map(c => `${esc(seatCode(c.key))} ${esc(c.time)}`).join('、')} 簽到了</p>`;
    openSheet({ kind: 'jobinfo' }, h);
  }
  // ── 👋 掃區打卡 ──
  let checkins = [], appeals = [], ciAt = 0;
  async function loadCheckins(quiet = true) {
    if (isGuest() || (!settings.gasUrl && !TEST)) return;
    try { const r = await api('getCheckins', { date: fmtDate(new Date()) }); checkins = r.rows || []; appeals = r.appeals || []; ciAt = Date.now(); refresh(); } catch (e) { if (!quiet) toast('打卡資料讀取失敗：' + e.message); }
  }
  // 整組的單位只在第一個地方顯示一次
  function waveHtml(it) {
    const u = unitOf[it.id] || it;
    if (u.group && u.items[0].id !== it.id) return '';
    const n = checkins.filter(c => c.unit === u.id).length, m = canTalk(u) ? appeals.filter(a => a.unit === u.id).length : 0;
    return (n ? `<span class="wave" data-wave="${esc(u.id)}" role="button" aria-label="${n} 人簽到">👋${n > 1 ? n : ''}</span>` : '')
      + (m ? `<span class="talk" data-talk="${esc(u.id)}" role="button" aria-label="${m} 則意見">💬${m}</span>` : '');
  }
  // ── 💬 掃區意見對話：負責的同學留言，檢查的人（導師）回覆 ──
  const canTalk = u => !isGuest() && (isChecker() || (!!settings.me && (u?.owners || []).includes(settings.me)));
  let talkUnit = null;
  function talkHtml(unitId) {
    const u = itemById[unitId], list = appeals.filter(a => a.unit === unitId), meKey = isTeacher() ? (D.teacherLabel || '導師') : settings.me;
    let h = sheetHead(`💬 ${esc(u?.full || u?.title || '')}`, '對檢查結果的意見');
    h += `<div class="talk-box">${list.length ? list.map(a => `<div class="bubble ${a.key === meKey ? 'me' : a.role === '負責' ? 'owner' : 'checker'}"><div class="b-who">${esc(a.role === '導師' ? '導師' : nm2(a.key))}<span>${a.role === '負責' ? '負責同學' : a.role === '導師' ? '' : '檢查'}・${esc(a.time)}</span></div><div class="b-text">${esc(a.text)}</div></div>`).join('')
      : '<p class="muted small center">還沒有人留言。對檢查的結果有意見，可以在下面寫下來。</p>'}</div>`;
    if (canTalk(u)) h += `<textarea id="talkText" maxlength="300" placeholder="${isChecker() ? '回覆負責的同學…' : '例如：我有來掃，只是先去倒垃圾了…'}"></textarea>
      <div class="actions"><button type="button" class="btn btn--primary wide" data-act="talkSend" data-unit="${esc(unitId)}">送出</button></div>
      <p class="muted small">${isChecker() ? '回覆後，留言的同學會收到飛鴿傳書。' : '送出後，檢查的人會收到飛鴿傳書；最後的加扣分還是由檢查的人決定。'}</p>`;
    return h;
  }
  function openTalk(unitId) { talkUnit = unitId; openSheet({ kind: 'talk' }, talkHtml(unitId)); const tb = sheetBody.querySelector('.talk-box'); if (tb) tb.scrollTop = tb.scrollHeight; }
  // 通知誰：同學留言 → 檢查的人（找不到就通知導師）；檢查的人回覆 → 留過言的同學（沒有就通知負責的同學）
  function talkTargets(u) {
    const r = state.records[u.id], T = D.teacherLabel || '導師';
    if (!isChecker()) return [r?.by && r.by !== T ? r.by : T];   // 座號（例如「料26」），伺服器會找到是誰
    const posted = appeals.filter(a => a.unit === u.id && a.role === '負責').map(a => a.key);
    return posted.length ? posted : u.owners;
  }
  const talkSend = async (act, b) => {
    if (act !== 'talkSend') return;
    const text = $('#talkText').value.trim();
    if (!text) return toast('請先寫下內容');
    const u = itemById[b.dataset.unit];
    b.disabled = true; b.textContent = '送出中…';
    try {
      const r = await api('postAppeal', { unit: u.id, place: u.full || u.title, text, to: talkTargets(u) });
      checkins = r.rows || checkins; appeals = r.appeals || appeals;
      refresh(); openTalk(u.id); toast('💬 已送出，對方會收到飛鴿傳書');
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = '送出'; }
  };
  function openWave(unitId) {
    const u = itemById[unitId], list = checkins.filter(c => c.unit === unitId);
    let h = sheetHead(`👋 ${esc(u?.full || u?.title || '')}`, '今天的簽到');
    h += `<ul class="ci-list">${list.map(c => `<li><b>${esc(nm2(c.key))}</b><span>${esc(c.time)} 簽到${c.clean ? '・掃區乾淨' : ''}</span></li>`).join('')}</ul>
      <p class="muted small">這是同學自己簽到的，僅供參考；最後以檢查的同學檢查的結果為準。</p>`;
    openSheet({ kind: 'wave' }, h);
  }
  const nm2 = k => { const m = String(k).match(/^(\D*?)(\d+)(.*)$/); return m ? `${m[1]}${m[2]} ${m[3]}` : k; };
  setInterval(() => { if (ui.tab === 'clean' && !document.hidden && !sheetMode && started) loadCheckins(); }, 30e3);
  // 自己負責的地方：地圖上標黃色；上方提示「你的打掃工作」
  function paintMine() {
    const me = settings.me, root = $('#tab-clean');
    ALL_ITEMS.forEach(it => root.querySelector(`[data-id="${it.id}"]`)?.classList.toggle('mine', !!me && (it.owners || []).includes(me)));
    const hint = $('#mineHint');
    if (!hint) return;
    const jobs = me ? jobsOf(me).jobs : [];
    hint.hidden = !isViewer() || !me;
    hint.innerHTML = jobs.length ? `⭐ 你的打掃工作：<b>${jobs.map(esc).join('、')}</b>（地圖上黃色的地方）` : '你目前沒有被分配打掃工作。';
  }

  // ── 內掃區／外掃區切換 ──
  function renderInspectorRoster() {
    const box=$('#cleanInspectors');if(!box)return;
    const group=ui.area==='out'
      ? {title:'外掃區檢查人員',rows:[['北區負責人',roster?.outdoor?.inspectors?.I1],['南區負責人',roster?.outdoor?.inspectors?.I2]]}
      : {title:'內掃區檢查人員',rows:[['環保股長',inspectorName('I1')]]};
    box.innerHTML=`<h3>${group.title}</h3><div class="checker-list">${group.rows.map(([role,key])=>`<div class="checker-person"><span class="checker-role">${esc(role)}</span><b class="checker-name">${esc(key||'尚未設定')}</b><span class="checker-action">${key&&isTeacher()?`<button class="btn" data-score-checker="${esc(key)}">⚖️ 加扣分</button>`:''}</span></div>`).join('')}</div>`;
  }
  $('#cleanInspectors')?.addEventListener('click',e=>{const b=e.target.closest('[data-score-checker]');if(b&&isTeacher())App.openPoints?.([b.dataset.scoreChecker]);});
  function renderArea() {
    const both = (canCheckIn() && canCheckOut()) || isViewer();
    if (!isViewer()) {
      if (!canCheckIn() && canCheckOut()) ui.area = 'out';
      if (!canCheckOut() && !isTeacher()) ui.area = 'in';
    }
    renderInspectorRoster();
    $('#areaSw').hidden = !both && !isTeacher();
    $('.foot-hint').innerHTML = isViewer() ? '點地圖上的地方，可以看到是誰負責打掃。' : '點地圖上的物件或地板即可記錄。<br>按右下角「匯出報表」彙整並通知。';
    document.querySelectorAll('#areaSw [data-area]').forEach(b => b.setAttribute('aria-selected', b.dataset.area === ui.area));
    const flip = $('#cleanFlip');
    flip.hidden = ui.area === 'out' && !roster?.outdoor;
    flip.setAttribute('aria-pressed', ui.area === 'out' ? !!ui.outdoorReversed : indoorFlipOn());
    flip.setAttribute('aria-label', ui.area === 'out' ? '顛倒外掃區地圖' : '顛倒內掃區地圖');
    $('#cleanIn').hidden = ui.area !== 'in';
    $('#cleanOut').hidden = ui.area !== 'out';
    if (ui.area === 'out') renderOutClean();
    else sizeMap('clean');
    refresh();
  }
  function renderOutClean() {
    const O = roster?.outdoor;
    $('#outMap').innerHTML = O
      ? outdoorDiagram(O, 'check')
      : `<div class="panel"><p>還沒有連結外掃區。${isTeacher() ? '請到「👥 工作分配 → 🌳 外掃區工作分配」貼上外掃試算表的網址。' : '請導師先連結外掃區。'}</p></div>`;
  }
  $('#cleanFlip').addEventListener('click', () => {
    if (ui.area === 'out') {
      flipOutdoorMaps();
    } else {
      ui.indoorReversed = !indoorFlipOn();
      saveUi();
      renderMap('clean');
      renderArea();
    }
  });
  $('#areaSw').addEventListener('click', e => {
    const b = e.target.closest('[data-area]');
    if (!b) return;
    ui.area = b.dataset.area; saveUi();
    renderArea();
  });

  let issueCursor = -1;
  $('#issueChip').addEventListener('click', () => {
    showTab('clean');
    const list = ALL_ITEMS.filter(it => checkable(it) && summary(it).st === 'bad' && (!unitOf[it.id]?.group || unitOf[it.id].items[0].id === it.id));
    if (!list.length) return;
    issueCursor = (issueCursor + 1) % list.length;
    flashItems([list[issueCursor].id], 'clean');
  });
  // 地圖資訊開關（記住在這台裝置）
  $('#infoChip')?.addEventListener('click', () => { ui.mapInfo = !ui.mapInfo; saveUi(); refresh(); toast(ui.mapInfo ? '地圖上會顯示「不好」的負責人和說明' : '已隱藏地圖上的負責人和說明'); });
  function flashItems(ids, mapName) {
    // 分組單位 → 展開成有狀況的地方（沒有就全部）
    ids = ids.flatMap(id => { const u = itemById[id]; return u?.group ? (issueParts(u).length ? issueParts(u) : u.items).map(i => i.id) : [id]; });
    if (mapName === 'clean') {
      const a = itemById[ids[0]]?.area;
      if (a && a !== ui.area) { ui.area = a; saveUi(); renderArea(); }
    }
    const el = mapName === 'clean' ? $('#tab-clean') : maps[mapName].el;
    const nodes = ids.map(id => el.querySelector(`[data-id="${id}"]`)).filter(Boolean);
    if (!nodes.length) return;
    nodes[0].scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    nodes.forEach(n => { n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); });
    setTimeout(() => nodes.forEach(n => n.classList.remove('flash')), 2200);
  }

  // ── 底部面板 ──
  const sheet = $('#sheet'), sheetBody = $('#sheetBody'), backdrop = $('#backdrop');
  let sheetMode = null;
  const sheetHandlers = {};   // kind → (act, button, event)
  const changeHandlers = {};  // kind → (event)
  sheetHandlers.talk = (act, b) => talkSend(act, b);
  // 掃區打卡：勾「掃區乾淨」才能按簽到
  changeHandlers.jobinfo = e => { if (e.target.id === 'ciClean') { const b = sheetBody.querySelector('[data-act="ciSend"]'); if (b) b.disabled = !e.target.checked; } };
  sheetHandlers.jobinfo = async (act, b) => {
    if (act === 'talk') return openTalk(b.dataset.unit);
    if (act !== 'ciSend') return;
    if (!$('#ciClean')?.checked) return toast('請先勾選「掃區乾淨」');
    b.disabled = true; b.textContent = '送出中…';
    try {
      checkins = (await api('checkin', { unit: b.dataset.unit, place: b.dataset.place, clean: true })).rows || checkins;
      closeSheet(); refresh(); toast('👋 已簽到！地圖上會顯示你來過了');
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = '👋 簽到送出'; }
  };

  function openSheet(mode, html) {
    if (sheetMode?.kind === 'item') commitNote();
    sheetMode = mode;
    sheetBody.innerHTML = html;
    sheet.hidden = false; backdrop.hidden = false;
    sheetBody.scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    if (sheetMode?.kind === 'item') commitNote();
    const k = sheetMode?.kind;
    if (k === 'item') markSelected([]);
    sheet.hidden = true; backdrop.hidden = true; sheetMode = null;
    document.body.style.overflow = '';
    if (k) sheetHandlers[k + ':close']?.();
  }
  backdrop.addEventListener('click', closeSheet);
  // 視窗透明度：調低就看得到底下的地圖（記住在這台裝置）
  function applyAlpha() {
    const a = Math.max(25, Math.min(100, +ui.sheetAlpha || 100));
    sheet.style.setProperty('--sheet-a', a / 100);
    backdrop.style.opacity = a < 100 ? Math.max(0, (a - 25) / 75) * 0.6 : '';
    $('#sheetAlpha').value = a;
    $('#sheetAlphaVal').textContent = a < 100 ? `${100 - a}% 透明` : '不透明';
    sheet.classList.toggle('see-through', a < 100);
  }
  $('#sheetAlpha').addEventListener('input', e => { ui.sheetAlpha = +e.target.value; applyAlpha(); });
  $('#sheetAlpha').addEventListener('change', saveUi);
  applyAlpha();
  const closeBtn = `<button type="button" class="close-btn" data-act="close" aria-label="關閉">✕</button>`;
  const sheetHead = (title, eyebrow = '') => `<div class="sheet-head"><div>${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : ''}<h2 id="sheetTitle">${title}</h2></div>${closeBtn}</div>`;

  sheetBody.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.dataset.act === 'close') return closeSheet();
    const fn = sheetMode && sheetHandlers[sheetMode.kind];
    if (fn) fn(b.dataset.act, b, e);
  });
  sheetBody.addEventListener('change', e => {
    const fn = sheetMode && changeHandlers[sheetMode.kind];
    if (fn) fn(e);
  });

  // ── 物件檢查面板 ──
  function itemHtml(item, focus) {
    const r = state.records[item.id] || { status: {}, absent: {}, issue: false, parts: {}, note: '', photos: [] };
    const fItem = focus && itemById[focus];
    let h = sheetHead(esc(item.title), esc(item.group ? `${item.area === 'in' ? '' : item.where + '・'}共 ${item.items.length} 個地方，整組一起記錄` : item.where));
    if (r.by && r.updatedAt) h += `<p class="chk-by">🕒 ${esc(r.by)} 已檢查 ${fmtTime(new Date(r.updatedAt))}</p>`;
    const ci = checkins.filter(c => c.unit === item.id);
    const ap = appeals.filter(a => a.unit === item.id);
    if (ap.length) h += `<button type="button" class="btn wide chk-talk" data-act="talk">💬 負責同學的意見（${ap.length}）：${esc(ap[ap.length - 1].text.slice(0, 30))}${ap[ap.length - 1].text.length > 30 ? '…' : ''}</button>`;
    if (ci.length) h += `<p class="chk-ci">👋 ${ci.map(c => `${esc(seatCode(c.key))} ${esc(c.time)}`).join('、')} 簽到・自己說掃區乾淨<span class="muted">（僅供參考）</span></p>`;
    h += `<h3>清潔程度</h3><div class="owners">`;
    if (!item.owners.length) h += `<p class="empty">尚未指定負責同學。請導師到「工作分配」分頁設定。</p>`;
    item.owners.forEach(o => {
      const lv = onCleaningLeave(o);
      if (lv) { h += `<div class="owner-row on-leave"><div class="owner-name">${esc(o)}<span class="lv-tag">📝 14:00～15:00 請假：${esc(lv.join('、'))}</span></div><p class="muted small">掃地時段請假，暫停工作，不用登記「好／不好／未出席」。</p></div>`; return; }
      h += `<div class="owner-row"><div class="owner-name">${esc(o)}${histHtml(o, r)}</div><div class="seg" role="group" aria-label="${esc(o)} 清潔程度">`;
      const x = stOf(r, o);
      STATUSES.forEach(s => {
        h += `<button type="button" class="${ST_CLASS[s]}" data-act="status" data-owner="${esc(o)}" data-st="${s}" aria-pressed="${s === '未出席' ? x.absent : x.base === s}">${s}</button>`;
      });
      h += `</div><textarea class="note-own" data-note-owner="${esc(o)}" rows="2" placeholder="給 ${esc(nm2(o))} 的說明（可不填）">${esc(r.notes?.[o] || '')}</textarea></div>`;
    });
    h += `</div>${item.owners.length ? '<p class="muted small st-hint">「好／有瑕疵／不好」選一個；「未出席」可以一起選（未出席另外扣 0.1 分）。燈號：上排出席（白燈＝有出席、不亮＝沒出席），下排表現；最右邊是今天。</p>' : ''}`;
    // 舊的整區說明（以前大家共用一格）：還有內容才顯示，可以改或清掉
    if ((r.note || '').trim()) h += `<h3>整區共同說明 <span class="muted small">（舊的寫法，會算到每一位負責人）</span></h3><textarea id="noteInput" class="note-free">${esc(r.note)}</textarea>`;
    const photos = r.photos.map((p, i) => ({ p, i }));
    h += `<div class="photos-head"><h3>照片${item.group && fItem ? `<span class="muted small">（新照片會標在「${esc(fItem.short ? fItem.name : fItem.title)}」）</span>` : ''}</h3><button type="button" class="btn btn--primary photo-btn" data-act="photo"><span>📷 拍照／上傳</span><small class="opt-tag">（可選擇）</small></button></div>`;
    if (photos.length) {
      h += `<div class="photo-grid">`;
      photos.forEach(({ p, i }) => {
        let st = '';
        if (p.st === 'uploading') st = `<span class="st">上傳中…</span>`;
        else if (p.st === 'error') st = `<button type="button" class="st err" data-act="retry" data-pid="${p.id}">重試上傳</button>`;
        else if (p.st === 'local') st = `<span class="st">僅存手機</span>`;
        else if (p.st === 'test') st = `<span class="st">測試・未上傳</span>`;
        const tag = item.group && p.part && itemById[p.part] ? `<span class="ptag">${esc(itemById[p.part].short || itemById[p.part].title)}</span>` : '';
        h += `<div class="photo-cell"><button type="button" class="open" data-act="view" data-i="${i}" aria-label="放大照片"><img src="${p.thumb}" alt=""></button>${tag}${st}<button type="button" class="del" data-act="delphoto" data-pid="${p.id}" aria-label="移除照片">✕</button></div>`;
      });
      h += `</div>`;
    } else {
      h += `<p class="empty">尚無照片。${settings.gasUrl ? '照片會壓縮後上傳到班級的私人雲端空間。' : '尚未設定雲端，照片只會存在這支手機。'}</p>`;
    }
    return h;
  }
  // id 可以是地圖上的物件或整組單位；focus＝使用者點的那個地方（地圖上會標出來）
  // ── 近兩週的燈號：每位負責人每天的結果（最右邊是今天；今天用手機上最新的紀錄）──
  // 檢查的人打開掃地分頁時，先在背景把全班的燈號一次拿回來（記在手機上，當天有效），點開地方就馬上顯示
  const HK = 'indoor.hist.v1' + SFX, histSaved = store.get(HK, null);
  const histCache = histSaved?.day === fmtDate(new Date()) ? histSaved.c : {};   // 同學 → { at, d: { 'yyyy/MM/dd': { b, a } } }
  let histAllAt = histSaved?.day === fmtDate(new Date()) ? histSaved.allAt || 0 : 0, histAllP = null;
  const saveHist = () => { try { store.set(HK, { day: fmtDate(new Date()), allAt: histAllAt, c: histCache }); } catch { /* 空間不夠 */ } };
  function prefetchHist(force) {
    if (!isChecker() || isGuest() || (!settings.gasUrl && !TEST)) return Promise.resolve();
    if (!force && Date.now() - histAllAt < 10 * 60e3) return Promise.resolve();
    return histAllP ||= api('checkHistory', { owners: ['*'] }).then(r => {
      const at = Date.now();
      Object.keys(histCache).forEach(o => { histCache[o] = { at, d: {} }; });
      Object.entries(r.hist || {}).forEach(([o, d]) => { histCache[o] = { at, d }; });
      histAllAt = at; saveHist();
      if (sheetMode?.kind === 'item') rerenderItem(sheetMode.id);
    }).catch(() => {}).finally(() => { histAllP = null; });
  }
  // 今天的燈號：這個地方的紀錄；沒有就看這位同學今天其他地方的紀錄（手機上就有，不用等雲端）
  function todayOf(o, r) {
    const now = stOf(r, o);
    if (now.base || now.absent) return { b: now.base, a: now.absent };
    const rank = { '': 0, '好': 1, '有瑕疵': 2, '不好': 3 };
    let x = null;
    UNITS.forEach(u => { if (!u.owners.includes(o)) return; const y = stOf(state.records[u.id], o); if (!y.base && !y.absent) return; x ||= { b: '', a: false }; if (rank[y.base] > rank[x.b]) x.b = y.base; x.a ||= y.absent; });
    return x;
  }
  const histDays = () => { const out = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); if (i === 0 || d.getDay() % 6) out.push(d); } return out; };
  function histHtml(o, r) {
    const c = histCache[o], today = fmtDate(new Date());
    if (!c) return `<span class="hist2"><span class="hist muted small">讀取燈號…</span></span>`;
    const days = histDays().map(d => { const k = fmtDate(d); return { d, today: k === today, x: k === today ? todayOf(o, r) : c.d[k] }; });
    const tip = (d, t) => `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）${t}`;
    // 上排：出席（白圈＝有出席、灰圈＝沒出席）；下排：表現（綠＝好、橘＝有瑕疵、紅＝不好）
    const att = days.map(({ d, today: t, x }) => `<i class="lamp att ${!x ? 'none' : x.a ? 'abs' : 'here'}${t ? ' today' : ''}" title="${tip(d, !x ? '沒有紀錄' : x.a ? '沒出席' : '有出席')}"></i>`).join('');
    const perf = days.map(({ d, today: t, x }) => {
      const cls = !x ? 'none' : x.b === '不好' ? 'bad' : x.b === '有瑕疵' ? 'flaw' : x.b === '好' ? 'good' : 'none';
      return `<i class="lamp ${cls}${t ? ' today' : ''}" title="${tip(d, x?.b || '沒有紀錄')}"></i>`;
    }).join('');
    // 近兩週扣分的總數：未出席每次 −0.1、不好每次 −1（有瑕疵不扣）
    const nAbs = days.filter(y => y.x?.a).length, nBad = days.filter(y => y.x?.b === '不好').length;
    const pts = v => (v ? `<b class="hist-minus">−${Math.round(v * 10) / 10}</b>` : '<b class="hist-zero">0</b>');
    return `<span class="hist2"><span class="hist" aria-label="近兩週出席扣分 ${nAbs * 0.1}"><span class="hist-lbl">（近兩週）${pts(nAbs * 0.1)} 出席</span>${att}</span>
      <span class="hist" aria-label="近兩週表現扣分 ${nBad}"><span class="hist-lbl">（近兩週）${pts(nBad)} 表現</span>${perf}</span></span>`;
  }
  async function loadHist(owners, after) {
    if (isChecker()) {   // 檢查的人：全班一起拿（有舊的先顯示，背景更新）
      if (histAllAt) owners.forEach(o => { histCache[o] ||= { at: histAllAt, d: {} }; });   // 全班已經拿過：沒有紀錄的就是沒有紀錄
      if (owners.every(o => histCache[o])) { after?.(); prefetchHist(); return; }
      await prefetchHist(true);
      owners.forEach(o => { histCache[o] ||= { at: Date.now(), d: {} }; });
      after?.(); return;
    }
    const need = owners.filter(o => !histCache[o] || Date.now() - histCache[o].at > 5 * 60e3);
    if (!need.length || isGuest() || (!settings.gasUrl && !TEST)) { if (!histCache[owners[0]] && owners.length) owners.forEach(o => { histCache[o] ||= { at: Date.now(), d: {} }; }); after?.(); return; }
    try {
      const r = await api('checkHistory', { owners: need });
      need.forEach(o => { histCache[o] = { at: Date.now(), d: r.hist?.[o] || {} }; });
    } catch { need.forEach(o => { histCache[o] ||= { at: Date.now(), d: {} }; }); }
    after?.();
  }
  function openItem(id) {
    const it = itemById[id];
    if (!it) return;
    loadLeaves(() => rerenderItem((unitOf[id] || it).id));
    const u = unitOf[id] || it;
    loadHist(u.owners, () => rerenderItem(u.id));
    const focus = it.group ? it.items[0].id : id;
    openSheet({ kind: 'item', id: u.id, focus }, itemHtml(u, focus));
    markSelected(u.group ? u.items.map(i => i.id) : [u.id], focus);
  }
  // 面板打開時，在地圖上標出這一組的位置
  function markSelected(ids, focus) {
    document.querySelectorAll('#tab-clean .sel, #tab-clean .sel-focus').forEach(n => n.classList.remove('sel', 'sel-focus'));
    ids.forEach(id => $('#tab-clean')?.querySelector(`[data-id="${id}"]`)?.classList.add(id === focus ? 'sel-focus' : 'sel'));
  }
  function rerenderItem(id) {
    if (sheetMode?.kind !== 'item' || sheetMode.id !== id) return;
    const scroll = sheetBody.scrollTop;
    const note = $('#noteInput')?.value, own = {};
    sheetBody.querySelectorAll('[data-note-owner]').forEach(t => { own[t.dataset.noteOwner] = t.value; });   // 正在打的字不要不見
    sheetBody.innerHTML = itemHtml(itemById[id], sheetMode.focus);
    if (note != null && $('#noteInput')) $('#noteInput').value = note;
    sheetBody.querySelectorAll('[data-note-owner]').forEach(t => { if (t.dataset.noteOwner in own) t.value = own[t.dataset.noteOwner]; });
    sheetBody.scrollTop = scroll;
  }
  function touch(item) {
    const r = rec(item.id);
    r.updatedAt = Date.now();
    r.by = myTag();
    save();
    enqueue(rowsFor(item));
    pushLive(item);
    refresh();
  }
  let noteTimer;
  function commitNote() {
    clearTimeout(noteTimer);
    if (sheetMode?.kind !== 'item') return;
    const item = itemById[sheetMode.id], r0 = state.records[item.id];
    let changed = false;
    sheetBody.querySelectorAll('[data-note-owner]').forEach(t => {
      const o = t.dataset.noteOwner;
      if (t.value === (r0?.notes?.[o] || '')) return;
      ensureSession();
      (rec(item.id).notes ||= {})[o] = t.value;
      changed = true;
    });
    const ta = $('#noteInput');
    if (ta && ta.value !== (r0?.note || '')) { ensureSession(); rec(item.id).note = ta.value; changed = true; }
    if (changed) touch(item);
  }
  sheetBody.addEventListener('input', e => {
    if (e.target.id === 'noteInput' || e.target.dataset?.noteOwner) { clearTimeout(noteTimer); noteTimer = setTimeout(commitNote, 800); }
  });
  changeHandlers.item = e => {
    const item = itemById[sheetMode.id];
    const part = e.target.dataset?.part;
    if (e.target.id !== 'issueToggle' && !part) return;   // （舊的「有狀況」開關，已經不用了）
    ensureSession();
    const r = rec(item.id);
    if (part) {
      (r.parts ||= {})[part] = e.target.checked;
      r.issue = item.items.some(i => r.parts[i.id]);
      sheetMode.focus = part;
      markSelected(item.items.map(i => i.id), part);
    } else {
      r.issue = e.target.checked;
    }
    $('#issueBox').classList.toggle('on', r.issue);
    commitNote();
    touch(item);
  };
  sheetHandlers.item = async (act, b) => {
    const item = itemById[sheetMode.id];
    if (act === 'status') {
      ensureSession();
      const r = rec(item.id);
      const o = b.dataset.owner, s = b.dataset.st, cur = stOf(r, o);
      if (onCleaningLeave(o)) return toast(`${nm2(o)} 14:00～15:00 請假，暫停掃地工作`);
      r.absent ||= {};
      if (r.status[o] === '未出席') r.status[o] = '';                         // 舊資料
      if (s === '未出席') r.absent[o] = !cur.absent;                           // 未出席：單獨切換
      else r.status[o] = cur.base === s ? '' : s;                             // 好／不好：二選一
      if (!r.absent[o]) delete r.absent[o];
      const now = stOf(r, o);
      b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.st === '未出席' ? now.absent : now.base === x.dataset.st));
      const hs = b.closest('.owner-row')?.querySelector('.hist2');   // 今天的燈號跟著換
      if (hs) hs.outerHTML = histHtml(o, r);
      touch(item);
      // 只有一位負責人且標「好」（沒有未出席）時自動關閉；「不好」通常還要拍照，所以不關
      if (item.owners.length === 1 && now.base === '好' && !now.absent && !noteOf(r, o)) setTimeout(() => { if (sheetMode?.id === item.id) closeSheet(); }, 350);
    } else if (act === 'talk') {
      openTalk(item.id);
    } else if (act === 'photo') {
      fileTarget = { id: item.id, part: item.group ? sheetMode.focus : '' };
      $('#fileInput').click();
    } else if (act === 'view') {
      openLightbox(item.id, +b.dataset.i);
    } else if (act === 'retry') {
      uploadPhoto(item.id, b.dataset.pid);
    } else if (act === 'delphoto') {
      if (!await ask('要從這次紀錄中移除這張照片嗎？\n（已上傳到雲端硬碟的檔案會保留）', '移除', true)) return;
      const r = rec(item.id);
      r.photos = r.photos.filter(p => p.id !== b.dataset.pid);
      idb.del(b.dataset.pid).catch(() => {});
      touch(item);
      rerenderItem(item.id);
    }
  };

  // ── 照片：壓縮、存手機、上傳雲端 ──
  let fileTarget = null;
  $('#fileInput').addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length || !fileTarget) return;
    const { id, part } = fileTarget;
    for (const f of files) await addPhoto(id, f, part);
  });

  async function loadImage(file) {
    if ('createImageBitmap' in window) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
    }
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('無法讀取圖片'));
      img.src = URL.createObjectURL(file);
    });
  }
  function drawTo(img, max) {
    const w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (c, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('壓縮失敗')), 'image/jpeg', q));
  const blobToBase64 = b => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(b);
  });

  async function addPhoto(itemId, file, part = '') {
    const item = itemById[itemId];
    try {
      toast('照片壓縮中…');
      const img = await loadImage(file);
      const full = await toBlob(drawTo(img, 1600), 0.72);
      const thumb = drawTo(img, 200).toDataURL('image/jpeg', 0.6);
      img.close?.();
      const pid = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      try { await idb.put(pid, full); } catch { /* 無 IndexedDB 時只保留小圖 */ }
      ensureSession();
      rec(itemId).photos.push({ id: pid, thumb, part, by: isTeacher() ? '' : settings.me || '', st: TEST ? 'test' : settings.gasUrl ? 'uploading' : 'local' });
      touch(item);
      rerenderItem(itemId);
      toast(`已壓縮為 ${Math.round(full.size / 1024)} KB`);
      if (settings.gasUrl && !TEST) uploadPhoto(itemId, pid, full);
    } catch (err) {
      toast('照片處理失敗：' + err.message);
    }
  }

  const inflight = new Set();
  async function uploadPhoto(itemId, pid, blob) {
    const item = itemById[itemId];
    const find = () => state.records[itemId]?.photos.find(p => p.id === pid);
    let ph = find();
    if (!ph || inflight.has(pid) || !settings.gasUrl || TEST) return;
    inflight.add(pid);
    ph.st = 'uploading'; save(); refresh(); rerenderItem(itemId);
    try {
      blob ||= await idb.get(pid);
      if (!blob) throw new Error('手機上找不到原圖');
      const data = await blobToBase64(blob);
      const res = await api('uploadPhoto', {
        date: fmtDate(new Date(state.startedAt)),
        filename: `${fmtStamp(new Date())}_${item.full.replace(/[\s、，]+/g, '_')}_${pid.slice(-4)}.jpg`,
        description: `${item.full}｜${item.owners.join('、')}`,
        mimeType: 'image/jpeg', data,
      });
      ph = find();
      if (ph) { ph.st = 'done'; ph.driveId = res.id; ph.url = res.url; }
    } catch (err) {
      ph = find();
      if (ph) ph.st = 'error';
      toast('照片上傳失敗：' + err.message);
    } finally {
      inflight.delete(pid);
    }
    if (find()) touch(item);
    rerenderItem(itemId);
  }
  function retryPhotos() {
    if (TEST || !isStaff() || !settings.gasUrl || !navigator.onLine) return;
    UNITS.forEach(u => (state.records[u.id]?.photos || []).forEach(p => {
      if (p.st !== 'done') uploadPhoto(u.id, p.id);
    }));
  }

  // ── 全螢幕照片 ──
  const lb = { el: $('#lightbox'), img: $('#lbImg'), photos: [], i: 0, item: null, url: null };
  function openLightbox(itemId, i) {
    lb.item = itemById[itemId];
    lb.photos = state.records[itemId]?.photos || [];
    if (!lb.photos.length) return;
    lb.i = Math.max(0, Math.min(i, lb.photos.length - 1));
    lb.el.hidden = false;
    showLb();
  }
  async function showLb() {
    const p = lb.photos[lb.i], i = lb.i;
    lb.img.src = p.thumb;
    $('#lbCaption').textContent = `${lb.item.full}（${i + 1}/${lb.photos.length}）`;
    $('#lbPrev').hidden = $('#lbNext').hidden = lb.photos.length < 2;
    const dl = $('#lbDrive');
    dl.hidden = !p.url; if (p.url) dl.href = p.url;
    if (lb.url) { URL.revokeObjectURL(lb.url); lb.url = null; }
    let src = null;
    try { const b = await idb.get(p.id); if (b) src = lb.url = URL.createObjectURL(b); } catch { /* ignore */ }
    if (!src && p.driveId) src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(p.driveId)}&sz=w2000`;
    if (src) {
      const im = new Image();
      im.onload = () => { if (lb.i === i && !lb.el.hidden) lb.img.src = src; };
      im.src = src;
    }
  }
  const lbStep = d => { lb.i = (lb.i + d + lb.photos.length) % lb.photos.length; showLb(); };
  function closeLb() { lb.el.hidden = true; if (lb.url) { URL.revokeObjectURL(lb.url); lb.url = null; } }
  $('#lbClose').addEventListener('click', closeLb);
  $('#lbPrev').addEventListener('click', e => { e.stopPropagation(); lbStep(-1); });
  $('#lbNext').addEventListener('click', e => { e.stopPropagation(); lbStep(1); });
  lb.el.addEventListener('click', e => { if (e.target === lb.el) closeLb(); });
  let tx0 = null;
  lb.el.addEventListener('touchstart', e => { tx0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  lb.el.addEventListener('touchend', e => {
    if (tx0 == null || lb.photos.length < 2) return;
    const dx = e.changedTouches[0].clientX - tx0;
    if (Math.abs(dx) > 50) lbStep(dx < 0 ? 1 : -1);
    tx0 = null;
  });
  document.addEventListener('keydown', e => {
    if (!lb.el.hidden) {
      if (e.key === 'Escape') closeLb();
      if (e.key === 'ArrowLeft') lbStep(-1);
      if (e.key === 'ArrowRight') lbStep(1);
    } else if (!sheet.hidden && e.key === 'Escape') closeSheet();
  });

  // ── 雲端（Google Apps Script）──
  async function testApi(action, payload) {
    await new Promise(r => setTimeout(r, 250));
    if (action === 'getStudents') return { ok: true, source: '商一甲名單（測試・去識別化）', className: '商一甲', students: DEMO_STUDENTS };
    if (action === 'getRoster') return { ok: true, roster: demoRoster(), grade: store.get(GRADE_KEY, '') };
    if (action === 'setGrade') return { ok: true, grade: String(payload.grade || '') };
    if (action === 'getGuestCode') return { ok: true, code: store.get('indoor.guestcode.test', '') };
    if (action === 'setGuestCode') { store.set('indoor.guestcode.test', String(payload.code || '')); return { ok: true, code: String(payload.code || '') }; }
    if (action === 'saveRoster') {
      const r = payload.roster, old = demoRoster();
      const next = { workCaps: r.workDefs ? Object.fromEntries(r.workDefs.map(d=>[d.id,d.cap])) : old.workCaps, jobs: r.jobs, inspectors: r.inspectors, outdoor: r.outdoor ? { ...old.outdoor, jobs: r.outdoor.jobs, inspectors: r.outdoor.inspectors } : old.outdoor };
      store.set(LS_DEMO_ROSTER, next);
      return { ok: true, roster: next };
    }
    if (action === 'setOutdoorSheet') throw new Error('測試模式不會連結外掃試算表');
    if (action === 'uploadPhoto') throw new Error('測試模式不會上傳照片');
    if (action === 'cleanLeaves') {
      const wd = new Date(payload.date.replace(/\//g,'-')+'T12:00').getDay();
      if (wd === 0 || wd === 6) return {ok:true,date:payload.date,leaves:{},cleaningLeaves:{}};
      const d = payload.date, P = p => (+p === 0 ? '早自習' : `第${p}節`), leaves = {}, cleaningLeaves = {};
      store.get('indoor.leave.v1.test', []).filter(x => x.status !== '已取消' && x.from <= d && x.to >= d).forEach(x => {
        const periods=leavePeriodsOn(x,d), when=leavePeriodText(periods);
        if(!periods.length)return;
        (leaves[x.key] ||= []).push(`${x.type} ${when}`);
        if (periods.includes(6)) (cleaningLeaves[x.key] ||= []).push(`${x.type} ${when}`);
      });
      return { ok: true, date: d, leaves, cleaningLeaves, cleaningWindow: '14:00～15:00' };
    }
    if (action === 'checkHistory') {
      const all = store.get('indoor.live.test', {}), rank = { '': 0, '好': 1, '有瑕疵': 2, '不好': 3 }, hist = {};
      const ks = payload.owners.includes('*') ? [...new Set(Object.values(all).flatMap(units => Object.values(units).flatMap(rec => [...Object.keys(rec.status || {}), ...Object.keys(rec.absent || {})])))] : payload.owners;
      ks.forEach(k => { hist[k] = {}; Object.entries(all).forEach(([d, units]) => Object.values(units).forEach(rec => {
        let b = rec.status?.[k] || '', a = !!rec.absent?.[k]; if (b === '未出席') { b = ''; a = true; }
        if (!b && !a) return; const cur = hist[k][d] || { b: '', a: false }; if (rank[b] > rank[cur.b]) cur.b = b; cur.a ||= a; hist[k][d] = cur;
      })); });
      return { ok: true, hist };
    }
    if (action === 'getCheckins' || action === 'checkin') {
      const all = store.get('indoor.checkin.test', {}), day = all[fmtDate(new Date())] ||= [];
      if (action === 'checkin') {
        const me = settings.me || settings.inspector, i = day.findIndex(c => c.unit === payload.unit && c.key === me), c = { unit: payload.unit, place: payload.place, key: me, time: fmtTime(new Date()), clean: true };
        if (i >= 0) day[i] = c; else day.push(c);
        store.set('indoor.checkin.test', all);
      }
      return { ok: true, rows: day, appeals: (store.get('indoor.appeal.test', {})[fmtDate(new Date())] || []) };
    }
    if (action === 'postAppeal') {
      const all = store.get('indoor.appeal.test', {}), day = all[fmtDate(new Date())] ||= [];
      day.push({ unit: payload.unit, place: payload.place, key: isTeacher() ? (D.teacherLabel || '導師') : settings.me, role: isTeacher() ? '導師' : isChecker() ? '檢查' : '負責', text: payload.text, time: fmtTime(new Date()) });
      store.set('indoor.appeal.test', all);
      return { ok: true, rows: store.get('indoor.checkin.test', {})[fmtDate(new Date())] || [], appeals: day };
    }
    if (action === 'notifyCheck') return { ok: true, sent: payload.list.length };
    if (action === 'getCheckLive' || action === 'setCheckLive') {
      const all = store.get('indoor.live.test', {}), day = all[payload.date] ||= {};
      if (action === 'setCheckLive') {
        payload.rows.forEach(x => { if (!day[x.unit] || (day[x.unit].updatedAt || 0) < x.rec.updatedAt) day[x.unit] = x.rec; });
        store.set('indoor.live.test', all);
        return { ok: true };
      }
      return { ok: true, rows: Object.entries(day).map(([unit, rec]) => ({ unit, rec })) };
    }
    if (App.testSeatApi) {
      const r = await App.testSeatApi(action, payload);
      if (r) return r;
    }
    return { ok: true, sheetName: '（測試模式）', sheetUrl: '' };
  }
  const pendingReads=new Map();
  const startupCache=window.ClassroomStartup?.createStartupCache();
  const startupIdentity=()=>JSON.stringify([settings.gasUrl,settings.sid,settings.token,settings.me,settings.role]);
  const nativeStartup=()=>!TEST&&!SIM&&CFG.backend==='supabase'&&settings.gasUrl?.includes('.supabase.co/functions/v1/classroom-api');
  const startupReadActions=new Set(['bootstrap','ping','pointsBoard','rankOrder','rankInfo','studentSnapshot','shopState','selState','stuState','investState','arenaState','cleanLeaves','boardPrefs','accImages','petImage','rideImage','giftBoxImage','checkHistory']);
  function prepareStartup(){
    if(nativeStartup()&&(settings.token||settings.sid))startupCache?.prepare(startupIdentity(),()=>apiRequest('bootstrap'));
  }
  const sharedReadActions=new Set(['getStudents','getRoster','getSeats','getFaces','getLeave','cleanLeaves','getLunch','getLunchHistory','getPets','shopState','getBoard','getMail','rankInfo','getCheckLive','getTimetable']);
  async function api(action,payload={}) {
    if(nativeStartup()){
      const read=/^get[A-Z]/.test(action)||startupReadActions.has(action)||(action==='classControl'&&['duty','jobs','absences','ignoredStudents'].includes(payload.command?.act));
      if(!read)startupCache?.reset();
      const seeded=await startupCache?.read(action,payload,startupIdentity());
      if(seeded)return seeded;
    }
    if(!sharedReadActions.has(action)){
      pendingReads.clear();
      return apiRequest(action,payload).finally(()=>pendingReads.clear());
    }
    const key=JSON.stringify([action,payload,settings.gasUrl,settings.sid,settings.token,settings.me,settings.role]);
    if(!pendingReads.has(key)){
      const pending=apiRequest(action,payload).finally(()=>{if(pendingReads.get(key)===pending)pendingReads.delete(key);});
      pendingReads.set(key,pending);
    }
    return pendingReads.get(key);
  }
  async function apiRequest(action, payload = {}) {
    if (TEST) return testApi(action, payload);
    if (!settings.gasUrl) throw new Error('尚未設定雲端網址');
    const auth = /Login$/.test(action) ? {} : usesSid() ? { sid: settings.sid } : { token: settings.token };
    let res;
    try {
      res = await fetch(settings.gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 避免 CORS 預檢
        body: JSON.stringify({ action, ...auth, _requestId: globalThis.crypto?.randomUUID?.(), ...payload }),
      });
    } catch { throw new Error('連不上網路，請確認網路後再試'); }
    let j;
    try { j = await res.json(); } catch { throw new Error('雲端回應格式錯誤，請稍後再試'); }
    if (!j.ok) {
      let message = j.error || '雲端處理失敗';
      if (/未知的動作/.test(message)) message = CFG.backend==='supabase'?'雲端程式版本不一致，請重新整理後再試。':'雲端程式還是舊版，請重新部署 Code.gs';
      if (message.includes('還沒有成績，請先在「扣分統計」填成績並按「段考排名」')) {
        message = message.replace(/還沒有成績，請先在「扣分統計」填成績並按「段考排名」/, isTeacher()
          ? '尚無排名資料。請到「座位 → 現場選位 → 上傳段考排名」，上傳兩科的排名檔案。'
          : '尚無排名資料，請等導師上傳後再查看。');
      }
      const err = new Error(message);
      err.code = j.code;
      if (j.code === 'session' && usesSid()) relogin('登入已過期，請重新輸入身分證字號');
      if (j.code === 'token' && isTeacher() && action !== 'staffLogin' && action !== 'login') relogin('密碼已變更，請重新登入');
      throw err;
    }
    return j;
  }
  function relogin(msg) {
    settings.sid = ''; settings.token = '';
    saveSettings();
    try { sessionStorage.setItem('indoor.relogin', msg); } catch { /* ignore */ }
    location.reload();
  }

  function rowsFor(item) {
    const r = state.records[item.id];
    if (!r || !state.sessionId) return [];
    const photos = (r.photos || []).filter(p => p.url).map(p => p.url).join('\n');
    return item.owners.map(owner => ({
      key: `${fmtDate(new Date(state.startedAt))}|${item.id}|${owner}`,   // 用日期：兩個人檢查同一個地方會寫到同一列
      session: state.sessionId,
      date: fmtDate(new Date(state.startedAt)),
      section: item.where,
      item: item.full,
      owner,
      status: stText(stOf(r, owner)),   // 例如「不好」「好、未出席」「不好、未出席」
      issue: !!r.issue,
      // 分組：把有狀況的地方寫在說明前面，例如【花圃 2、花圃 4】
      note: noteOf(r, owner),   // 這位同學自己的說明
      photos,
      inspector: settings.inspector || '',
      updatedAt: r.updatedAt,
    }));
  }

  function enqueue(rows) {
    rows.forEach(r => {
      const i = queue.findIndex(q => q.key === r.key);
      if (i >= 0) queue[i] = r; else queue.push(r);
    });
    store.set(LS.queue, queue);
    scheduleFlush();
    updateSync();
  }
  let flushTimer, flushing = false, syncError = null;
  function scheduleFlush(ms = 1500) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, ms); }
  async function flush() {
    if (flushing || !queue.length || !settings.gasUrl || !isStaff() || !navigator.onLine) { updateSync(); return; }
    flushing = true; updateSync();
    const batch = queue.slice(0, 60);
    try {
      await api('saveRecords', { rows: batch });
      const sent = new Map(batch.map(r => [r.key, r.updatedAt]));
      queue = queue.filter(q => sent.get(q.key) !== q.updatedAt);
      store.set(LS.queue, queue);
      syncError = null;
    } catch (err) {
      syncError = err.message;
    }
    flushing = false;
    updateSync();
    if (queue.length && !syncError) scheduleFlush(300);
  }
  function updateSync() {
    const dot = $('#syncDot');
    dot.className = 'sync-dot';
    if (!settings.gasUrl || TEST) return;
    if (flushing) dot.classList.add('busy');
    else if (syncError) dot.classList.add('err');
    else if (queue.length) dot.classList.add('pending');
    else dot.classList.add('ok');
  }
  // 雲端同步狀態（原本上方的綠燈；現在只在有問題時於 ⚡ 旁邊出現小點，詳細在「設定」）
  const syncText = () => (TEST ? '測試模式：資料不會寫入雲端' : !settings.gasUrl ? '尚未設定雲端，紀錄只存在這支手機。'
    : syncError ? '⚠️ 同步失敗：' + syncError + '（重試中）' : queue.length ? `還有 ${queue.length} 筆等待儲存到雲端…` : '✓ 已連線到雲端，所有紀錄都已儲存');
  window.addEventListener('online', () => { flush(); retryPhotos(); });

  // ── 即時同步：導師和檢查幹部互相看得到檢查結果 ──
  // 每 15 秒在背景拿一次最新狀態，只換掉有變動的格子；檢查視窗開著時暫停（不會打斷打字）；以最後儲存的為準
  const myTag = () => (isTeacher() ? D.teacherLabel || '導師' : seatCode(settings.me || settings.inspector || '') || '幹部');
  const liveOn = () => isChecker() && (TEST || !!settings.gasUrl);
  const driveThumb = id => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w300`;
  // 推上去的紀錄：照片只帶雲端網址（手機裡的小圖太大，也還沒上傳的不帶）
  const liveRec = r => ({
    status: r.status || {}, absent: r.absent || {}, notes: r.notes || {}, issue: !!r.issue, parts: r.parts || {}, note: r.note || '',
    photos: (r.photos || []).filter(p => p.driveId).map(p => ({ id: p.id, driveId: p.driveId, url: p.url || '', part: p.part || '', by: p.by || '' })),
    updatedAt: r.updatedAt || 0, by: r.by || '',
  });
  const livePending = new Map();
  let liveTimer;
  function pushLive(item) {
    if (!liveOn()) return;
    livePending.set(item.id, item);
    clearTimeout(liveTimer);
    liveTimer = setTimeout(sendLive, 1200);
  }
  async function sendLive() {
    if (!livePending.size) return;
    const items = [...livePending.values()];
    livePending.clear();
    const date = fmtDate(new Date(state.startedAt || Date.now()));
    try {
      await api('setCheckLive', { date, rows: items.filter(it => state.records[it.id]).map(it => ({ unit: it.id, rec: { ...liveRec(state.records[it.id]), place: it.full || it.title || '' } })) });
    } catch {
      items.forEach(it => { if (!livePending.has(it.id)) livePending.set(it.id, it); });
      clearTimeout(liveTimer);
      liveTimer = setTimeout(sendLive, 15e3);
    }
  }
  let liveBusy = false;
  async function pollLive() {
    if (liveBusy || document.hidden || ui.tab !== 'clean' || sheetMode) return;
    if (!liveOn()) {   // 同學：唯讀，看得到今天的檢查結果（前一天的清掉）
      if (isGuest() || !settings.me || (!settings.gasUrl && !TEST)) return;
      if (state.startedAt && fmtDate(new Date(state.startedAt)) !== fmtDate(new Date())) { state = emptyState(); save(); refresh(); }
    }
    liveBusy = true;
    try { mergeLive((await api('getCheckLive', { date: fmtDate(new Date()) })).rows || []); } catch { /* 下次再試 */ }
    liveBusy = false;
  }
  function mergeLive(rows) {
    if (sheetMode) return;   // 拿資料的時候剛好打開了視窗：這次先不換
    const newer = rows.filter(x => itemById[x.unit] && x.rec && (x.rec.updatedAt || 0) > (state.records[x.unit]?.updatedAt || 0));
    if (!newer.length) return;
    // 手機上還是前一天的紀錄：換成今天的一輪
    const today = fmtDate(new Date());
    if (state.startedAt && fmtDate(new Date(state.startedAt)) !== today) { flush(); state = emptyState(); }
    ensureSession();
    const others = new Set();
    newer.forEach(x => {
      const loc = state.records[x.unit], old = new Map((loc?.photos || []).map(p => [p.id, p]));
      const photos = (x.rec.photos || []).map(p => ({ ...p, thumb: old.get(p.id)?.thumb || driveThumb(p.driveId), st: 'done' }))
        .concat((loc?.photos || []).filter(p => !p.driveId));   // 自己還沒上傳完的照片留著
      state.records[x.unit] = { status: x.rec.status || {}, absent: x.rec.absent || {}, notes: x.rec.notes || {}, issue: !!x.rec.issue, parts: x.rec.parts || {}, note: x.rec.note || '', photos, updatedAt: x.rec.updatedAt, by: x.rec.by || '' };
      if (x.rec.by && x.rec.by !== myTag()) others.add(x.rec.by);
    });
    save();
    refresh();
    if (others.size) toast(`🔄 ${[...others].join('、')} 更新了 ${newer.length} 個地方`);
  }
  setInterval(() => { if (liveOn() || Date.now() % 30e3 < 15e3) pollLive(); }, 15e3);   // 檢查的人每 15 秒、同學大約每 30 秒
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollLive(); });

  // ── 每 20 小時自動清空掃地紀錄 ──
  async function resetSession(auto) {
    flush();
    state = emptyState();
    save();
    try { await idb.clear(); } catch { /* ignore */ }
    if (sheetMode?.kind === 'item') closeSheet();
    closeLb();
    refresh();
    toast(auto ? '已超過 20 小時，紀錄已清空，開始新一輪檢查' : '已清空本次紀錄');
  }
  function checkExpiry() {
    if (state.startedAt && Date.now() - state.startedAt >= RESET_MS) resetSession(true);
    else updateResetInfo();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && isStaff()) { checkExpiry(); flush(); } });
  setInterval(() => { if (!isStaff()) return; checkExpiry(); if (syncError || queue.length) flush(); }, 60e3);

  // ── 今日值日生：大家都看得到；班長、副班長（和導師）可以登記 ──
  let duty = null, dutyRevision = 0;
  // 修改工作分配：導師、班長、副班長、環保股長（衛生股長）
  const canRoster = () => isTeacher() || (isCadre() && jobsOf(settings.me || '').roles.some(r => /^(副?班長|環保|衛生)/.test(r)));
  const canDuty = () => isTeacher() || canPoints();
  const shortName = k => parseKeyLite(k).name || k;
  function parseKeyLite(k) { const m = String(k || '').match(/^(\D*?)(\d+)(.*)$/); return m ? { name: m[3] } : { name: String(k || '') }; }
  // 科別：多→多媒科、料→資料科（其他就用名單上的字）
  const DEPT_NAME = { 多: '多媒', 料: '資料' };
  const deptOf = k => (String(k).match(/^\D*/) || [''])[0];
  const dutyDepts = () => {
    const ds = [...new Set(students().map(deptOf).filter(Boolean))];
    return ds.sort((a, b) => (a === '料' ? -1 : b === '料' ? 1 : a.localeCompare(b))); // 資料科在前
  };
  const hasDuty = () => duty && duty.date === fmtDate(new Date()) && duty.list?.length;
  function paintDuty() {
    const b = $('#dutyChip');
    const has = hasDuty();
    b.hidden = !has && !canDuty();
    if (has) {
      const by = {};
      duty.list.forEach(k => { (by[deptOf(k)] ||= []).push(String(k).match(/\d+/)?.[0]?.padStart(2, '0') || '？'); });
      const depts=Object.keys(by).sort((x,y)=>x==='料'?-1:y==='料'?1:0);
      b.setAttribute('aria-label','今日值日生，'+depts.map(d=>`${DEPT_NAME[d]||d}：${by[d].join('、')}`).join('；')+'，點選管理');
      b.innerHTML=`<span class="duty-title" aria-hidden="true">🧹 <span>今日值日生</span></span><span class="duty-groups">${depts.map(d=>`<span class="duty-group"><span class="duty-dept">${esc((DEPT_NAME[d]||d).replace(/科$/,'')+'科')}</span><b class="duty-numbers">${by[d].map(esc).join('、')}</b></span>`).join('')}</span>`;
    } else {b.textContent = '＋ 登記今日值日生';b.setAttribute('aria-label','登記今日值日生');}
    b.classList.toggle('empty', !has);
  }
  async function loadDuty() {
    if (!started) return;
    const revision = dutyRevision;
    try { const r = await api('getDuty'); if (revision === dutyRevision) duty = r.duty; } catch { /* 保留仍屬於今天的資料 */ }
    paintDuty();
  }
  $('#dutyChip').addEventListener('click', () => showTab('duty'));
  sheetHandlers.duty = async (act, b) => {
    if (act !== 'dutyOk') return;
    const list = [...document.querySelectorAll('[data-duty]')].map(s => s.value).filter(Boolean);
    if (!list.length) return toast('請選擇值日生');
    if (new Set(list).size !== list.length) return toast('同一個人不能選兩次');
    const missing = dutyDepts().filter(d => !list.some(k => deptOf(k) === d)).map(d => DEPT_NAME[d] || d);
    if (missing.length && !await ask(`${missing.join('、')}科還沒有選值日生，確定要儲存嗎？`, '儲存')) return;
    b.disabled = true;
    try { const r = await api('setDuty', { list }); duty = r.duty; closeSheet(); toast('✓ 今日值日生已更新'); } catch (err) { toast(err.message); b.disabled = false; }
    paintDuty();
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadDuty(); });
  setInterval(loadDuty, 5 * 60e3);

  // ── 報表 ──
  function buildReport() {
    const cnt = { '好': 0, '有瑕疵': 0, '不好': 0, '未出席': 0 };
    const problems = new Map();   // 同學 → [{ item, st, cls, base, absent, note }]（不好、有瑕疵、未出席，或有寫說明的）
    const issues = [];
    // 導師看外掃區：可以選「全部／南區／北區」分開出報表
    const rz = ui.area === 'out' && !outZone() ? ui.reportZone || '' : '';
    const items = scopeUnits().filter(u => u.area === ui.area && (!rz || u.zone === rz)); // 報表只包含目前這一區（內掃區、外掃區分開傳）
    items.forEach(it => {
      const r = state.records[it.id];
      it.owners.forEach(o => {
        const x = stOf(r, o), note = noteOf(r, o);
        if (!x.base && !x.absent) return;
        if (x.base) cnt[x.base]++;
        if (x.absent) cnt['未出席']++;
        if (x.base === '不好' || x.base === '有瑕疵' || x.absent || note) {
          if (!problems.has(o)) problems.set(o, []);
          problems.get(o).push({ item: it, st: stText(x), base: x.base, absent: x.absent, note, cls: x.base === '不好' ? 'bad' : x.base === '有瑕疵' ? 'flaw' : x.absent ? 'absent' : 'good',
            photos: (r.photos || []).filter(p => p.url).map(p => p.url) });
        }
      });
    });
    const checked = items.filter(it => ['good', 'flaw', 'bad', 'absent'].includes(unitSummary(it).st)).length;
    const d = state.startedAt ? new Date(state.startedAt) : new Date();
    const L = [];
    const areaName = ui.area === 'out' ? '外掃區' + (outZone() ? D.outdoor.zones[outZone()] : rz ? D.outdoor.zones[rz] : '') : '內掃區';
    L.push(`【${areaName}檢查】${fmtDateW(d)}`);
    L.push(`檢查 ${checked}/${items.length} 項｜好 ${cnt['好']}・有瑕疵 ${cnt['有瑕疵']}・不好 ${cnt['不好']}・未出席 ${cnt['未出席']}`);
    // 一行一個人：負責人｜狀態｜出席｜說明（詳細版才加上地方和照片）
    const RANK = { '不好': 3, '有瑕疵': 2, '好': 1, '': 0 };
    const lines = [...problems].map(([o, arr]) => {
      const worst = arr.reduce((w, x) => (RANK[x.base] > RANK[w] ? x.base : w), '');
      const notes = [...new Set(arr.map(x => x.note).filter(Boolean))].join('；');
      const L2 = `・${o}｜${worst || '—'}${arr.some(x => x.absent) ? '｜未出席' : ''}${notes ? '｜' + notes : ''}`;
      const extra = ui.reportItems ? [`  （${arr.map(x => x.item.full).join('、')}）`, ...arr.flatMap(x => x.photos).map(u => `  照片 ${u}`)] : [];
      return { worst, absent: arr.some(x => x.absent), text: [L2, ...extra] };
    });
    const bad = lines.filter(x => x.worst === '不好' || x.worst === '有瑕疵' || x.absent), memo = lines.filter(x => !bad.includes(x));
    if (bad.length) { L.push('', '❌ 需要改進：'); bad.forEach(x => L.push(...x.text)); }
    else L.push('', '✅ 今天大家都做得很好！');
    if (memo.length) { L.push('', '📝 其他說明：'); memo.forEach(x => L.push(...x.text)); }
    if (settings.inspector) L.push('', `檢查人：${settings.inspector}`);
    return { d, areaName, total: items.length, cnt, problems, issues, checked, message: L.join('\n') };
  }

  function openReport() {
    commitNote();
    const R = buildReport();
    let h = sheetHead(`${R.areaName}檢查報表`, fmtDateW(R.d));
    if (ui.area === 'out' && !outZone()) h += `<div class="rpt-zone" role="group" aria-label="外掃報表範圍">${[['', '全部'], ...Object.entries(D.outdoor.zones)].map(([z, t]) => `<button type="button" data-act="rzone" data-z="${z}" aria-pressed="${(ui.reportZone || '') === z}">${t}</button>`).join('')}</div>`;
    h += `<div class="tiles">
      <div class="tile good"><b>${R.cnt['好']}</b><span>好</span></div>
      <div class="tile flaw"><b>${R.cnt['有瑕疵']}</b><span>有瑕疵</span></div>
      <div class="tile bad"><b>${R.cnt['不好']}</b><span>不好</span></div>
      <div class="tile absent"><b>${R.cnt['未出席']}</b><span>未出席</span></div></div>`;
    h += `<p class="muted small" style="margin:4px 0 0">已檢查 ${R.checked} / ${R.total} 處</p>`;
    h += `<h3>需要改進的同學</h3>`;
    if (R.problems.size) {
      h += `<ul class="rlist">`;
      R.problems.forEach((arr, o) => {
        h += `<li><span class="who">${esc(o)}</span><div class="what">${arr.map(x =>
          `<button type="button" class="link-btn" data-act="goto" data-id="${x.item.id}">${esc(x.item.full)}</button><span class="tag ${x.cls}">${esc(x.st)}</span>${x.note ? `<div class="muted small">📝 ${esc(x.note)}</div>` : ''}`).join('<br>')}</div></li>`;
      });
      h += `</ul>`;
    } else h += `<p class="empty">沒有 👍</p>`;
    if (R.issues.length) {
      h += `<h3>有狀況的地方</h3><ul class="rlist">`;
      R.issues.forEach(x => {
        h += `<li><button type="button" class="link-btn" data-act="goto" data-id="${x.item.id}">${esc(x.item.full)}</button><span class="tag issue">!</span><div class="what">${esc(x.item.owners.join('、'))}${x.note ? '｜' + esc(x.note) : ''}</div></li>`;
      });
      h += `</ul>`;
    }
    h += `<h3>通知訊息（可修改）</h3>
      <label class="rpt-opt"><input type="checkbox" id="rptItems"${ui.reportItems ? ' checked' : ''}> 詳細版（加上負責的地方和照片連結）</label>
      <textarea id="msgText">${esc(R.message)}</textarea>`;
    h += `<div class="actions">
      <button type="button" class="btn btn--line wide" data-act="share"${TEST ? ' disabled' : ''}>${TEST ? '🧪 測試模式不能傳送 LINE 通知' : '傳送 LINE 通知'}</button>
      <button type="button" class="btn wide" data-act="copy">📋 複製訊息</button>
    </div>
    <p id="saveStatus" class="muted small">${TEST ? '測試模式：訊息只能預覽，不會送出，也不會儲存到雲端。' : '按下「傳送 LINE 通知」時，會同時把「不好」的紀錄儲存到班級雲端。'}</p>`;
    openSheet({ kind: 'report', R }, h);
    flush();
  }
  $('#compassBtn').addEventListener('click', openReport);
  // 報表：切換「列出負責的工作項目」（記住在這台裝置），訊息重新產生
  changeHandlers.report = e => {
    if (e.target.id !== 'rptItems') return;
    ui.reportItems = e.target.checked; saveUi();
    sheetMode.R = buildReport();
    $('#msgText').value = sheetMode.R.message;
  };

  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch {
      const ta = document.createElement('textarea');
      ta.value = t; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }
  sheetHandlers.report = async (act, b) => {
    if (act === 'rzone') { ui.reportZone = b.dataset.z; saveUi(); return openReport(); }
    const R = sheetMode.R;
    const msg = $('#msgText')?.value || R.message;
    if (act === 'goto') {
      closeSheet();
      flashItems([b.dataset.id], 'clean');
      setTimeout(() => openItem(b.dataset.id), 450);
    } else if (act === 'share') {
      if (TEST) return toast('測試模式不能傳送 LINE 通知');
      const saving = saveReportToSheet();
      notifyProblems(R);
      if (navigator.share) {
        navigator.share({ text: msg }).catch(e => { if (e.name !== 'AbortError') toast('無法分享：' + e.message); });
      } else if (await copyText(msg)) toast('已複製，請貼到 LINE 群組');
      await saving;
    } else if (act === 'copy') {
      toast(await copyText(msg) ? '已複製訊息' : '複製失敗，請手動選取');
      notifyProblems(R);
    }
  };
  async function notifyProblems(R) {
    if (!R.problems.size) return;
    const sent = state.notified ||= {}, day = fmtDateW(R.d), list = [];
    R.problems.forEach((arr, o) => {
      const fresh = arr.filter(x => (x.base === '不好' || x.absent) && !sent[`${o}|${x.item.id}|${x.st}`]);
      if (!fresh.length) return;
      const lines = fresh.map(x => {
        const note = x.note ? `（${x.note}）` : '';
        return `・${x.item.full}：${x.st.includes('不好') ? '掃區不乾淨' : ''}${x.st.includes('不好') && x.st.includes('未出席') ? '、' : ''}${x.st.includes('未出席') ? '未出席' : ''}${note}`;
      });
      const absent = fresh.some(x => x.st.includes('未出席'));
      list.push({ to: o, keys: fresh.map(x => `${o}|${x.item.id}|${x.st}`), text: `🧹 ${day} ${R.areaName}檢查結果：\n${lines.join('\n')}\n${absent ? '未出席每次另外扣 0.1 分。' : ''}有問題請找檢查人${settings.inspector ? ' ' + settings.inspector : ''}。` });
    });
    if (!list.length) return;
    try {
      const r = await api('notifyCheck', { list: list.map(({ to, text }) => ({ to, text })) });
      list.forEach(x => x.keys.forEach(k => { sent[k] = 1; }));
      save();
      toast(`📨 已發飛鴿傳書通知 ${r.sent ?? list.length} 位同學（不好／未出席）`);
    } catch (err) { toast('通知同學失敗：' + err.message); }
  }
  async function saveReportToSheet() {
    const st = $('#saveStatus');
    const say = t => { if (st) st.textContent = t; };
    if (!settings.gasUrl) { say('尚未設定雲端，沒有儲存紀錄。'); return; }
    say('儲存到班級雲端中…');
    try {
      UNITS.forEach(it => { if (state.records[it.id]) enqueue(rowsFor(it)); });
      clearTimeout(flushTimer);
      for (let n = 0; n < 20 && queue.length; n++) {
        if (flushing) { await new Promise(r => setTimeout(r, 300)); continue; }
        await flush();
        if (syncError) break;
      }
      if (queue.length) throw new Error(syncError || '仍有紀錄未寫入，請稍後再試');
      say('✓ 「不好」的紀錄都已儲存到班級雲端');
    } catch (e) {
      say('✕ 雲端儲存失敗：' + e.message);
      toast('雲端儲存失敗：' + e.message);
    }
  }

  // ── 工作分配分頁：地圖＋清單 ──
  function renderJobs() {
    const root = $('#jobsList');
    // 保留已掛載的地圖與事件，重新繪製清單時移回內掃區收折內容。
    const openFolds = new Set([...root.querySelectorAll('.jobs-fold[open]')].map(d => d.dataset.fold));
    const indoorMap = $('#indoorJobsMap');
    indoorMap?.remove();
    let h = '';
    h += `<div class="jobs-head"><h2>工作分配</h2>${canRoster()
      ? `<button type="button" class="btn btn--primary" id="editRoster">✏️ 修改負責人員</button>`
      : `<span class="muted small">${isStudent() ? '點地圖可以看到負責的同學' : '只有導師、班長、副班長、環保股長可以修改'}</span>`}</div>`;
    // 導師：還沒有任何掃地工作的同學（外掃區連結後才算得準）
    if (canRoster() && students().length) {
      const free = students().filter(k => !jobsOf(k).jobs.length && k !== inspectorName('I1'));
      if (!roster?.outdoor) h += `<div class="banner warn"><div class="bn-sub">⚠ 外掃區還沒有連結，外掃的同學會顯示「沒有指定」。</div></div>`;
      else if (free.length) h += `<div class="banner warn"><div class="bn-main">還沒有掃地工作：${free.length} 人</div><div class="bn-sub">${free.map(esc).join('、')}</div></div>`;
    }
    // 清單預設收起來（點地圖就能看到負責的人）
    h += `<details class="jobs-fold"${openFolds.has('indoor') ? ' open' : ''} data-fold="indoor"><summary>🏫 內掃區工作分配</summary><div id="indoorJobsMapHost"></div>`;
    h += `<div class="job-card sup"><div class="jt">環保股長（監督各掃區掃地工作）</div><div class="jn">${nameChips([inspectorName('I1')])}</div></div>`;
    D.jobGroups.forEach(g => {
      h += `<h3>${esc(g.label)}</h3><div class="job-grid">`;
      g.jobs.forEach(id => {
        const j = jobById[id];
        h += `<button type="button" class="job-card" data-job="${id}"><span class="jt">${esc(j.title)}</span><span class="jn">${nameChips(jobOwners(id), j.fixed)}</span></button>`;
      });
      h += `</div>`;
    });
    h += `</details>`;
    // 外掃區：工作分配存在這個 App 的試算表（以這裡為主）
    const O = roster?.outdoor;
    h += `<details class="jobs-fold"${openFolds.has('outdoor') ? ' open' : ''} data-fold="outdoor"><summary>🌳 ${esc(D.outdoor.label)}工作分配</summary>`;
    if (O) {
      h += `<p class="muted small">${canRoster() ? '<b>點名字就可以換人</b>。' : ''}外掃工作分配儲存在班級雲端，以這個 App 的名單為準。</p>`;
      h += outdoorDiagram(O);
    } else if (isTeacher()) {
      h += `<p class="small">還沒有連結外掃區。貼上「外掃區檢查」App 使用的 Google 試算表網址，即可匯入原有的外掃工作分配。</p>
        <input type="url" id="outdoorUrl" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off">
        <div class="actions"><button type="button" class="btn btn--primary wide" id="outdoorLink">連結外掃區</button></div>`;
    } else {
      h += `<p class="muted small">導師還沒有連結外掃區。</p>`;
    }
    h += `</details>`;
    // 幹部名單：也預設收起來；幹部用自己的身分證字號登入，可以登記加扣分
    if (D.cadreSlots?.length) {
      h += `<details class="jobs-fold"${openFolds.has('cadre') ? ' open' : ''} data-fold="cadre"><summary>🎖 幹部名單</summary>
        <p class="muted small">幹部用自己的身分證字號登入（「班級登入」），可以對全班同學登記加扣分。</p>
        <div class="cadre-grid">`;
      if (roster?.cadres) {
        // 依職位分組：先照幹部順序（班長、副班長、風紀…），其他（小老師等）排在後面
        const byRole = {};
        Object.entries(roster.cadres).forEach(([k, roles]) => roles.forEach(r => { (byRole[r] ||= []).push(k); }));
        const order = ALL_SLOTS.map(s => (s.short === '環保' ? '衛生' : s.short || s.label));
        const rank = r => { const i = order.indexOf(r); return i < 0 ? 100 : i; };
        Object.keys(byRole).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).forEach(r => {
          h += `<div class="cadre-row"><span class="jt">${esc(r)}</span><span class="jn">${nameChips(byRole[r])}</span></div>`;
        });
      } else {
        ALL_SLOTS.forEach(s => {
          h += `<div class="cadre-row"><span class="jt">${esc(s.short || s.label)}</span><span class="jn">${nameChips([inspectorName(s.id)])}</span></div>`;
        });
      }
      h += `</div>${roster?.cadres ? `<p class="muted small">幹部名單儲存在班級雲端，調整後會同步到各功能。</p>` : ''}
        ${isTeacher() ? `<div class="actions"><button type="button" class="btn btn--primary wide" id="editCadres">✏️ 修改幹部名單</button></div>` : '<p class="muted small">只有導師可以修改幹部名單。</p>'}</details>`;
    }
    root.innerHTML = h + '<div id="workPickSections"></div>';
    if (indoorMap) {
      $('#indoorJobsMapHost').append(indoorMap);
      indoorMap.hidden = false;
      if (openFolds.has('indoor')) sizeMap('jobs');
    }
    App.renderWorkPick?.();
    $('#editRoster')?.addEventListener('click', openRosterEditor);
    $('#editCadres')?.addEventListener('click', openCadreEditor);
    root.querySelectorAll('.jobs-fold').forEach(d => d.addEventListener('toggle', () => {
      if (d.dataset.fold === 'indoor' && d.open) sizeMap('jobs');
    }));
    $('#outdoorLink')?.addEventListener('click', async e => {
      const url = $('#outdoorUrl').value.trim();
      if (!url) return toast('請貼上外掃區試算表的網址');
      e.target.disabled = true; e.target.textContent = '連結中…';
      try {
        const r = await api('setOutdoorSheet', { url });
        applyRoster(r.roster);
        renderJobs();
        toast(`✓ 已連結「${r.name}」，兩邊的工作分配會同步`);
      } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = '連結外掃區'; }
    });
  }

  // ── 外掃區圖表（直式）：原圖順時針轉 90 度 ──
  // 上＝南、下＝北、右＝西側（警衛室）、左＝東側（司令台）。沿走廊方向 1:1，走廊寬度放大 OV.k 倍方便手指點。
  // mode：'jobs'＝工作分配（名牌在走廊兩側，導師點名字換人）／'check'＝掃地檢查（只有走廊，點了才看負責人）
  const OV = { k: 2.1, wallE: 185, wallY: 375, dy: 40, H: 1230, W: 575, cardW: 130, rightX: 445, gapY: 10 };
  const ovRect = ([x, y, w, h]) => [OV.wallE + (OV.wallY - (y + h)) * OV.k, x - OV.dy, h * OV.k, w];
  const ovMid = r => [r[0] + r[2] / 2, r[1] + r[3] / 2];
  // 名牌：放在工作物件那一側（原圖上方＝西側＝右邊），高度對齊物件，重疊就往下推
  function outdoorCards() {
    const cards = [];
    D.outdoor.jobs.forEach(j => {
      const its = OUT_ITEMS.filter(it => it.job === j.id);
      const main = its.filter(it => !it.floor && !it.strip);
      const h = j.slots > 1 ? 92 : 58;
      const side = main.length ? (main[0].hit[1] + main[0].hit[3] / 2 < 330 ? 'W' : 'E') : 'E';
      const cy = main.length ? main.reduce((t, it) => t + ovMid(ovRect(it.hit))[1], 0) / main.length : (its[0].zone === 'S' ? 520 : 1100);
      cards.push({ job: j, its, side, y: cy - h / 2, h });
    });
    D.outdoor.inspectors.forEach(p => cards.push({ insp: p, its: [], side: p.zone === 'S' ? 'E' : 'W', y: p.zone === 'S' ? 20 : 590, h: 58 }));
    ['E', 'W'].forEach(sd => {
      let bottom = -Infinity;
      cards.filter(c => c.side === sd).sort((a, b) => a.y - b.y).forEach(c => { if (c.y < bottom + OV.gapY) c.y = bottom + OV.gapY; bottom = c.y + c.h; });
    });
    cards.forEach(c => { c.x = c.side === 'E' ? 0 : OV.rightX; c.w = OV.cardW; });
    return cards;
  }
  // 名牌下面的小字：這份工作確切負責哪些物件（例如「飲水機1、平台1、2」「玻璃1、2」）
  function jobWhat(its) {
    const short = n => n.replace('公佈欄', '').replace('水泥', '').replace('牆壁', '');
    const groups = [];
    its.forEach(it => { const n = short(it.name), g = groups.find(x => x.n === n); if (g) g.nos.push(it.no); else groups.push({ n, nos: [it.no] }); });
    return groups.map(g => g.n + g.nos.join('、')).join('、');
  }
  const seatCode = k => { const m = String(k || '').match(/^(\D*?)(\d+)/); return m ? m[1] + m[2] : String(k || ''); };   // 「料18陳慧潤」→「料18」
  function outdoorDiagram(O, mode = 'jobs') {
    const G = D.outdoor, check = mode === 'check';
    // 檢查時只看走廊（畫面比較大）；工作分配時連兩側名牌一起
    const vx = check ? 95 : 0, vw = check ? 375 : OV.W, H = OV.H;
    const reversed = !!ui.outdoorReversed, xSum = 2 * vx + vw;
    const landmark = (x, y, cls, label) =>
      `<text x="${x}" y="${y}" class="${cls}" text-anchor="middle"${reversed ? ` transform="rotate(180 ${x} ${y - 5})"` : ''}>${label}</text>`;
    const pct = (v, t) => (v / t * 100).toFixed(3) + '%';
    const R = (r, attrs) => { const [x, y, w, h] = ovRect(r); return `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h}" ${attrs}/>`; };
    let s = `<svg class="od-svg" viewBox="${vx} 0 ${vw} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><marker id="odArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M1 1 L8 5 L1 9" fill="none" stroke="#aab4bd" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
      <g${reversed ? ` transform="translate(${xSum} ${H}) rotate(180)"` : ''}>
      ${R([74, 287, 574, 85], 'fill="#f7dcdc" stroke="#333" stroke-width="1"')}${R([648, 287, 575, 85], 'fill="#daefe1" stroke="#333" stroke-width="1"')}
      ${R([74, 280, 1151, 7], 'fill="#8b5cf6"')}${R([74, 369, 1151, 6], 'fill="#8b5cf6"')}
      ${landmark(check ? 440 : 480, 1165, 'od-lm', '警衛室')}${landmark(140, 614, 'od-lm', '司令台')}
      ${landmark(check ? 110 : 150, 60, 'od-side', '東側')}${landmark(check ? 455 : 420, 60, 'od-side', '西側')}`;
    G.shapes.forEach(x => {
      const [rx, ry, rw, rh] = ovRect([x.x, x.y, x.w, x.h]);
      if (x.t === 'glass' || x.t === 'glass2') {
        s += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#bdbcc2" stroke="#6b6a72" stroke-width="1"/>`;
        for (let gy = ry + 14.5; gy < ry + rh - 2; gy += 14.5) s += `<line x1="${rx}" y1="${gy}" x2="${rx + rw}" y2="${gy}" stroke="#6b6a72" stroke-width="1"/>`;
        if (x.t === 'glass2') s += `<line x1="${rx + rw / 2}" y1="${ry}" x2="${rx + rw / 2}" y2="${ry + rh}" stroke="#6b6a72" stroke-width="1"/>`;
      } else if (x.t === 'fountain') {
        s += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#6ec3e0" stroke="#333" stroke-width="1"/><line x1="${rx}" y1="${ry + rh / 2}" x2="${rx + rw}" y2="${ry + rh / 2}" stroke="#333" stroke-width="1"/>`;
      } else if (x.t === 'sink') {
        s += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#2aa05a" stroke="#333" stroke-width="1"/>`;
      }
    });
    s += `<line x1="${OV.wallE}" y1="608" x2="${OV.wallE + 95 * OV.k}" y2="608" stroke="rgba(0,0,0,.3)" stroke-width="2" stroke-dasharray="8 6"/>`;
    const cards = check ? [] : outdoorCards();
    // 箭頭：名牌 → 物件，每個物件一條直線（不再共用垂直主幹，線就不會疊在一起）
    // 物件在走廊另一側：不拉長線橫跨走廊，改在那一側放一個小名牌（tags），用短箭頭指過去
    const tags = [], plans = [];
    // 每個名牌的箭頭用自己的顏色（名牌左邊也有同色色條）：線交叉時也看得出是誰的
    // 同一側由上到下依序配色（相鄰的顏色對比要夠大）：藍、橘、綠、紫、黃、青、粉紅
    const PAL = ['#1c7ed6', '#e8590c', '#2f9e44', '#ae3ec9', '#f59f00', '#15aabf', '#d6336c', '#82c91e', '#795548'];
    ['S', 'N'].forEach(z => cards.filter(c => c.job && c.job.zone === z).sort((a, b) => a.y - b.y).forEach((c, i) => { c.color = PAL[i % PAL.length]; }));
    s += `<defs>${PAL.map((col, k) => `<marker id="odA${k}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M1 1 L8 5 L1 9" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></marker>`).join('')}</defs>`;
    let curColor = '#aab4bd';
    const arrow = (x1, y1, x2, y2) => path([[x1, y1], [x2, y2]]);
    // 折線箭頭（先直直穿過別人名牌的下面，再轉彎指過去）
    const path = pts => { const k = PAL.indexOf(curColor); return `<polyline points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${curColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" data-od-arrow marker-end="url(#${k < 0 ? 'odArrow' : 'odA' + k})"/>`; };
    // 箭頭要碰到物件上的字（字在物件正中間；直寫的字約 ±22 高，橫寫的字依字數算寬度）
    const FS = 18.4;
    const labelOf = it => {
      const r = ovRect(it.hit), v = r[3] > r[2] * 1.2, n = it.floor ? `${it.title}`.replace(/\s/g, '').length + 1 : it.strip ? `${it.name}${it.no}`.length : `${it.name.replace('公佈欄', '')}${it.no}`.length;
      const [lx, ly] = ovMid(r);
      if (it.floor) return v ? { lx, ly, hw: FS * 0.6 + 14, hh: Math.min(r[3] / 2 - 4, n * FS * 0.55) } : { lx, ly, hw: n * FS * 0.55 + 14, hh: FS * 0.6 };   // 地板：虛線膠囊
      return v ? { lx, ly, hw: FS * 0.55, hh: Math.min(r[3] / 2 - 4, n * FS * 0.5) } : { lx, ly, hw: n * FS * 0.5, hh: FS * 0.45 };
    };
    // 從 fromX 那一側指向字：x 停在字的邊緣外面一點，y 盡量對齊 wantY（但要在字的範圍內）
    const labelTip = (it, fromX, wantY) => {
      const L = labelOf(it), left = fromX < L.lx;
      return [L.lx + (left ? -1 : 1) * (L.hw - 1), Math.max(L.ly - L.hh + 4, Math.min(L.ly + L.hh - 4, wantY))];
    };
    const sideOf = it => (it.hit[1] + it.hit[3] / 2 < 330 ? 'W' : 'E');   // 原圖上方＝西側
    const corE = OV.wallE, corW = OV.wallE + 95 * OV.k;                     // 走廊的東、西兩側邊線
    // 同一側的物件（不含地板、水泥平台），用來判斷線會不會穿過別人的工作
    const wallItems = side => cards.filter(c => c.job).flatMap(c => c.its.filter(it => !it.floor && !it.strip && sideOf(it) === side).map(it => ({ c, y: ovMid(ovRect(it.hit))[1] })));
    void wallItems;
    cards.forEach(c => c.its.forEach(it => {
      curColor = c.color || '#aab4bd';
      const r = ovRect(it.hit), E = c.side === 'E', my = ovMid(r)[1];
      if (it.floor) {                                                       // 地板：指到走廊中間「牆壁地板掃拖」的字
        const cy = c.y + c.h / 2, fx = E ? c.x + c.w : c.x, L = labelOf(it);
        if (cy > L.ly - L.hh + 6 && cy < L.ly + L.hh - 6) { s += arrow(fx, cy, ...labelTip(it, fx, cy)); return; }
        // 名牌不在字的高度：先水平走進走廊（避開牆邊的玻璃、洗手槽），再轉彎直直指到字的一端
        const walls = OUT_ITEMS.filter(o => !o.floor && !o.strip).map(o => ovRect(o.hit)).filter(q => q[0] < Math.max(fx, L.lx) && q[0] + q[2] > Math.min(fx, L.lx));
        const above = L.ly < cy, ys = [];
        for (let y = above ? c.y + 10 : c.y + c.h - 10; above ? y <= c.y + c.h - 10 : y >= c.y + 10; y += above ? 4 : -4) ys.push(y);
        const y0 = ys.find(y => !walls.some(q => y > q[1] - 6 && y < q[1] + q[3] + 6)) ?? cy;
        s += path([[fx, y0], [L.lx, y0], [L.lx, above ? L.ly + L.hh - 1 : L.ly - L.hh + 1]]);
        return;
      }
      if (sideOf(it) !== c.side) { tags.push({ c, it, side: sideOf(it), y: my, r }); return; }
      const ex = E ? c.x + c.w : c.x, L = labelOf(it);
      const down = L.ly > c.y + c.h, up = L.ly < c.y;
      // 名牌和字之間，同一側有別人的名牌（可以從那張名牌的下面穿過去）
      const block = (down || up) ? cards.filter(o => o !== c && o.side === c.side && (down ? o.y < L.ly && o.y + o.h > c.y + c.h : o.y + o.h > L.ly && o.y < c.y)) : [];
      const ey = Math.max(c.y + 10, Math.min(c.y + c.h - 10, L.ly));         // 從名牌上最接近字的高度出發
      plans.push({ c, it, E, down, block, color: curColor, seg: [[ex, ey], labelTip(it, ex, ey)], dy: Math.abs(L.ly - ey) });
    }));
    // 直線會和別人的箭頭交叉時：走比較遠的那一條改成「直直穿過中間那張名牌的下面，出來再轉彎指到字」
    const cross = (a, b) => {
      const [[x1, y1], [x2, y2]] = a, [[x3, y3], [x4, y4]] = b;
      const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (!d) return false;
      const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
      return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
    };
    plans.forEach(p => {
      if (!p.block.length) return;
      const hit = plans.some(q => q.c !== p.c && !q.route && cross(p.seg, q.seg) && (!q.block.length || q.dy <= p.dy));
      if (!hit) return;
      const c = p.c, vx = p.E ? c.x + c.w - 14 : c.x + 14;
      const turn = p.down ? Math.max(...p.block.map(o => o.y + o.h)) + 10 : Math.min(...p.block.map(o => o.y)) - 10;
      p.route = [[vx, p.down ? c.y + c.h : c.y], [vx, turn], labelTip(p.it, vx, turn)];
    });
    plans.forEach(p => { curColor = p.color; s += path(p.route || p.seg); });
    // 另一側的小名牌：放在名牌欄和走廊之間的空隙，高度對齊物件
    tags.forEach(t => {
      const E = t.side === 'E';
      t.h = 24;
      if (t.it.strip) {
        // 水泥平台（長條）：小名牌直接貼在長條的上段（避開中間的「水泥平台N」字），不用箭頭
        t.x = t.r[0] + 2; t.w = t.r[2] - 4; t.y = t.r[1] + 60;
        return;
      }
      t.x = E ? OV.cardW + 4 : corW + 8; t.w = E ? corE - OV.cardW - 12 : OV.rightX - corW - 12;
      const itemY = t.y;
      // 這個空隙也是水泥平台的位置：小名牌要避開中間直寫的「水泥平台N」字
      const strip = OUT_ITEMS.find(x => x.strip && sideOf(x) === t.side && x.zone === t.it.zone);
      if (strip) {
        const sr = ovRect(strip.hit), sc = sr[1] + sr[3] / 2, LBL = 66;
        if (Math.abs(itemY - sc) < LBL + t.h / 2) t.y = sc + (itemY >= sc ? 1 : -1) * (LBL + t.h / 2 + 4);
      }
      t.y = t.y - t.h / 2;
      curColor = t.c.color || '#aab4bd';
      const fx = E ? t.x + t.w : t.x;
      s += arrow(fx, t.y + t.h / 2, ...labelTip(t.it, fx, itemY));
    });
    s += `</g><text x="285" y="22" class="od-dir od-dir-flip" data-outdoor-flip role="button" tabindex="0" aria-label="顛倒外掃區地圖" text-anchor="middle">▲ ${reversed ? '朝向警衛室' : '朝向國中部'}</text><text x="285" y="1222" class="od-dir od-dir-flip" data-outdoor-flip role="button" tabindex="0" aria-label="顛倒外掃區地圖" text-anchor="middle">▼ ${reversed ? '朝向國中部' : '朝向警衛室'}</text></svg>`;
    const edit = !check && canRoster();
    const nameBtn = (key, name, sub) => `<button type="button" class="od-nm${name ? '' : ' empty'}${name && name === settings.me ? ' me' : ''}"${edit ? ` data-od="${key}"` : ' tabindex="-1"'}><b>${name && onCleaningLeave(name) ? `<span class="od-leave-pause" title="${esc(name + '：' + onCleaningLeave(name).join('、'))}">⏸︎</span>` : esc(name || '未設定')}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
    const box = ([x, y, w, h]) => {
      if (reversed) { x = xSum - x - w; y = H - y - h; }
      return `left:${pct(x - vx, vw)};top:${pct(y, H)};width:${pct(w, vw)};height:${pct(h, H)}`;
    };
    let c = '';
    OUT_ITEMS.forEach(it => {
      const r = ovRect(it.hit);
      const lbl = it.floor ? `🧹 ${it.title}` : it.strip ? `${it.name}${it.no}` : `${it.name.replace('公佈欄', '')}${it.no}`;
      if (check) {
        c += `<button type="button" class="it oit${it.floor ? ' ofloor' : ''}${it.strip ? ' ostrip' : ''}" data-id="${it.id}" aria-label="${esc(it.full)}" style="${box(r)}">`
          + `<span class="olbl${r[3] > r[2] * 1.2 ? ' v' : ''}">${esc(lbl)}</span><span class="badge"></span><span class="mk"></span></button>`;
      } else {
        // 工作分配：只顯示名字（不能點）
        c += `<div class="it oit ro${it.floor ? ' ofloor' : ''}${it.strip ? ' ostrip' : ''}" style="${box(r)}"><span class="olbl${r[3] > r[2] * 1.2 ? ' v' : ''}">${esc(lbl)}</span></div>`;
      }
    });
    // 另一側的小名牌（例如「料18」）
    tags.forEach(t => {
      const names = (O.jobs[t.c.job.id] || []).filter(Boolean).map(seatCode);
      c += `<div class="od-tag zone-${t.c.job.zone}" style="${box([t.x, t.y, t.w, t.h])};border-color:${t.c.color || '#aab4bd'}" title="${esc(outdoorTitle(t.c.job.id))}">${esc(names.join('、') || '未設定')}</div>`;
    });
    cards.forEach(cd => {
      const r = [cd.x, cd.y, cd.w, cd.h];
      if (cd.insp) {
        c += `<div class="od-card zone-${cd.insp.zone} sup" style="${box(r)}"><span class="od-role">${esc(cd.insp.label)}</span>${nameBtn(cd.insp.id, O.inspectors[cd.insp.id], '')}</div>`;
        return;
      }
      const j = cd.job, names = O.jobs[j.id] || [];
      c += `<div class="od-card zone-${j.zone}${j.slots > 1 ? ' two' : ''}" style="${box(r)};--jc:${cd.color}" title="${esc(outdoorTitle(j.id))}">`;
      const what = jobWhat(cd.its) || j.short;
      for (let i = 0; i < j.slots; i++) c += nameBtn(`${j.id}:${i}`, names[i], i === j.slots - 1 ? what : '');
      c += `</div>`;
    });
    return `<div class="od-wrap" data-outdoor-map="${mode}">${check ? '' : `<div class="od-toolbar"><button type="button" class="btn" data-outdoor-flip aria-pressed="${reversed}">顛倒</button></div>`}<div class="od${edit ? ' editable' : ''}${check ? ' checking' : ''}" style="aspect-ratio:${vw}/${H}">${s}${c}</div></div>`;
  }
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-outdoor-flip]');
    if (!button || !roster?.outdoor) return;
    flipOutdoorMaps();
    document.querySelector('[data-outdoor-flip]')?.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', e => {
    if ((e.key==='Enter' || e.key===' ') && e.target.matches('[data-outdoor-flip]')) {
      e.preventDefault();
      flipOutdoorMaps();
    }
  });
  function flipOutdoorMaps() {
    if (!roster?.outdoor) return;
    ui.outdoorReversed = !ui.outdoorReversed;
    saveUi();
    document.querySelectorAll('[data-outdoor-map]').forEach(map => {
      map.outerHTML = outdoorDiagram(roster.outdoor, map.dataset.outdoorMap);
    });
    if (ui.area === 'out') {
      $('#cleanFlip').setAttribute('aria-pressed', ui.outdoorReversed);
      refresh();
    }
  }
  $('#jobsList').addEventListener('click', e => {
    const b = e.target.closest('[data-od]');
    if (b && canRoster()) openOutdoorSlot(b.dataset.od);
  });

  // 名單中已經有工作的人（室內＋外掃，含環保股長），選人時自動排除
  function assignedNames() {
    const O = roster?.outdoor;
    return new Set([
      ...D.jobs.filter(j => !j.fixed).flatMap(j => roster?.jobs?.[j.id] || []),
      ...D.inspectorSlots.map(s => inspectorName(s.id)),
      ...(O ? Object.values(O.jobs).flat() : []),
      ...(O ? Object.values(O.inspectors) : []),
    ].filter(Boolean));
  }
  function rosterPayload(outdoor) {
    const r = { jobs: {}, inspectors: {}, labels: {} };
    D.jobs.forEach(j => { if (!j.fixed) { r.labels[j.id] = j.title; r.jobs[j.id] = [...(roster?.jobs?.[j.id] || [])]; } });
    r.labels.CLASS = '班級';
    r.jobs.CLASS = [className() || studentList?.className || ''];
    ALL_SLOTS.forEach(s => { r.labels[s.id] = s.label; r.inspectors[s.id] = inspectorName(s.id); });
    if (outdoor) r.outdoor = outdoor;
    return r;
  }
  async function saveRosterChanges(r) {
    try { return await api('saveRoster',{roster:r}); }
    catch(error) {
      if(!isTeacher() || !/工作選填狀態仍為開放|工作選填進行中/.test(error.message))throw error;
      const state=await api('classControl',{command:{act:'jobs'}});
      if(!state.open)return api('saveRoster',{roster:r});
      const missing=(state.order||[]).filter(k=>!state.picks?.[k]);
      if(!await ask(`系統仍保留一輪未完成的工作選填，尚有 ${missing.length} 人未選。停止這輪選填並儲存你修改的負責人員？已選名單與原工作分配會先備份保留。`,'停止選填並儲存',true))throw new Error('尚未儲存，原名單未變更');
      return api('saveRoster',{roster:r,stopWorkPick:true,workSession:state.session});
    }
  }
  async function openOutdoorSlot(key) {
    if (!students().length) { try { await loadStudents(); } catch (e) { return toast('無法讀取名單：' + e.message); } }
    const O = roster.outdoor;
    const [id, i] = key.split(':');
    const isInsp = i == null;
    const cur = isInsp ? O.inspectors[id] || '' : (O.jobs[id] || [])[+i] || '';
    const title = isInsp ? D.outdoor.inspectors.find(p => p.id === id).label : outdoorTitle(id);
    const taken = assignedNames();
    let h = sheetHead(esc(title), '外掃區工作分配');
    h += `<div class="field"><label for="odSel">負責同學</label><select id="odSel"><option value="">— 未設定 —</option>`;
    students().forEach(n => { if (n === cur || !taken.has(n)) h += `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`; });
    h += `</select><p class="muted small">已經有室內或外掃工作的同學不會出現在選單裡。</p></div>
      <div class="actions"><button type="button" class="btn btn--primary wide" data-act="odSave">儲存（外掃 App 也會同步）</button></div>`;
    openSheet({ kind: 'odslot', id, i }, h);
  }
  sheetHandlers.odslot = async (act, b) => {
    if (act !== 'odSave') return;
    const { id, i } = sheetMode;
    const O = JSON.parse(JSON.stringify(roster.outdoor));
    const v = $('#odSel').value;
    if (i == null) O.inspectors[id] = v;
    else {
      const j = D.outdoor.jobs.find(x => x.id === id);
      const arr = Array.from({ length: j.slots }, (_, k) => (O.jobs[id] || [])[k] || '');
      arr[+i] = v;
      O.jobs[id] = arr;
    }
    // 新增的列才需要工作名稱；已經存在的列會保留外掃 App 原本的名稱
    O.labels = Object.fromEntries([...D.outdoor.jobs.map(j => [j.id, outdoorTitle(j.id)]), ...D.outdoor.inspectors.map(p => [p.id, O.labels?.[p.id] || p.label])]);
    b.disabled = true; b.textContent = '儲存中…';
    try {
      const res = await saveRosterChanges(rosterPayload({ jobs: O.jobs, inspectors: O.inspectors, labels: O.labels }));
      applyRoster(res.roster);
      renderJobs();
      closeSheet();
      toast('✓ 已儲存，外掃 App 會同步更新');
    } catch (e) { toast('儲存失敗：' + e.message); b.disabled = false; b.textContent = '儲存（外掃 App 也會同步）'; }
  };

  // ── 幹部名單（試算表模式）：一列一個「職位＋同學」，存回「學生/幹部名單」的職位欄 ──
  const CADRE_ORDER = ['班長', '副班長', '風紀', '衛生', '學藝', '總務', '資訊', '節能', '體育'];
  async function openSheetCadreEditor() {
    if (!students().length) { try { await loadStudents(); } catch (e) { return toast('無法讀取名單：' + e.message); } }
    const pairs = [];
    Object.entries(roster.cadres || {}).forEach(([k, roles]) => roles.forEach(r => pairs.push([r, k])));
    const rank = r => { const i = CADRE_ORDER.findIndex(x => r.startsWith(x)); return i < 0 ? 100 : i; };
    pairs.sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const roleList = [...new Set([...CADRE_ORDER, ...pairs.map(p => p[0])])];
    let h = sheetHead('🎖 修改幹部名單', '一列一個職位；同一人可以兼好幾個職位');
    h += `<datalist id="cadreRoles">${roleList.map(r => `<option value="${esc(r)}">`).join('')}</datalist><div id="cadreRows">${pairs.map(p => cadreRowHtml(p[0], p[1])).join('')}</div>
      <div class="actions"><button type="button" class="btn wide" data-act="cadreAdd">＋ 新增一列</button></div>
      <p class="muted small">儲存後會更新班級幹部職位，其他個人資料不受影響。</p>
      <div class="save-bar"><button type="button" class="btn btn--primary" data-act="cadreSave">儲存</button></div>`;
    openSheet({ kind: 'sheetCadres' }, h);
  }
  const cadreRowHtml = (role = '', k = '') => `<div class="cadre-edit"><input type="text" list="cadreRoles" value="${esc(role)}" placeholder="職位" maxlength="12" aria-label="職位">
    <select aria-label="同學"><option value="">— 同學 —</option>${students().map(s => `<option value="${esc(s)}"${s === k ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <button type="button" class="btn" data-act="cadreDel" aria-label="刪除這一列">✕</button></div>`;
  sheetHandlers.sheetCadres = async (act, b) => {
    if (act === 'cadreAdd') { $('#cadreRows').insertAdjacentHTML('beforeend', cadreRowHtml()); $('#cadreRows').lastElementChild.querySelector('input').focus(); return; }
    if (act === 'cadreDel') { b.closest('.cadre-edit').remove(); return; }
    if (act !== 'cadreSave') return;
    const pairs = [...document.querySelectorAll('#cadreRows .cadre-edit')].map(r => [r.querySelector('select').value, r.querySelector('input').value.trim()]).filter(p => p[0] && p[1]);
    if (!await ask(`儲存幹部名單（共 ${pairs.length} 個職位）？\n會儲存到班級雲端。`, '儲存')) return;
    b.disabled = true; b.textContent = '儲存中…';
    try {
      const r = await api('saveCadres', { pairs });
      applyRoster(r.roster); renderJobs(); closeSheet();
      toast('✓ 幹部名單已更新');
    } catch (err) { toast('儲存失敗：' + err.message); b.disabled = false; b.textContent = '儲存'; }
  };

  // ── 幹部名單編輯（同一人可以兼任）──
  async function openCadreEditor() {
    if (!isTeacher()) return;
    if (cadresFromSheet()) return openSheetCadreEditor();
    if (!students().length) {
      openSheet({ kind: 'cadres' }, sheetHead('修改幹部名單') + '<p class="muted">讀取學生名單中…</p>');
      try { await loadStudents(); } catch (e) { sheetBody.innerHTML = sheetHead('修改幹部名單') + `<p class="lock-msg">無法讀取名單：${esc(e.message)}</p>`; return; }
    }
    const byCode = Object.fromEntries(students().map(k => [(k.match(/^(\D*?)(\d+)/) || []).slice(1).map((x, i) => (i ? pad2(+x) : x)).join(''), k]));
    const anySet = ALL_SLOTS.some(s => inspectorName(s.id));
    let h = sheetHead('修改幹部名單', anySet ? '' : '還沒有設定過，先帶入預設名單');
    h += `<div class="rs-selects two">`;
    ALL_SLOTS.forEach(s => {
      const cur = inspectorName(s.id) || (!anySet && s.def ? byCode[s.def] || '' : '');
      h += `<label class="rs-cadre"><span class="rs-label">${esc(s.short || s.label)}</span><select data-cadre="${s.id}"><option value="">— 沒有 —</option>${students().map(n => `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    });
    h += `</div><div class="actions"><button type="button" class="btn wide" data-act="cadreDefault">↺ 恢復預設幹部名單</button></div>`;
    h += `<div class="save-bar"><button type="button" class="btn btn--primary" data-act="cadreSave">${TEST ? '儲存（測試模式只存在這台裝置）' : '儲存到雲端'}</button></div>`;
    openSheet({ kind: 'cadres', byCode }, h);
  }
  sheetHandlers.cadres = async (act, b) => {
    if (act === 'cadreDefault') {
      const { byCode } = sheetMode;
      ALL_SLOTS.forEach(s => { const el = sheetBody.querySelector(`[data-cadre="${s.id}"]`); if (el) el.value = (s.def && byCode[s.def]) || ''; });
      return toast('已帶入預設名單，記得按「儲存到雲端」');
    }
    if (act !== 'cadreSave') return;
    const r = { jobs: {}, inspectors: {}, labels: {} };
    D.jobs.forEach(j => { if (!j.fixed) { r.labels[j.id] = j.title; r.jobs[j.id] = [...(roster?.jobs?.[j.id] || [])]; } });
    r.labels.CLASS = '班級';
    r.jobs.CLASS = [className() || studentList?.className || ''];
    ALL_SLOTS.forEach(s => { r.labels[s.id] = s.label; r.inspectors[s.id] = sheetBody.querySelector(`[data-cadre="${s.id}"]`)?.value || ''; });
    b.disabled = true; b.textContent = '儲存中…';
    try {
      const res = await saveRosterChanges(r);
      applyRoster(res.roster);
      renderMap('clean'); renderJobs();
      toast('✓ 幹部名單已儲存');
      closeSheet();
    } catch (e) {
      toast('儲存失敗：' + e.message);
      b.disabled = false; b.textContent = '儲存到雲端';
    }
  };
  function nameChips(names, fixed) {
    const list = names.filter(Boolean);
    if (!list.length) return `<span class="nm empty">未設定</span>`;
    return list.map(n => `<span class="nm${fixed ? ' fixed' : ''}${n === settings.me ? ' me' : ''}">${esc(n)}</span>`).join('');
  }
  $('#jobsList').addEventListener('click', e => {
    const c = e.target.closest('[data-job]');
    if (!c) return;
    const ids = jobItems(c.dataset.job).map(it => it.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => flashItems(ids, 'jobs'), 250);
  });
  function onJobsMapClick(e) {
    const o = e.target.closest('[data-id]');
    if (!o) return;
    const it = itemById[o.dataset.id], j = jobById[it.job];
    const same = jobItems(it.job).filter(x => x !== it).map(x => x.full);
    let h = sheetHead(esc(it.full), '工作分配');
    h += `<div class="job-card big"><div class="jt">${esc(j.title)}</div><div class="jn">${nameChips(jobOwners(it.job), j.fixed)}</div></div>`;
    if (same.length) h += `<p class="muted small">同一個工作還包括：${esc(same.join('、'))}</p>`;
    openSheet({ kind: 'jobinfo' }, h);
  }

  // ── 設定 ──
  function openSettings() {
    let h = sheetHead('設定', `使用人：${esc(isStudent() ? settings.me : settings.inspector || '未選擇')}`);
    if (isStaff()) {
      if (TEST) h += `<div class="actions"><button type="button" class="btn wide" data-act="who">👤 切換使用人（測試模式）</button></div>`;
      h += `<h3>本次掃地檢查紀錄</h3><p class="muted small" style="margin:0">${state.startedAt
        ? `開始於 ${fmtDateW(new Date(state.startedAt))} ${fmtTime(new Date(state.startedAt))}，將於 ${Math.round(RESET_MS / 3600e3)} 小時後自動清空。`
        : '尚未開始。第一次標記時開始計時。'}<br>等待寫入試算表：${queue.length} 筆</p>`;
      h += `<div class="actions"><button type="button" class="btn btn--danger wide" data-act="reset">立即清空本次紀錄</button></div>`;
    }
    h += `<h3>登入</h3><p class="muted small" style="margin:0">${usesSid() ? '借別人的手機登入時，用完請一定要登出。登入後 30 天內不用再輸入身分證字號。' : '這支手機已記住密碼。借別人用或換手機時可以登出。'}</p>`;
    h += `<div class="actions"><button type="button" class="btn wide" data-act="lock">🔒 登出</button></div>`;
    // 導師：任課老師登入碼（存在雲端的設定裡，重新貼上 Code.gs 也不會不見）
    if (isTeacher()) {
      h += '<h3>暫停參與班務</h3><p class="muted small">暫停後會從班務名單排除，原有紀錄可保留。你可隨時恢復。</p><div id="ignoredStudents">讀取中…</div>';
      h += `<h3>任課老師登入碼</h3><p class="muted small" style="margin:0">任課老師要輸入這組碼才能登入（只能抽籤、看座位表）。留空＝不用碼，任何人都能進入。</p>
        <div class="guest-code"><input type="text" id="guestCode" maxlength="30" autocomplete="off" placeholder="讀取中…" disabled>
        <button type="button" class="btn btn--primary" data-act="guestCode" disabled>儲存</button></div>`;
    }
    h += `<h3>雲端同步</h3><p class="muted small" style="margin:0">${esc(syncText())}</p>`;
    if (isStaff() && !TEST) h += `<div class="actions"><button type="button" class="btn wide" data-act="syncNow">🔄 立即同步</button></div>`;
    if (isStaff()) {
      h += `<details class="field"><summary class="muted small">進階：雲端網址</summary>
        <input type="url" id="setUrl" value="${esc(settings.gasUrl)}" autocomplete="off" style="margin-top:8px">
        <div class="actions"><button type="button" class="btn wide" data-act="ping">🔌 測試雲端連線</button></div>
        <p id="pingResult" class="muted small"></p></details>`;
    }
    openSheet({ kind: 'settings' }, h);
    if (isTeacher()) {
      loadIgnoredStudents();
      api('getGuestCode').then(r => {
        const i = $('#guestCode');
        if (!i) return;
        i.value = r.code || ''; i.placeholder = '（沒有設定：任何人都能進入）'; i.disabled = false;
        $('[data-act="guestCode"]').disabled = false;
      }).catch(e => { const i = $('#guestCode'); if (i) i.placeholder = '讀不到：' + e.message; });
    }
  }
  async function loadIgnoredStudents() {
    const root = $('#ignoredStudents');
    if (!root) return;
    try {
      const result = await api('classControl', {command:{act:'ignoredStudents'}});
      if (!root.isConnected) return;
      const ignored = new Set(result.ignored || []);
      root.innerHTML = `<label>選擇學生<select id="ignoredStudentKey"><option value="">請選擇</option>${result.students.filter(key => !ignored.has(key)).map(key => `<option value="${esc(key)}">${esc(key)}</option>`).join('')}</select></label>
        <button class="btn" data-act="ignoreStudent">暫停參與</button>
        ${[...ignored].map(key => `<p>${esc(key)} <button class="btn" data-act="restoreStudent" data-key="${esc(key)}">恢復參與</button></p>`).join('')}`;
    } catch (error) { root.textContent = error.message; }
  }
  $('#settingsBtn').addEventListener('click', openSettings);
  sheetHandlers.settings = async (act, b) => {
    if (act === 'ignoreStudent' || act === 'restoreStudent') {
      const ignored = act === 'ignoreStudent', key = ignored ? $('#ignoredStudentKey').value : b.dataset.key;
      if (!key) return toast('請選擇學生');
      if (!await ask(`${ignored ? '暫停' : '恢復'} ${key} 參與班務？`, '確認')) return;
      b.disabled = true;
      try {
        await api('classControl', {command:{act:'setIgnoredStudent', key, ignored}});
        await Promise.all([loadIgnoredStudents(),loadStudents(),syncRoster()]);
        showTab(ui.tab);
      } catch (error) { toast(error.message); }
      finally { b.disabled = false; }
      return;
    }
    if (act === 'syncNow') { flush(); retryPhotos(); toast(syncText()); return; }
    if (act === 'guestCode') {
      const code = $('#guestCode').value.trim();
      if (!code && !await ask('登入碼留空，任何拿到網址的人都能用「任課老師」進入，看到全班的照片。\n確定要留空嗎？', '留空', true)) return;
      b.disabled = true;
      try { const r = await api('setGuestCode', { code }); $('#guestCode').value = r.code; toast(r.code ? '✓ 已儲存任課老師登入碼' : '已取消登入碼'); } catch (err) { toast(err.message); }
      b.disabled = false;
      return;
    }
    if (act === 'ping') {
      settings.gasUrl = $('#setUrl').value.trim() || CFG.gasUrl || '';
      saveSettings();
      const out = $('#pingResult');
      out.textContent = '連線中…';
      try {
        const r = await api('ping');
        out.innerHTML = r.sheetUrl ? `✓ 連線成功：<a href="${esc(r.sheetUrl)}" target="_blank" rel="noopener">${esc(r.sheetName)}</a>` : `✓ ${esc(r.sheetName)}`;
        flush(); retryPhotos();
      } catch (e) { out.textContent = '✕ ' + e.message; }
      updateSync();
    } else if (act === 'roster') {
      openRosterEditor();
    } else if (act === 'who') {
      openWho();
    } else if (act === 'lock') {
      logout();
    } else if (act === 'reset') {
      const pendingPhotos = UNITS.reduce((n, it) => n + (state.records[it.id]?.photos || []).filter(p => p.st !== 'done').length, 0);
      const warn = pendingPhotos ? `\n\n⚠ 還有 ${pendingPhotos} 張照片沒有上傳到雲端，清空後會遺失。` : '';
      if (await ask('確定要清空本次所有紀錄嗎？（已寫入試算表的資料不受影響）' + warn, '清空', true)) resetSession(false);
    }
  };
  function logout() {
    settings.token = ''; settings.inspector = ''; settings.role = ''; settings.sid = ''; settings.me = '';
    saveSettings();
    location.reload();
  }

  // ── 切換使用人 ──
  const whoOptions = cur => userList().map(o => `<option value="${esc(o.value)}"${o.value === cur ? ' selected' : ''}>${esc(o.text)}</option>`).join('');
  function openWho() {
    let h = sheetHead('使用人是誰？');
    h += `<select id="whoSheetSel" aria-label="使用人">${whoOptions(settings.inspector)}</select>`;
    h += `<div class="actions"><button type="button" class="btn btn--primary wide" data-act="whoOk">確定</button></div>`;
    openSheet({ kind: 'who' }, h);
  }
  sheetHandlers.who = act => {
    if (act !== 'whoOk') return;
    setUser($('#whoSheetSel').value);
    closeSheet();
    toast('使用人：' + settings.inspector);
    location.reload(); // 權限（導師／股長）不同，重新整理最單純
  };
  // 只有測試模式可以直接選使用人；正式使用時幹部要用自己的身分證字號登入
  function setUser(name) {
    if(TEST&&name==='__guest__'){Object.assign(settings,{role:'guest',sid:'test',me:'',token:'',inspector:'任課老師'});ui.tab='seats';ui.view='teacher';saveSettings();saveUi();return;}
    if (SIM && name !== D.teacherLabel) { Object.assign(settings, {role:'student',token:'',inspector:'',me:name,sid:'test'}); saveSettings(); return; }
    if (name === D.teacherLabel) Object.assign(settings, { role: 'staff', inspector: name, me: '', sid: '' });
    else {
      const cadre = userList().some(u => u.value === name);
      Object.assign(settings, { role: cadre ? 'cadre' : 'student', token: '', inspector: cadre ? name : '', me: name, sid: 'test' });
      if (!cadre) { ui.tab = 'seats'; saveUi(); }
    }
    saveSettings();
  }
  $('#userChip').addEventListener('click', () => (TEST && isStaff() ? openWho() : openSettings()));

  // ── 學生名單（雲端硬碟裡的名單試算表）──
  let studentList = store.get(LS.students, null); // { source, className, students }
  let studentsLoading = null;
  function loadStudents() {
    return studentsLoading ||= api('getStudents').then(r => {
      const next = { source: r.source, className: r.className || '', students: r.students };
      const changed = JSON.stringify(next) !== JSON.stringify(studentList);
      studentList = next;
      store.set(LS.students, studentList);
      if (changed) App.emit('students');
      return changed;
    }).finally(() => { studentsLoading = null; });
  }
  const students = () => studentList?.students || [];

  // ── 修改負責人員：下拉選單，已選的人會從其他選單中剔除 ──
  let rosterClass = '';
  const rosterHead = extra => sheetHead('修改負責人員', extra || '');
  async function openRosterEditor() {
    if (!canRoster()) return toast('只有導師、班長、副班長、環保股長可以修改負責人員');
    if (studentList) {
      renderRosterEditor();
      loadStudents().then(changed => {
        if (!changed || sheetMode?.kind !== 'roster') return;
        renderRosterOptions();
        const eb = sheetBody.querySelector('.eyebrow');
        if (eb) eb.textContent = `名單來源：${studentList.source}（${students().length} 人）`;
        toast('學生名單已更新');
      }).catch(() => { /* 用手機上的名單即可 */ });
      return;
    }
    openSheet({ kind: 'roster' }, rosterHead() + `<p class="muted">正在讀取班級學生名單，請稍候…</p>`);
    try {
      await loadStudents();
    } catch (e) {
      if (sheetMode?.kind === 'roster') sheetBody.innerHTML = rosterHead() + `<p class="lock-msg">無法讀取名單：${esc(e.message)}</p>`;
      return;
    }
    if (sheetMode?.kind === 'roster') renderRosterEditor();
  }
  const rosterSelect = (key, val, grp = 'job') => `<select data-rs="${key}" data-grp="${grp}" data-val="${esc(val || '')}" aria-label="選擇同學"></select>`;
  function renderRosterEditor() {
    rosterClass = studentList.className || String(studentList.source).replace(/名單.*$/, '').trim();
    if (sheetMode?.kind !== 'roster') openSheet({ kind: 'roster' }, '');
    const jobFields = (area, job, names, title) => {
      const key = area + ':' + job.id;
      const cap = roster?.workCaps?.[key] ?? job.slots;
      const count = Math.max(cap, names.length);
      const prefix = (area === 'out' ? 'out|' : '') + job.id;
      return `<div class="rs-row" data-rs-job="${prefix}"><div class="rs-label">${esc(title)}</div>
        ${isTeacher() ? `<label class="rs-cap">所需人數 <input type="number" min="0" max="44" step="1" value="${cap}" data-rs-cap="${key}" data-name="${esc(title)}"></label>` : ''}
        <div class="rs-selects two">${Array.from({length:count},(_,i)=>rosterSelect(`${prefix}:${i}`,names[i])).join('')}</div></div>`;
    };
    let h = rosterHead(`名單來源：${esc(studentList.source)}（${students().length} 人）`);
    h += `<p class="muted small" style="margin:0">選「未指派」可卸下同學。選擇已有工作的同學時，會將他移到這個欄位。</p>`;
    h += `<section class="rs-area"><h3>🏫 內掃區</h3>`;
    if(cadresFromSheet())h+=`<div class="rs-row"><div class="rs-label">環保股長</div><div>${esc(inspectorName('I1')||'尚未設定')}<small class="muted">（依幹部名單）</small></div></div>`;
    if (!cadresFromSheet() && isTeacher()) h += `<h4>檢查人員</h4>`;
    if (!cadresFromSheet() && isTeacher()) D.inspectorSlots.forEach(s => {
      h += `<div class="rs-row"><div class="rs-label">${esc(s.label)}</div><div class="rs-selects">${rosterSelect(s.id, inspectorName(s.id))}</div></div>`;
    });
    D.jobGroups.forEach(g => {
      h += `<h3>${esc(g.label)}</h3>`;
      g.jobs.forEach(id => {
        const j = jobById[id];
        const cur = roster?.jobs?.[id] || [];
        if (j.fixed) h += `<div class="rs-row"><div class="rs-label">${esc(j.title)}</div><div class="muted small">${esc(j.fixed.join('、'))}（固定）</div></div>`;
        else h += jobFields('in',j,cur,j.title);
      });
    });
    h += '</section>';
    const O=roster?.outdoor;
    h+='<section class="rs-area"><h3>🌳 外掃區</h3><h4>檢查人員</h4>';
    D.outdoor.inspectors.forEach(slot=>{h+=`<div class="rs-row"><div class="rs-label">${esc(slot.label)}</div><div class="rs-selects">${rosterSelect('out|'+slot.id,O?.inspectors?.[slot.id])}</div></div>`;});
    h+='<h4>各掃區負責人員</h4>';
    D.outdoor.jobs.forEach(j=>{h+=jobFields('out',j,O?.jobs?.[j.id]||[],outdoorTitle(j.id));});
    h+='</section>';
    if (D.cadreSlots?.length && !cadresFromSheet() && isTeacher()) {
      h += `<h3>幹部（可以登入登記加扣分）</h3><div class="rs-selects two">`;
      // 同一人可以兼任（例如學藝兼節能），所以幹部選單不互相移除
      D.cadreSlots.forEach(s => { h += `<label class="rs-cadre"><span class="rs-label">${esc(s.label)}</span>${rosterSelect(s.id, inspectorName(s.id), 'c-' + s.id)}</label>`; });
      h += `</div>`;
    }
    h += `<div class="save-bar"><button type="button" class="btn btn--primary" data-act="rosterSave">${TEST ? '儲存（測試模式只存在這台裝置）' : '儲存到雲端'}</button></div>`;
    sheetBody.innerHTML = h;
    renderRosterOptions();
  }
  function renderRosterOptions() {
    const sels = [...sheetBody.querySelectorAll('select[data-rs]')];
    sels.forEach(s => {
      const own = s.dataset.val;
      const fixed = inspectorName('I1');
      let o = `<option value="">— 未指派 —</option>`;
      if (own && !students().includes(own)) o += `<option value="${esc(own)}" selected>${esc(own)}（不在名單中）</option>`;
      students().forEach(n => {
        if (s.dataset.grp==='job' && s.dataset.rs!=='I1' && n===fixed && n!==own) return;
        const assigned = sels.some(x=>x!==s && x.dataset.grp==='job' && x.dataset.val===n);
        o += `<option value="${esc(n)}"${n === own ? ' selected' : ''}>${esc(n)}${s.dataset.grp==='job' && assigned ? '（移入）' : ''}</option>`;
      });
      s.innerHTML = o;
    });
  }
  changeHandlers.roster = e => {
    const cap = e.target.closest('[data-rs-cap]');
    if (cap) {
      if (!cap.checkValidity() || cap.value==='') return;
      const row = cap.closest('[data-rs-job]');
      const fields = row.querySelector('.rs-selects');
      const assigned = [...fields.children].map(x=>x.dataset.val).filter(Boolean);
      fields.innerHTML = Array.from({length:Math.max(Number(cap.value),assigned.length)},(_,i)=>rosterSelect(row.dataset.rsJob+':'+i,assigned[i])).join('');
    } else {
      const s = e.target.closest('select[data-rs]');
      if (!s) return;
      if (s.value && s.dataset.grp==='job') {
        sheetBody.querySelectorAll('select[data-grp="job"]').forEach(x=>{
          if(x!==s && x.dataset.val===s.value) x.dataset.val='';
        });
      }
      s.dataset.val = s.value;
    }
    renderRosterOptions();
  };
  sheetHandlers.roster = async (act, b) => {
    if (act !== 'rosterSave') return;
    const r = rosterPayload({ ...roster?.outdoor, jobs:{}, inspectors:{}, labels:{...roster?.outdoor?.labels} });
    const caps = [...sheetBody.querySelectorAll('[data-rs-cap]')];
    for (const cap of caps) {
      if (cap.value==='' || !cap.reportValidity()) return;
      const assigned = [...cap.closest('[data-rs-job]').querySelectorAll('select')].filter(s=>s.value).length;
      if (assigned>Number(cap.value)) return toast(`${cap.dataset.name}目前有 ${assigned} 人，請先移除或調走超出名額的同學`);
    }
    if (caps.length) r.workDefs = caps.map(x=>({id:x.dataset.rsCap,name:x.dataset.name,cap:Number(x.value)}));
    D.jobs.forEach(j => { if (!j.fixed) { r.labels[j.id] = j.title; r.jobs[j.id] = []; } });
    D.outdoor.jobs.forEach(j=>{r.outdoor.labels[j.id]=outdoorTitle(j.id);r.outdoor.jobs[j.id]=[];});
    r.labels.CLASS = '班級';
    r.jobs.CLASS = [rosterClass || className()];
    const sels = [...sheetBody.querySelectorAll('select[data-rs]')];
    sels.forEach(s => {
      const [area,slot]=s.dataset.rs.includes('|')?s.dataset.rs.split('|'):['in',s.dataset.rs];
      const target=area==='out'?r.outdoor:r;
      const [id,i]=slot.split(':');
      if(i==null)target.inspectors[id]=s.value;
      else {target.jobs[id] ||= [];target.jobs[id][+i]=s.value;}
    });
    const empty = sels.filter(s => !s.value).length;
    if (empty && !await ask(`還有 ${empty} 個空位沒有選人，確定要儲存嗎？`, '儲存')) return;
    b.disabled = true; b.textContent = '儲存中…';
    try {
      const res = await saveRosterChanges(r);
      applyRoster(res.roster);
      renderMap('clean'); renderJobs();
      toast('✓ 負責人員已儲存');
      closeSheet();
    } catch (e) {
      toast('儲存失敗：' + e.message);
      b.disabled = false; b.textContent = '儲存到雲端';
    }
  };

  // ── 自動更新：切回 App 或每 10 分鐘檢查 GitHub 上的檔案有沒有變 ──
  const WATCH = ['index.html', 'sw.js','config.js', 'js/map-data.js', 'js/sel-engine.js', 'js/startup-cache.js', 'js/app.js', 'js/seats.js', 'js/points.js', 'js/draw.js', 'js/shop.js', 'js/line.js', 'js/board.js', 'js/mail.js', 'js/fund.js', 'js/lunch.js', 'js/giftbox.js', 'js/vocab.js', 'js/invest-engine.js', 'js/invest.js', 'js/leave.js', 'js/notes.js', 'js/prefetch.js', 'css/style.css'];
  async function fingerprint() {
    try {
      const tags = await Promise.all(WATCH.map(async u => {
        const r = await fetch(u, { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        const digest = await crypto.subtle.digest('SHA-256', await r.arrayBuffer());
        return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
      }));
      return tags.join('|');
    } catch { return null; }
  }
  let fp0 = null, lastCheck = 0;
  fingerprint().then(f => { fp0 = f; lastCheck = Date.now(); });
  async function checkUpdate() {
    if (!fp0 || !navigator.onLine || Date.now() - lastCheck < 30e3) return;
    lastCheck = Date.now();
    const f = await fingerprint();
    if (!f || f === fp0) return;
    if (!sheet.hidden || !lb.el.hidden || App.busy?.()) return; // 正在操作時先不打斷
    commitNote();
    try { sessionStorage.setItem('indoor.updated', '1'); } catch { /* ignore */ }
    location.reload();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  window.addEventListener('pageshow', e => { if (e.persisted) checkUpdate(); });
  setInterval(() => { if (!document.hidden && Date.now() - lastCheck > 10 * 60e3) checkUpdate(); }, 60e3);

  // ── 人員設定同步：導師儲存後，其他手機切回 App 或每 2 分鐘自動更新 ──
  let rosterSyncing = false, lastRosterSync = 0;
  async function syncRoster(announce) {
    if (rosterSyncing || !navigator.onLine || !started) return;
    rosterSyncing = true; lastRosterSync = Date.now();
    try {
      const r = await api('getRoster');
      if (r.grade !== undefined) { store.set(GRADE_KEY, r.grade); paintTitle(r.grade); }
      if (applyRoster(r.roster)) {
        renderMap('clean'); renderJobs(); showTab(ui.tab);
        if (sheetMode?.kind === 'item') rerenderItem(sheetMode.id);
        if (announce) toast('工作分配已更新');
        if (isCadre() && !TEST && !canPoints() && !canCheckOut()) {
          relogin('身分已變更，請重新登入');
        }
      }
    } catch { /* 下次再試 */ } finally { rosterSyncing = false; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && started) syncRoster(true); });
  setInterval(() => { if (!document.hidden && started && Date.now() - lastRosterSync > 2 * 60e3) syncRoster(true); }, 30e3);

  // ── 確認視窗（不用瀏覽器的 confirm()：有些 App 內建瀏覽器會擋掉）──
  let askResolve = null;
  function ask(msg, yes = '確定', danger = false) {
    if (askResolve) askResolve(false);
    $('#askMsg').textContent = msg;
    const y = $('#askYes');
    y.textContent = yes;
    y.className = 'btn ' + (danger ? 'btn--dangerfill' : 'btn--primary');
    $('#ask').hidden = false;
    setTimeout(() => y.focus(), 30);
    return new Promise(res => { askResolve = res; });
  }
  function askDone(v) { $('#ask').hidden = true; const r = askResolve; askResolve = null; r?.(v); }
  $('#askYes').addEventListener('click', () => askDone(true));
  $('#askNo').addEventListener('click', () => askDone(false));
  $('#ask').addEventListener('click', e => { if (e.target.id === 'ask') askDone(false); });
  document.addEventListener('keydown', e => { if (!$('#ask').hidden && e.key === 'Escape') { e.stopPropagation(); askDone(false); } }, true);

  // ── Toast ──
  let toastTimer;
  // toast(訊息, { top: true })：出現在上方按鈕的正下方（跟按鈕有關的提示，才看得到）
  function toast(msg, opts = {}) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('top', !!opts.top);
    t.style.top = opts.top ? (($('.topbar')?.getBoundingClientRect().bottom || 0) + 8) + 'px' : '';
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  // ── 登入：老師／幹部用密碼；學生用身分證字號（選位）──
  let started = false;
  function start() {
    prepareStartup();
    document.body.classList.remove('locked');
    document.body.classList.toggle('role-student', isStudent());
    document.body.classList.toggle('role-guest', isGuest());
    document.body.classList.toggle('viewer', isViewer());
    document.body.classList.toggle('role-teacher', isTeacher());
    paintDefog();
    setTimeout(loadDuty, 300);
    $('#userChip').innerHTML = '<span class="uc-ico">👤 </span>' + esc(isStudent() ? settings.me : settings.inspector);
    paintView();
    renderMap('clean'); renderMap('jobs');
    renderJobs();
    showTab(ui.tab);
    if (isStaff()) { checkExpiry(); refresh(); }
    updateSync();
    if (started) return;
    started = true;
    App.emit('start');
    if (isStaff()) {
      flush();
      retryPhotos();
      setTimeout(() => loadStudents().catch(() => {}), 1500); // 背景先抓名單
    }
    try {
      if (sessionStorage.getItem('indoor.updated')) {
        sessionStorage.removeItem('indoor.updated');
        setTimeout(() => toast('✓ 已更新到最新版本'), 800);
      }
    } catch { /* ignore */ }
  }

  function showLogin() {
    $('#lockMsg').textContent = '';
    if(TEST)return showWhoStep();
    $('#stepPw').hidden=false;$('#stepWho').hidden=true;
    $('#lockBtn').textContent='登入';
    setTimeout(()=>$('#lockPw').focus(),30);
  }

  function showWhoStep() {
    $('#stepPw').hidden = true;
    $('#stepWho').hidden = false;
    const users = [...userList(), {value:'__guest__',text:'任課老師（測試）'}];
    DEMO_STUDENTS.forEach(k => { if (!users.some(u => u.value === k)) users.push({ value: k, text: `學生：${k}` }); });
    $('#whoSel').innerHTML = users.map(u => `<option value="${esc(u.value)}"${u.value === (settings.me || settings.inspector) ? ' selected' : ''}>${esc(u.text)}</option>`).join('');
    $('#lockBtn').textContent = '開始使用';
    $('#lockTitle').textContent = TEST ? '商?甲（測試模式）' : '商?甲';
    $('#whoSel').focus();
  }
  function lockError(msg) {
    $('#lockMsg').textContent = msg;
    const card = $('.lock-card');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }
  // 全形轉半形、去空白
  const normInput = s => String(s).normalize('NFKC').replace(/\s+/g, '');

  $('#lock').addEventListener('submit', async e => {
    e.preventDefault();
    $('#lockMsg').textContent = '';
    const btn = $('#lockBtn');
    if (TEST && !$('#stepWho').hidden) {
      setUser($('#whoSel').value);
      start();
      return;
    }
    const pw = normInput($('#lockPw').value);
    if (!pw) return lockError('請輸入登入密碼或自己的身分證字號');
    if (pw.toLowerCase() === 'test') {
      try { localStorage.setItem(LS_MODE, 'test'); } catch { /* ignore */ }
      location.reload();
      return;
    }
    btn.disabled = true; btn.textContent = '確認中…';
    const slow = setTimeout(() => { $('#lockMsg').innerHTML = '<span class="muted">正在連線到班級雲端，請稍候…</span>'; }, 4000);
    try {
      // 導師：統一密碼；幹部：自己的身分證字號（首字母大小寫都可以）
      const r = await api('login', { pw, ...(nativeStartup()?{includeBootstrap:true}:{}) });
      if (r.role === 'teacher') Object.assign(settings, { role: 'staff', token: pw, inspector: D.teacherLabel, sid: '', me: '' });
      else if(r.role==='guest')Object.assign(settings,{role:'guest',sid:r.sid,me:'',token:'',inspector:'任課老師'});
      else Object.assign(settings, { role: r.role === 'student' ? 'student' : 'cadre', token: '', sid: r.sid, me: r.me, inspector: r.role === 'student' ? '' : r.me });
      if(r.roster)applyRoster(r.roster);
      saveSettings();
      if(nativeStartup()&&r.bootstrap?.ok)startupCache?.seed(r.bootstrap,startupIdentity());
      $('#lockPw').value = '';
      clearTimeout(slow);
      if(isGuest()){ui.tab='seats';ui.view='teacher';}
      else if (isStudent()) ui.tab = 'seats';
      else if (!allowedTabs().includes(ui.tab)) ui.tab = isTeacher() ? 'clean' : isChecker() ? 'clean' : 'points';
      saveUi();
      start();
      if(isGuest()){App.ensureFaces?.(true);syncRoster();}
      toast(isGuest() ? '任課老師，歡迎！' : isTeacher() ? '導師，歡迎！' : isStudent() ? `${r.me}，歡迎！` : `${r.me}（${r.roles.join('、')}）登入成功`);
    } catch (err) {
      settings.token = ''; settings.role = '';
      lockError(err.message);
      $('#lockPw').select();
    }
    clearTimeout(slow);
    btn.disabled = false; btn.textContent = '登入';
  });

  // ── 測試模式 ──
  function exitTest() {
    if (SIM) { location.href = location.pathname; return; }
    try {
      localStorage.removeItem(LS_MODE);
      Object.keys(localStorage).filter(k => k.endsWith('.test')).forEach(k => localStorage.removeItem(k));
      indexedDB.deleteDatabase('indoormap.test');
    } catch { /* ignore */ }
    location.reload();
  }
  if (TEST) {
    document.body.classList.add('test-mode');
    const bar = document.createElement('div');
    bar.className = 'test-banner';
    bar.innerHTML = '<span>🧪 測試模式：姓名已去識別化，資料不會送出</span><button type="button">結束測試</button>';
    bar.querySelector('button').addEventListener('click', async () => { if (await ask('結束測試模式？測試時的紀錄會全部清除。', '結束測試', true)) exitTest(); });
    document.body.prepend(bar);

  }

  // ── 給其他模組（座位、抽籤）使用 ──
  setInterval(() => { if (started && !document.hidden && ['clean', 'seats'].includes(ui.tab)) loadLeaves(() => { if (ui.tab === 'clean') { renderArea(); refresh(); } }); }, 60e3);
  const listeners = {};
  const App = window.App = {
    D, TEST, SIM, SFX, $, esc, pad2, toast, ask, store, api, copyText, fmtDate, fmtTime, fmtDateW,
    loadImage, drawTo, toBlob, blobToBase64,
    updateDuty(x) { dutyRevision++; duty = x; paintDuty(); },
    async reloadWorkRoster() { const r = await api('getRoster'); applyRoster(r.roster); renderMap('clean'); if (ui.tab === 'jobs') renderJobs(); },
    isWhiteboard: () => !!ui.whiteboard,
    setWhiteboard(on) { ui.whiteboard = !!on; document.body.classList.toggle('whiteboard-mode', !!on); requestAnimationFrame(() => sizeMap('seats')); },
    leavePeriodsOn, leavePeriodText, canPoints, onLeave, leaveState, loadLeaves, isStudent, isStaff, isTeacher, isGuest, isChecker, jobsOf, roster: () => roster, me: () => settings.me, userName: () => settings.inspector,
    students, loadStudents, studentList: () => studentList, className: () => className() || studentList?.className || '',
    DEMO_STUDENTS,
    mountMap, renderMap, sizeMap, maps, flipOn,
    openSheet, closeSheet, sheetHead, sheetHandlers, changeHandlers, sheetMode: () => sheetMode, sheetBody,
    simulateUser: SIM ? name => { setUser(name); ui.tab = SIM; saveUi(); location.reload(); } : null,
    tabHooks, showTab, currentTab: () => ui.tab, started: () => started,
    prefetch: {}, addPrefetch(tab, fn) { (App.prefetch[tab] ||= []).push(fn); },
    on(ev, fn) { (listeners[ev] ||= []).push(fn); },
    emit(ev, ...a) { (listeners[ev] || []).forEach(fn => fn(...a)); },
  };

  // 等所有模組載入後再開始
  App.boot = () => {
    mountMap('clean', 'clean').el.addEventListener('click', onCleanClick);
    $('#outMap').addEventListener('click', onCleanClick);
    tabHooks.clean = () => {
      syncRoster();
      // 學生打開時：直接切到自己負責的那一區（內掃或外掃）
      if (isViewer() && settings.me) {
        const areas = new Set(ALL_ITEMS.filter(it => (it.owners || []).includes(settings.me)).map(it => it.area));
        if (areas.size === 1) ui.area = [...areas][0];
      }
      renderArea();
      setTimeout(pollLive, 50);
      if (Date.now() - ciAt > 20e3) loadCheckins();
      prefetchHist();
      loadLeaves(() => { renderArea(); refresh(); });
    };
    mountMap('jobs', 'jobs').el.addEventListener('click', onJobsMapClick);
    tabHooks.jobs = () => renderJobs();
    paintView();
    let msg = '';
    try { msg = sessionStorage.getItem('indoor.relogin') || ''; sessionStorage.removeItem('indoor.relogin'); } catch { /* ignore */ }
    if ((isStudent() && settings.sid && settings.me) || (isGuest() && settings.sid)) {
      if (TEST) applyRoster(demoRoster()); else if (roster) applyRoster(roster);
      start();
      syncRoster();
      return;
    }
    const ready = TEST ? !!settings.inspector : isTeacher() ? !!settings.token : isCadre() && !!settings.sid && !!settings.me;
    if (isStaff() && ready && (roster || TEST)) {
      if (TEST) applyRoster(demoRoster()); else applyRoster(roster);
      start();
      if (!TEST) syncRoster();
      return;
    }
    if (TEST) applyRoster(demoRoster());
    showLogin();
    if (msg) $('#lockMsg').textContent = msg;
  };
})();
