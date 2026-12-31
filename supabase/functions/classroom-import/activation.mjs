export function activationManifest(p){
  if(!p||!Array.isArray(p.expected)||!p.expected.length||p.expected.length>300||!Array.isArray(p.bookIds)||!p.bookIds.length||!Array.isArray(p.fileIds)||p.fileIds.length>10000||!/^[-a-f0-9]{36}$/.test(p.round||''))throw Error('Invalid activation proof');
  if(!p.bookIds.every(x=>typeof x==='string')||!p.fileIds.every(x=>typeof x==='string')||new Set(p.fileIds).size!==p.fileIds.length)throw Error('Invalid activation identities');
  const ids=new Set();
  for(const x of p.expected){if(!x||typeof x.id!=='string'||ids.has(x.id)||!Number.isInteger(x.rows)||x.rows<1||!/^[a-f0-9]{64}$/.test(x.hash))throw Error('Invalid activation sheet');ids.add(x.id);}
  return{bookIds:p.bookIds,sheetIds:p.expected.map(x=>x.id),fileIds:p.fileIds};
}
export function activationGrid(rows){
  const grid=[];
  for(const row of rows){if(!Number.isInteger(row.row)||row.row<1||!Array.isArray(row.cells))throw Error('Invalid activation rows');while(grid.length<row.row)grid.push([]);grid[row.row-1]=row.cells;}
  return grid;
}
