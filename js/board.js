'use strict';
/* 📌 公布欄：導師和幹部可以留言（例如今天的作業），每次打開 App 會先看到；關掉後可以從上方「📌 公布欄」再打開 */
(() => {
  const A = window.App;
  const { $, esc, toast, store } = A;
  const KEEP_DAYS = 14;           // 顯示最近幾天的留言
  const TEST_KEY = 'indoor.board.v1.test';
  let posts = [];
  let loaded = false;
  let draftFile=null, draftPreview='', draftCompress=true;
  const imageCache=new Map(), pendingImages=new Map();
  function clearImageDraft() {
    if(draftPreview)URL.revokeObjectURL(draftPreview);
    draftFile=null;draftPreview='';
  }
  A.sheetHandlers['board:close']=clearImageDraft;
  function imageHtml(p) {
    return p.image ? `<button type="button" class="bp-image" data-act="boardImage" data-id="${esc(p.id)}" aria-label="放大公告圖片"><span>圖片載入中…</span></button>` : '';
  }
  async function imageData(id) {
    if(imageCache.has(id))return imageCache.get(id);
    if(!pendingImages.has(id))pendingImages.set(id,A.api('getBoardImage',{id}).then(r=>{
      if(!/^data:image\/(jpeg|png|webp|gif);base64,/.test(r.data||''))throw new Error('圖片讀取失敗');
      imageCache.set(id,r.data);return r.data;
    }).finally(()=>pendingImages.delete(id)));
    return pendingImages.get(id);
  }
  function hydrateImages() {
    imageObserver.disconnect();
    A.sheetBody.querySelectorAll('.bp-image').forEach(el=>imageObserver.observe(el));
  }
  async function loadImageButton(button) {
    try {
      const data=await imageData(button.dataset.id);
      if(button.isConnected)button.innerHTML=`<img src="${data}" alt="公告圖片，點選可放大或下載"><span>點選放大／下載</span>`;
    }catch(error){if(button.isConnected)button.textContent='圖片讀取失敗，點此重試';}
  }
  const imageObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{
    if(entry.isIntersecting){imageObserver.unobserve(entry.target);loadImageButton(entry.target);}
  }),{root:A.sheetBody,rootMargin:'200px'});
  async function openImage(id) {
    const data=await imageData(id), overlay=document.createElement('div');
    const ext=data.match(/^data:image\/(\w+)/)[1].replace('jpeg','jpg');
    overlay.className='board-image-viewer';
    overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','公告圖片');
    overlay.innerHTML=`<div class="board-image-tools"><button type="button" class="btn" data-image-size>原尺寸</button><a class="btn" href="${data}" download="公告圖片-${esc(id)}.${ext}">下載圖片</a><button type="button" class="btn" data-image-close>關閉</button></div><div class="board-image-canvas"><img src="${data}" alt="公告圖片"></div>`;
    const previous=document.activeElement;
    const close=()=>{overlay.remove();document.removeEventListener('keydown',onKey,true);previous?.focus();};
    const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}};
    document.addEventListener('keydown',onKey,true);
    overlay.addEventListener('click',e=>{
      if(e.target.closest('[data-image-close]')){document.removeEventListener('keydown',onKey,true);close();}
      if(e.target.closest('[data-image-size]')) {
        const actual=overlay.classList.toggle('actual-size');
        overlay.querySelector('[data-image-size]').textContent=actual?'符合畫面':'原尺寸';
      }
    });
    document.body.appendChild(overlay);overlay.querySelector('[data-image-close]').focus();
  }
  async function prepareImage() {
    if(!draftFile)return '';
    if(!draftCompress){
      if(draftFile.size>10*1024*1024)throw new Error('圖片超過 10 MB，請勾選壓縮或改選較小圖片');
      return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('讀取圖片失敗'));r.readAsDataURL(draftFile);});
    }
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('無法壓縮這張圖片'));img.src=draftPreview;});
    const ratio=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.82);
  }
  let hidden = new Set(), dailyRepeat = new Set(), autoView = false;
  const autoPost = p => dailyRepeat.has(p.id) || (!hidden.has(p.id) && p.t && Date.now() - p.t < 864e5);
  async function loadPrefs() {
    try { const r = await A.api('boardPrefs'); hidden = new Set(r.hidden || []); dailyRepeat = new Set(r.repeat || []); } catch { hidden = new Set(); dailyRepeat = new Set(); }
  }

  const canPost = () => A.isStaff();   // 導師＋幹部（用自己的身分證字號登入）
  const myName = () => (A.isTeacher() ? A.D.teacherLabel : A.me());

  async function load() {
    try { const r = await A.api('getBoard'); posts = r.posts || []; loaded = true; } catch { /* 讀不到就先不顯示 */ }
    paintBtn();
    return posts;
  }
  function paintBtn() {
    const b = $('#boardBtn');
    if (!b) return;
    b.hidden = !A.started();
    b.innerHTML = `📌 公布欄${posts.length ? `<span class="bb-n">${posts.length}</span>` : ''}`;
  }

  function html() {
    let h = A.sheetHead('📌 公布欄', `最近 ${KEEP_DAYS} 天及已開啟每日重複的留言${canPost() ? '・你可以發布' : ''}`);
    // 發布的地方放在留言的下面
    const compose = canPost() ? `<div class="board-new"><h3 class="board-day">✏️ 發布新的留言</h3><textarea id="boardText" rows="3" maxlength="300" placeholder="例如：國文習作 P.12–15，明天交"></textarea>
        <label class="board-image-input">公告圖片<input type="file" id="boardImageFile" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        <label class="board-compress"><input type="checkbox" id="boardCompress"${draftCompress?' checked':''}> 壓縮圖片（縮至長邊 1600 像素、轉為 JPG）</label>
        <div id="boardImageDraft">${draftPreview?`<img src="${draftPreview}" alt="待發布的圖片"><button type="button" class="link-btn" data-act="boardRemoveImage">移除圖片</button>`:''}</div>
        <div class="actions"><button type="button" class="btn btn--primary wide" data-act="boardPost">📌 發布</button></div></div>` : '';
    if (!posts.length) return h + `<p class="muted center">目前沒有留言。</p>` + compose;
    let day = '';
    h += `<div class="board-list">`;
    posts.filter(p => !autoView || autoPost(p)).forEach(p => {
      if (p.date !== day) { day = p.date; h += `<h3 class="board-day">${esc(dayLabel(p.date))}</h3>`; }
      const mine = A.isTeacher() || p.by === myName();
      h += `<div class="board-post">${imageHtml(p)}<div class="bp-text">${esc(p.text)}</div>
        <div class="bp-meta muted small">${esc(p.by)}・${esc(p.time.slice(-5))}${mine ? `<button type="button" class="link-btn" data-act="boardEdit" data-id="${esc(p.id)}">修改</button><button type="button" class="link-btn" data-act="boardDel" data-id="${esc(p.id)}">刪除</button>` : ''}</div><div class="board-pref small"><label><input type="checkbox" data-act="boardPref" data-id="${esc(p.id)}"${dailyRepeat.has(p.id) ? ' checked' : ''}> 每日重複出現</label><span class="muted">${dailyRepeat.has(p.id) ? '每天自動顯示' : '新訊息預設只自動顯示一天'}</span></div></div>`;
    });
    return h + `</div>` + compose;
  }
  function dayLabel(d) {
    const today = A.fmtDate(new Date());
    const y = new Date(); y.setDate(y.getDate() - 1);
    const w = '日一二三四五六'[new Date(d.replace(/\//g, '-') + 'T12:00:00').getDay()];
    return d === today ? `今天（${w}）` : d === A.fmtDate(y) ? `昨天（${w}）` : `${d.slice(5)}（${w}）`;
  }
  function open(auto = false) {
    autoView = auto;
    A.openSheet({ kind: 'board' }, html());
    hydrateImages();
  }
  A.sheetHandlers.board = async (act, b) => {
    if(act==='boardImage'){
      b.disabled=true;
      try{await openImage(b.dataset.id);}catch(error){toast(error.message);}
      b.disabled=false;return;
    }
    if(act==='boardRemoveImage'){
      clearImageDraft();$('#boardImageFile').value='';$('#boardImageDraft').innerHTML='';return;
    }
    if (act === 'boardPost') {
      const text = ($('#boardText').value || '').trim();
      if (!text && !draftFile) { $('#boardText').focus(); return toast('請輸入公告內容或選擇圖片'); }
      b.disabled = true;
      try {
        const image=await prepareImage();
        const r=await A.api('addPost',{text,image});posts=r.posts||posts;
        clearImageDraft();toast('✓ 已發布');
      } catch (err) { toast(err.message);b.disabled=false;return; }
      paintBtn(); A.sheetBody.innerHTML = html();hydrateImages();
    } else if (act === 'boardEdit') {
      // 把那一則換成可以編輯的框框
      const p = posts.find(x => x.id === b.dataset.id);
      const box = b.closest('.board-post');
      box.innerHTML = `${imageHtml(p)}<textarea class="bp-edit" rows="3" maxlength="300">${esc(p.text)}</textarea>
        <div class="bp-meta"><button type="button" class="btn btn--primary" data-act="boardSave" data-id="${esc(p.id)}">儲存</button><button type="button" class="btn" data-act="boardCancel">取消</button></div>`;
      hydrateImages();box.querySelector('textarea').focus();
    } else if (act === 'boardCancel') {
      A.sheetBody.innerHTML = html();hydrateImages();
    } else if (act === 'boardSave') {
      const text = b.closest('.board-post').querySelector('textarea').value.trim();
      if (!text && !posts.find(x=>x.id===b.dataset.id)?.image) return toast('請輸入公告內容');
      b.disabled = true;
      try { const r = await A.api('editPost', { id: b.dataset.id, text }); posts = r.posts || posts; toast('✓ 已修改'); } catch (err) { toast(err.message); b.disabled = false; return; }
      A.sheetBody.innerHTML = html();hydrateImages();
    } else if (act === 'boardDel') {
      const p = posts.find(x => x.id === b.dataset.id);
      if (!p || !await A.ask(`刪除這則留言？\n\n${p.text}`, '刪除', true)) return;
      try { const r = await A.api('delPost', { id: p.id }); posts = r.posts || posts.filter(x => x.id !== p.id); toast('已刪除'); } catch (err) { toast(err.message); }
      paintBtn(); A.sheetBody.innerHTML = html();hydrateImages();
    }
  };

  A.sheetBody.addEventListener('change', async e => {
    const b = e.target;
    if(b.id==='boardCompress'){draftCompress=b.checked;return;}
    if(b.id==='boardImageFile'){
      const file=b.files?.[0];if(!file)return;
      if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)){b.value='';toast('圖片請使用 JPG、PNG、WebP 或 GIF');return;}
      clearImageDraft();draftFile=file;draftPreview=URL.createObjectURL(file);
      $('#boardImageDraft').innerHTML=`<img src="${draftPreview}" alt="待發布的圖片"><span class="muted small">${esc(file.name)}（${(file.size/1024/1024).toFixed(2)} MB）${file.type==='image/gif'?'・壓縮後會成為靜態圖片':''}</span><button type="button" class="link-btn" data-act="boardRemoveImage">移除圖片</button>`;
      return;
    }
    if (b.dataset.act !== 'boardPref') return;
    b.disabled = true;
    try {
      const r = await A.api('classControl', { command: { act: 'boardRepeat', id: b.dataset.id, repeat: b.checked } }); dailyRepeat = new Set(r.repeat || []);
      const note = b.closest('.board-pref')?.querySelector('.muted'); if (note) note.textContent = b.checked ? '每天自動顯示' : '新訊息預設只自動顯示一天';
      toast(b.checked ? '已開啟每日重複出現' : '已關閉每日重複出現');
    } catch (err) { b.checked = !b.checked; toast(err.message); }

    b.disabled = false;
  });
  $('#boardBtn').addEventListener('click', async () => { if (!loaded) await load(); await loadPrefs(); open(); });
  // 打開 App：有留言就先顯示公布欄（每次打開一次）
  A.on('start', async () => {
    paintBtn();
    await load();
    await loadPrefs();
    let shown = false;
    try { shown = sessionStorage.getItem('indoor.boardShown') === '1'; } catch { /* ignore */ }
    if (shown || !posts.some(autoPost) || A.isGuest()) return; // 任課老師預設不打開（可以自己按）
    // 先等飛鴿傳書看完、畫面上沒有別的視窗，再打開公布欄
    await Promise.race([A.mailDone || Promise.resolve(), new Promise(r => setTimeout(r, 5 * 60e3))]);
    for (let i = 0; i < 120 && A.sheetMode(); i++) await new Promise(r => setTimeout(r, 500));
    if (A.sheetMode()) return;
    try { sessionStorage.setItem('indoor.boardShown', '1'); } catch { /* ignore */ }
    open(true);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && A.started()) load(); });

  // ── 測試模式：留言只存在這台裝置 ──
  const prevTest = A.testSeatApi;
  A.testSeatApi = async (action, p = {}) => {
    const list = () => store.get(TEST_KEY, []).filter(x => Date.now() - x.t < KEEP_DAYS * 86400e3).sort((a, b) => b.t - a.t);
    if (action === 'boardPrefs' || action === 'setBoardPref') {
      const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); const week = A.fmtDate(d);
      const key = 'indoor.boardPrefs.test.' + myName(); let pref = store.get(key, {});
      if (pref.week !== week) pref = { week, hidden: [] };
      if (action === 'setBoardPref') { pref.hidden = pref.hidden.filter(id => id !== p.id); if (p.hidden) pref.hidden.push(p.id); store.set(key, pref); }
      return { ok: true, ...pref };
    }
    if (action === 'getBoardImage') {const post=store.get(TEST_KEY,[]).find(x=>x.id===p.id);if(!post?.image)throw new Error('找不到圖片');return {ok:true,data:post.image};}
    if (action === 'getBoard') return { ok: true, posts: list() };
    if (action === 'addPost') {
      const t = new Date();
      store.set(TEST_KEY, [...store.get(TEST_KEY, []), { id: Math.random().toString(36).slice(2, 10), t: t.getTime(), date: A.fmtDate(t), time: `${A.fmtDate(t)} ${A.fmtTime(t)}`, text: String(p.text||'').slice(0, 300), image:p.image||'', by: myName() }]);
      return { ok: true, posts: list() };
    }
    if (action === 'editPost') { store.set(TEST_KEY, store.get(TEST_KEY, []).map(x => (x.id === p.id ? { ...x, text: String(p.text).slice(0, 300) } : x))); return { ok: true, posts: list() }; }
    if (action === 'delPost') { store.set(TEST_KEY, store.get(TEST_KEY, []).filter(x => x.id !== p.id)); return { ok: true, posts: list() }; }
    return prevTest ? prevTest(action, p) : null;
  };
})();
