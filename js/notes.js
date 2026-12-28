'use strict';
(() => {
  const A=window.App;
  const {esc,store,toast}=A;
  const suffix=A.TEST?'.test':'';
  const cacheKey='classroom.featureNotes'+suffix, draftKey=cacheKey+'.draft';
  let notes=store.get(cacheKey,[]), editing=store.get(draftKey,{text:''}), busy=false;
  const button=document.createElement('button');
  button.type='button';button.className='feature-note-launcher';button.hidden=true;
  button.textContent='✍️';button.setAttribute('aria-label','修改備忘');button.title='修改備忘';
  const panel=document.createElement('aside');
  panel.className='feature-note-panel';panel.hidden=true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','修改備忘');
  document.body.append(button,panel);
  const saveDraft=()=>store.set(draftKey,editing);
  function noteRow(note) {
    return `<div class="feature-note-row"><input type="checkbox" data-note-done="${esc(note.id)}" aria-label="標記已完成"${note.done?' checked':''}>
      <button type="button" class="link-btn" data-note-edit="${esc(note.id)}">${esc(note.text)}</button></div>`;
  }
  function savedHtml() {
    const pending=notes.filter(x=>!x.done),done=notes.filter(x=>x.done);
    return `<div class="feature-note-list">${pending.map(noteRow).join('')||'<p class="muted small">目前沒有待修改的備忘。</p>'}</div>
      ${done.length?`<details><summary>已完成（${done.length}）</summary>${done.map(noteRow).join('')}</details>`:''}`;
  }
  function paint() {
    panel.innerHTML=`<header><h3>✍️ 修改備忘</h3><button type="button" class="close-btn" data-note-close aria-label="關閉修改備忘">✕</button></header>
      <label class="lv-f"><span>${editing.id?'編輯備忘':'需要修改什麼？'}</span><textarea id="featureNoteText" rows="4" maxlength="2000">${esc(editing.text||'')}</textarea></label>
      <div class="actions"><button type="button" class="btn" data-note-new>新增一則</button><button type="button" class="btn btn--primary" data-note-save${busy?' disabled':''}>${busy?'儲存中…':'儲存'}</button></div>
      <div class="feature-note-saved">${savedHtml()}</div>`;

  }
  async function load() {
    try {
      const result=await A.api('getFeatureNotes');
      notes=result.notes;store.set(cacheKey,notes);
      if(!panel.hidden)panel.querySelector('.feature-note-saved').innerHTML=savedHtml();
    }catch(error){toast('備忘讀取失敗：'+error.message);}
  }
  button.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden){paint();panel.querySelector('textarea').focus();load();}
  });
  panel.addEventListener('input',e=>{
    if(e.target.id==='featureNoteText'){editing.text=e.target.value;saveDraft();}
  });
  panel.addEventListener('click',async e=>{
    if(e.target.closest('[data-note-close]')){panel.hidden=true;button.setAttribute('aria-expanded','false');button.focus();return;}
    if(e.target.closest('[data-note-new]')){editing={text:''};saveDraft();paint();panel.querySelector('textarea').focus();return;}
    const edit=e.target.closest('[data-note-edit]');
    if(edit){const note=notes.find(x=>x.id===edit.dataset.noteEdit);if(note){editing={...note};saveDraft();paint();panel.querySelector('textarea').focus();}return;}
    if(!e.target.closest('[data-note-save]') || busy)return;
    const text=(editing.text||'').trim();
    if(!text)return toast('請寫下需要修改的內容');
    editing.id ||= crypto.randomUUID();saveDraft();
    busy=true;paint();
    try {
      const result=await A.api('saveFeatureNote',{...editing,text});
      notes=result.notes;store.set(cacheKey,notes);editing={text:''};saveDraft();toast('修改備忘已儲存');
    }catch(error){toast(error.message);}
    finally{busy=false;paint();}
  });
  panel.addEventListener('change',async e=>{
    const id=e.target.dataset.noteDone;if(!id)return;
    const note=notes.find(x=>x.id===id);if(!note)return;
    e.target.disabled=true;
    try{notes=(await A.api('saveFeatureNote',{...note,done:e.target.checked})).notes;store.set(cacheKey,notes);paint();}
    catch(error){e.target.checked=note.done;e.target.disabled=false;toast(error.message);}
  });
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.stopPropagation();panel.hidden=true;button.setAttribute('aria-expanded','false');button.focus();}
  });
  A.on('start',()=>{button.hidden=!A.isTeacher();if(button.hidden)panel.hidden=true;});
  const previous=A.testSeatApi;
  A.testSeatApi=async(action,p={})=>{
    if(!['getFeatureNotes','saveFeatureNote'].includes(action))return previous?previous(action,p):null;
    if(!A.isTeacher())throw new Error('只有導師可以使用修改備忘');
    let saved=store.get(cacheKey,[]);
    if(action==='saveFeatureNote'){
      const old=saved.find(x=>x.id===p.id);
      if(old && p.version!==old.version)throw new Error('備忘已更新，請重新開啟');
      saved=saved.filter(x=>x.id!==p.id);
      saved.unshift({id:p.id||crypto.randomUUID(),text:p.text,done:!!p.done,created:old?.created||Date.now(),version:Date.now()});
      store.set(cacheKey,saved);
    }
    return {ok:true,notes:saved};
  };
})();
