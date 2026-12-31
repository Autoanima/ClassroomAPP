// Synchronous cell operations preserve the existing domain rules. The request
// runner loads missing sheets, replays on an isolated copy, and commits all
// mutations together with revision checks in PostgreSQL.
export const decodeCell=x=>x&&typeof x==='object'&&x.$type==='date'?new Date(x.value):x;
export const encodeCell=x=>x instanceof Date?{$type:'date',value:x.toISOString()}:x;
const empty=x=>x===''||x===null||x===undefined;
const literal=x=>typeof x==='string'&&x.startsWith("'")?x.slice(1):x;
const colNumber=s=>[...s.toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
const colName=n=>{let s='';for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
export function parseRange(args,maxRows=1000,maxColumns=26){
  if(typeof args[0]==='number'){
    const [row,col,rows=1,cols=1]=args;
    if(![row,col,rows,cols].every(n=>Number.isInteger(n)&&n>0))throw Error('Invalid range');
    return {row,col,rows,cols};
  }
  const m=String(args[0]).toUpperCase().match(/^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/);
  if(!m)throw Error('Unsupported A1 range');
  const row=m[2]?+m[2]:1,col=colNumber(m[1]),lastCol=m[3]?colNumber(m[3]):col;
  const lastRow=m[3]?(m[4]?+m[4]:maxRows):(m[2]?row:maxRows);
  if(lastRow<row||lastCol<col)throw Error('Invalid A1 bounds');
  return {row,col,rows:lastRow-row+1,cols:lastCol-col+1};
}
class Range {
  constructor(sheet,args){this.sheet=sheet;Object.assign(this,parseRange(args,sheet.getMaxRows()));}
  getValues(){const data=this.sheet.rangeData(this.row,this.rows);return Array.from({length:this.rows},(_,r)=>Array.from({length:this.cols},(_,c)=>(this.sheet.ctx.decodeCell||decodeCell)(data[this.row+r-1]?.[this.col+c-1]??'')));}
  getValue(){return this.getValues()[0][0];}
  getDisplayValues(){return this.getValues().map(row=>row.map(x=>x instanceof Date?this.sheet.ctx.formatDate(x,'yyyy/MM/dd HH:mm:ss'):String(x??'')));}
  setValues(values){
    if(values.length!==this.rows||values.some(r=>!Array.isArray(r)||r.length!==this.cols))throw Error('Range size does not match values');
    this.sheet.rangeData(this.row,this.rows);
    const data=this.sheet.ctx.mutableGrid?this.sheet.ctx.mutableGrid(this.sheet.id):this.sheet.data();let changed=false;
    values.forEach((row,r)=>row.forEach((value,c)=>{
      const ri=this.row+r-1,ci=this.col+c-1,cell=encodeCell(literal(value));
      if(JSON.stringify(data[ri]?.[ci]??'')===JSON.stringify(cell))return;
      while(data.length<=ri)data.push([]);
      while(data[ri].length<=ci)data[ri].push('');
      data[ri][ci]=cell;changed=true;
    }));
    if(changed)this.sheet.ctx.dirtySheets.add(this.sheet.id);
    return this;
  }
  setValue(value){return this.setValues(Array.from({length:this.rows},()=>Array(this.cols).fill(value)));}
  clearContent(){return this.setValue('');}
  clear(){return this.clearContent();}
  getSheet(){return this.sheet;}
  getA1Notation(){const first=colName(this.col)+this.row;return this.rows===1&&this.cols===1?first:first+':'+colName(this.col+this.cols-1)+(this.row+this.rows-1);}
  setRichTextValue(value){return this.setValue(value.text);}
  insertCheckboxes(){return this;}
}
for(const name of ['setFontWeight','setBackground','setFontColor','setFontSize','setNumberFormat','setVerticalAlignment','setWrap','setDataValidation','merge','setTextStyle'])Range.prototype[name]=function(){return this;};
class Sheet {
  constructor(ctx,meta){this.ctx=ctx;Object.assign(this,meta);}
  data(){
    if(this.ctx.isPartialSheet?.(this.id))this.ctx.need('sheet',this.id);
    if(!this.ctx.grids.has(this.id)){this.ctx.need('sheet',this.id);return [];}
    return this.ctx.grids.get(this.id);
  }
  rangeData(row,count){return this.ctx.isPartialSheet?.(this.id)?this.ctx.readPartialRange(this.id,row,count):this.data();}
  getName(){return this.name;}
  setName(name){
    if(this.ctx.sheets.some(s=>s.book_id===this.book_id&&s.id!==this.id&&s.name===name))throw Error('Duplicate sheet name');
    this.data();this.name=String(name);this.ctx.sheets.find(s=>s.id===this.id).name=this.name;this.ctx.dirtySheets.add(this.id);return this;
  }
  getSheetId(){return this.source_sheet_id;}
  getLastRow(){if(this.ctx.isPartialSheet?.(this.id))return Math.max(this.source_rows,this.ctx.grids.get(this.id)?.length||0);const data=this.data();for(let r=data.length-1;r>=0;r--)if(data[r]?.some(x=>!empty(x)))return r+1;return 0;}
  getLastColumn(){if(this.ctx.isPartialSheet?.(this.id))return Math.max(1,this.source_columns||1);return this.data().reduce((n,row)=>{let i=row.length;while(i>0&&empty(row[i-1]))i--;return Math.max(n,i);},0);}
  getMaxRows(){return this.ctx.isPartialSheet?.(this.id)?Math.max(1000,this.getLastRow()):Math.max(1000,this.data().length);}
  getRange(...args){return new Range(this,args);}
  getDataRange(){return this.getRange(1,1,Math.max(1,this.getLastRow()),Math.max(1,this.getLastColumn()));}
  appendRow(row){this.getRange(this.getLastRow()+1,1,1,row.length).setValues([row]);return this;}
  clear(){this.data();this.ctx.grids.set(this.id,[]);this.ctx.dirtySheets.add(this.id);return this;}
  clearContent(){return this.clear();}
  deleteRow(row){return this.deleteRows(row,1);}
  deleteRows(row,count){this.data();(this.ctx.mutableGrid?this.ctx.mutableGrid(this.id):this.data()).splice(row-1,count);this.ctx.dirtySheets.add(this.id);return this;}
  insertRowsAfter(row,count){this.data();(this.ctx.mutableGrid?this.ctx.mutableGrid(this.id):this.data()).splice(row,0,...Array.from({length:count},()=>[]));this.ctx.dirtySheets.add(this.id);return this;}
  getImages(){return [];}
  insertImage(){throw Error('Spreadsheet image controls must be replaced by app controls');}
}
for(const name of ['setFrozenRows','setColumnWidth','setRowHeight','hideColumns'])Sheet.prototype[name]=function(){return this;};
class Book {
  constructor(ctx,meta){this.ctx=ctx;Object.assign(this,meta);}
  getId(){return this.id;}
  getName(){return this.name;}
  getUrl(){return this.ctx.bookUrl(this.id);}
  getSpreadsheetTimeZone(){return this.timezone;}
  getSheets(){return this.ctx.sheets.filter(s=>s.book_id===this.id).map(s=>new Sheet(this.ctx,s));}
  getSheetByName(name){const meta=this.ctx.sheets.find(s=>s.book_id===this.id&&s.name===name);return meta?new Sheet(this.ctx,meta):null;}
  insertSheet(name){
    if(this.getSheetByName(name))throw Error('Duplicate sheet');
    const source_sheet_id=parseInt(this.ctx.uuid().replace(/-/g,'').slice(0,12),16);
    const meta={id:this.id+':'+source_sheet_id,book_id:this.id,source_sheet_id,name,revision:0,source_rows:0,source_columns:0};
    this.ctx.sheets.push(meta);this.ctx.grids.set(meta.id,[]);this.ctx.dirtySheets.add(meta.id);this.ctx.newSheets.push(meta);
    return new Sheet(this.ctx,meta);
  }
  setActiveSheet(){return this;}
  toast(){return this;}
}
function richBuilder(){return {text:'',setText(text){this.text=text;return this;},setLinkUrl(){return this;},setTextStyle(){return this;},setBold(){return this;},requireValueInList(){return this;},build(){return this;}};}
export function spreadsheetService(ctx){
  const openById=id=>{
    let meta=ctx.books.find(b=>b.id===id);
    if((!meta||(ctx.refreshBookIds||[]).includes(id))&&!ctx.refreshedBooks?.has(id)&&/^[\w-]{20,}$/.test(id)){
      ctx.need('googleBook',id);if(!meta){meta={id,name:'',timezone:ctx.config.TIMEZONE};ctx.books.push(meta);}
    }
    if(!meta)throw Error('Spreadsheet was not included in migration');return new Book(ctx,meta);
  };
  return {
    openById,getActiveSpreadsheet:()=>openById(ctx.config.SHEET_ID),
    create(name){
      const meta={id:ctx.uuid(),name,timezone:ctx.config.TIMEZONE};ctx.books.push(meta);ctx.newBooks.push(meta);
      ctx.files.push({id:meta.id,folder_id:null,name,mime:'application/vnd.google-apps.spreadsheet',bytes:0,source_modified_at:new ctx.Date().toISOString(),trashed:false});ctx.dirtyFiles.add(meta.id);
      const book=new Book(ctx,meta);book.insertSheet('Sheet1');return book;
    },
    newRichTextValue:richBuilder,newTextStyle:richBuilder,newDataValidation:richBuilder,
    getUi(){throw Error('Use the corresponding teacher page in ClassroomAPP');},
  };
}
