export function validatePayload(kind,p){
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Invalid payload');
  if(kind==='settings'){
    if(!p.config||!p.properties||typeof p.config!=='object'||typeof p.properties!=='object')throw Error('Missing settings');
    if(Object.values(p.properties).some(x=>typeof x!=='string'))throw Error('Invalid property values');
  }else if(kind==='sheet'){
    if(!p.spreadsheetId||!p.spreadsheetName||!Number.isInteger(p.sheetId)||!p.sheetName||!p.timezone||!Number.isFinite(Date.parse(p.capturedAt)))throw Error('Invalid sheet identity');
    if(!Number.isInteger(p.startRow)||p.startRow<1||!Number.isInteger(p.totalRows)||p.totalRows<1||!Number.isInteger(p.totalColumns)||p.totalColumns<1)throw Error('Invalid sheet bounds');
    if(!Array.isArray(p.values)||p.values.length>1000||p.startRow+p.values.length-1>p.totalRows)throw Error('Invalid row count');
    for(const row of p.values){
      if(!Array.isArray(row)||row.length>p.totalColumns)throw Error('Invalid column count');
      for(const cell of row){
        if(cell!==null&&typeof cell==='object'&&!(cell.$type==='date'&&typeof cell.value==='string'&&Number.isFinite(Date.parse(cell.value))&&Object.keys(cell).length===2))throw Error('Invalid cell type');
        if(typeof cell==='number'&&!Number.isFinite(cell))throw Error('Invalid number');
      }
    }
  }else if(kind==='manifest'){
    if(!Array.isArray(p.files)||p.files.length>250)throw Error('Invalid manifest');
    if(p.folders&&(!Array.isArray(p.folders)||p.folders.some(f=>!f.id||!f.name)))throw Error('Invalid folders');
    const ids=new Set();
    for(const f of p.files){
      if(!f.id||!f.name||!f.mime||!Number.isSafeInteger(f.size)||f.size<0||!Number.isFinite(Date.parse(f.modified))||ids.has(f.id))throw Error('Invalid file metadata');
      ids.add(f.id);
    }
  }else if(kind==='finalManifest'){
    if(!['sheetIds','bookIds','fileIds'].every(k=>Array.isArray(p[k])&&p[k].every(x=>typeof x==='string'))||p.sheetIds.length>300||p.fileIds.length>10000)throw Error('Invalid final manifest');
  }else if(kind==='file'||kind==='archive'||kind==='thumbnail'){
    if(!p.id||typeof p.data!=='string'||!p.mime)throw Error('Invalid file');
  }else throw Error('Invalid import kind');
  return p;
}
