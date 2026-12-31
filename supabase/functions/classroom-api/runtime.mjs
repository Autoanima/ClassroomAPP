import {spreadsheetService} from './sheets.mjs';
import {utilities,driveService,classroomDate,formatDate} from './platform.mjs';
import {runClassroom} from './domain.mjs';
import {mailMatches} from './query-data.mjs';
const clone=value=>JSON.parse(JSON.stringify(value));
export function createRuntime(snapshot,loaded,identity){
  const pending=new Map(),DateClass=classroomDate(identity.now);
  let uuidIndex=0,randomIndex=0;
  const ctx={
    config:clone(snapshot.config),properties:clone(snapshot.properties),books:clone(snapshot.books),sheets:clone(snapshot.sheets),folders:clone(snapshot.folders),files:clone(snapshot.files),
    grids:new Map(loaded.sheets),ownedGrids:new Set(),blobs:new Map(loaded.blobs),thumbnails:new Map(loaded.thumbnails||[]),
    Date:DateClass,dirtySheets:new Set(),dirtyFiles:new Set(),dirtyProperties:new Set(),deletedProperties:new Set(),newSheets:[],newBooks:[],newFolders:[],newFiles:new Set(),
    refreshFolderIds:identity.refreshFolderIds||[],refreshedFolders:loaded.refreshedFolders||new Set(),
    refreshBookIds:identity.refreshBookIds||[],refreshedBooks:loaded.refreshedBooks||new Set(),
    need:(kind,id)=>pending.set(kind+':'+id,{kind,id}),
    uuid:()=>identity.uuids[uuidIndex++]||(identity.uuids[uuidIndex-1]=identity.newUuid()),
    formatDate:(value,pattern)=>formatDate(value,snapshot.config.TIMEZONE,pattern),
    decodeCell:value=>value&&typeof value==='object'&&value.$type==='date'?new DateClass(value.value):value,
    fileUrl:id=>'__CLASSROOM_FILE__'+id+'__',
    bookUrl:id=>'__CLASSROOM_BOOK__'+id+'__',
    folderUrl:id=>'https://drive.google.com/drive/folders/'+encodeURIComponent(id),
  };
  ctx.newFolders.push(...(loaded.newFolders||[]));
  ctx.newBooks.push(...(loaded.importedBooks||[]));ctx.newSheets.push(...(loaded.importedSheets||[]));
  for(const id of loaded.importedSheetIds||[])ctx.dirtySheets.add(id);
  for(const id of loaded.changedFiles||[])ctx.dirtyFiles.add(id);
  ctx.mutableGrid=id=>{
    if(!ctx.ownedGrids.has(id)){
      ctx.grids.set(id,(ctx.grids.get(id)||[]).map(row=>row.slice()));
      ctx.ownedGrids.add(id);
    }
    return ctx.grids.get(id);
  };
  const fullSheets=loaded.fullSheets||new Set(loaded.sheets.keys());
  ctx.isPartialSheet=id=>!fullSheets.has(id)&&ctx.sheets.some(s=>s.id===id&&s.name==='飛鴿傳書'&&s.source_rows>1000);
  ctx.readPartialRange=(id,start,count)=>{
    const meta=ctx.sheets.find(s=>s.id===id),last=Math.min(start+count-1,meta.source_rows),covered=loaded.partialRows?.get(id)||new Set();
    if(!ctx.grids.has(id))ctx.grids.set(id,new Array(meta.source_rows));
    for(let row=start;row<=last;){
      if(covered.has(row)){row++;continue;}
      const first=row;while(row<=last&&!covered.has(row)&&row<first+500)row++;
      ctx.need('sheetRange',JSON.stringify({id,start:first,end:row-1}));
    }
    return ctx.grids.get(id)||[];
  };
  const mailData=filter=>{
    const meta=ctx.sheets.find(s=>s.book_id===ctx.config.SHEET_ID&&s.name==='飛鴿傳書');if(!meta)return [];
    const query=JSON.stringify({id:meta.id,filter}),rows=loaded.mailQueries?.get(query);
    if(!rows&&!ctx.newSheets.some(s=>s.id===meta.id))ctx.need('mailQuery',query);
    const merged=new Map((rows||[]).map(r=>[r.row,r.cells]));
    if(ctx.dirtySheets.has(meta.id))(ctx.grids.get(meta.id)||[]).forEach((cells,i)=>{
      if(i&&JSON.stringify(cells)!==JSON.stringify(loaded.sheets.get(meta.id)?.[i]))merged.set(i+1,cells);
    });
    return [...merged].filter(([,cells])=>mailMatches(cells,filter)).map(([row,cells])=>{
      const date=new DateClass(cells[0].value);
      return {row,t:+date,get time(){return formatDate(date,ctx.config.TIMEZONE,'MM/dd HH:mm');},from:String(cells[1]),to:String(cells[2]),text:String(cells[3]),id:String(cells[4]),del:!!cells[5]};
    });
  };
  const props={
    getProperty:key=>Object.hasOwn(ctx.properties,key)?ctx.properties[key]:null,
    getProperties:()=>({...ctx.properties}),
    setProperty(key,value){value=String(value);if(ctx.properties[key]!==value){ctx.properties[key]=value;ctx.dirtyProperties.add(key);}ctx.deletedProperties.delete(key);return props;},
    setProperties(values,removeOthers=false){if(removeOthers)for(const key of Object.keys(ctx.properties))if(!Object.hasOwn(values,key))props.deleteProperty(key);for(const [key,value]of Object.entries(values))props.setProperty(key,value);return props;},
    deleteProperty(key){if(Object.hasOwn(ctx.properties,key)){delete ctx.properties[key];ctx.deletedProperties.add(key);ctx.dirtyProperties.delete(key);}return props;},
  };
  const cache=new Map(Object.entries(snapshot.cache||{})),cacheWrites=new Map(),cacheDeletes=new Set();
  const cacheApi={
    get(key){const entry=cache.get(key);return entry&&entry.expires>identity.now?entry.value:null;},
    put(key,value,seconds=600){const entry={value:String(value),expires:identity.now+Math.max(1,Math.min(21600,Number(seconds)||600))*1000};cache.set(key,entry);cacheWrites.set(key,{key,value:entry.value,expires_at:new Date(entry.expires).toISOString()});cacheDeletes.delete(key);},
    remove(key){cache.delete(key);cacheWrites.delete(key);cacheDeletes.add(key);}
  };
  const urlResponse=(url,options={})=>{
    const key=JSON.stringify({url,options});let response=loaded.urls.get(key);
    if(!response){ctx.need('url',key);response={status:200,text:'{}'};}
    return {getContentText:()=>response.text,getResponseCode:()=>response.status};
  };
  const math=Object.create(Math);math.random=()=>identity.randoms[randomIndex++]??(identity.randoms[randomIndex-1]=identity.newRandom());
  const services={
    ClassroomData:{mailRows:mailData},
    SpreadsheetApp:spreadsheetService(ctx),DriveApp:driveService(ctx),Utilities:utilities(ctx),Date:DateClass,Math:math,
    PropertiesService:{getScriptProperties:()=>props},CacheService:{getScriptCache:()=>cacheApi},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput(text){return{text,setMimeType(){return this;}};}},
    MimeType:{GOOGLE_SHEETS:'application/vnd.google-apps.spreadsheet',PLAIN_TEXT:'text/plain',PNG:'image/png',JPEG:'image/jpeg'},
    UrlFetchApp:{fetch:urlResponse,fetchAll:requests=>requests.map(r=>typeof r==='string'?urlResponse(r):urlResponse(r.url,Object.fromEntries(Object.entries(r).filter(([key])=>key!=='url'))))},
    ScriptApp:{getProjectTriggers:()=>[],newTrigger(){throw Error('Scheduled jobs run in the Supabase scheduler');}},
    Logger:{log(){/* Never log private records, login values, or source configuration. */}},
  };
  function changes(request){return{
    cacheValues:[...cacheWrites.values()],cacheDeletes:[...cacheDeletes],
    actor:request.sid?'authenticated-user':'teacher',action:request.action,
    books:ctx.newBooks,newSheets:ctx.newSheets,
    sheets:[...ctx.dirtySheets].map(id=>{
      const rows=ctx.grids.get(id)||[],before=loaded.beforeSheets?.get(id)||loaded.sheets.get(id)||[];
      return{id,name:ctx.sheets.find(s=>s.id===id).name,length:rows.length,removeFrom:rows.length<before.length?rows.length+1:null,
        upserts:rows.flatMap((cells,index)=>JSON.stringify(cells)!==JSON.stringify(before[index])?[{index:index+1,cells}]:[])};
    }),
    properties:Object.fromEntries([...ctx.dirtyProperties].map(key=>[key,ctx.properties[key]])),deletedProperties:[...ctx.deletedProperties],
    folders:ctx.newFolders,files:[...ctx.dirtyFiles].map(id=>ctx.files.find(f=>f.id===id)),
  };}
  return {ctx,pending,changes,
    run(request,handler){
      let response;
      try{response=runClassroom(services,ctx.config,request,handler);}
      catch(error){if(!pending.size)throw error;}
      return handler==='__authorize'?response:handler?{ok:true}:response?.text?JSON.parse(response.text):response;
    },
    dirty:()=>!!(cacheWrites.size||cacheDeletes.size||ctx.dirtySheets.size||ctx.dirtyFiles.size||ctx.dirtyProperties.size||ctx.deletedProperties.size||ctx.newFolders.length||ctx.newBooks.length),
  };
}
