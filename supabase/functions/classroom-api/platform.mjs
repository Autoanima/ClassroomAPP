import {createHash,createHmac} from 'node:crypto';
import {Buffer} from 'node:buffer';
const NativeDate=Date;
const formatters=new Map(),datePartsCache=new Map();
const signed=bytes=>Array.from(bytes,x=>x>127?x-256:x);
const buffer=value=>typeof value==='string'?Buffer.from(value,'utf8'):Buffer.from(value.map?value.map(x=>x&255):value);
export class BlobValue {
  constructor(bytes,mime='application/octet-stream',name=''){this.bytes=buffer(bytes);this.mime=mime;this.name=name;}
  getBytes(){return signed(this.bytes);}
  getDataAsString(){return this.bytes.toString('utf8');}
  getContentType(){return this.mime;}
  getName(){return this.name;}
  setName(name){this.name=name;return this;}
}
export function formatDate(value,timezone,pattern){
  const date=new NativeDate(value);
  if(!Number.isFinite(+date))throw Error('Invalid date');
  const cacheKey=timezone+':'+date.getTime();
  let parts=datePartsCache.get(cacheKey);
  if(!parts){
    if(!formatters.has(timezone))formatters.set(timezone,new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
    parts=Object.fromEntries(formatters.get(timezone).formatToParts(date).map(x=>[x.type,x.value]));
    datePartsCache.set(cacheKey,parts);
    if(datePartsCache.size>4096)datePartsCache.delete(datePartsCache.keys().next().value);
  }
  const day=new NativeDate(NativeDate.UTC(+parts.year,+parts.month-1,+parts.day)).getUTCDay();
  const tokens={yyyy:parts.year,MM:parts.month,dd:parts.day,HH:parts.hour,mm:parts.minute,ss:parts.second,SSS:String(date.getUTCMilliseconds()).padStart(3,'0'),M:String(+parts.month),d:String(+parts.day),u:String(day||7)};
  return pattern.replace(/'([^']*)'|yyyy|SSS|MM|dd|HH|mm|ss|M|d|u/g,(m,quoted)=>quoted??tokens[m]);
}
// ClassroomAPP uses Asia/Taipei throughout. This shim also preserves the local
// constructor/getter semantics that Apps Script supplies to the old rules.
export function classroomDate(now){
  const offset=8*3600e3;
  return class ClassroomDate extends NativeDate {
    constructor(...args){
      if(!args.length)super(now);
      else if(args.length>1)super(NativeDate.UTC(...args)-offset);
      else if(typeof args[0]==='string'&&/^\d{4}[/-]\d{1,2}[/-]\d{1,2}(?:[ T]\d\d:\d\d(?::\d\d)?)?$/.test(args[0])){
        const a=args[0].split(/[/ :T-]/).map(Number);super(NativeDate.UTC(a[0],a[1]-1,a[2],a[3]||0,a[4]||0,a[5]||0)-offset);
      }else super(args[0]);
    }
    static now(){return now;}
    static [Symbol.hasInstance](value){return value instanceof NativeDate;}
    getFullYear(){return new NativeDate(+this+offset).getUTCFullYear();}
    getMonth(){return new NativeDate(+this+offset).getUTCMonth();}
    getDate(){return new NativeDate(+this+offset).getUTCDate();}
    getDay(){return new NativeDate(+this+offset).getUTCDay();}
    getHours(){return new NativeDate(+this+offset).getUTCHours();}
    getMinutes(){return new NativeDate(+this+offset).getUTCMinutes();}
    getSeconds(){return new NativeDate(+this+offset).getUTCSeconds();}
    setDate(value){const d=new NativeDate(+this+offset);d.setUTCDate(value);return this.setTime(+d-offset);}
    setMonth(value,...rest){const d=new NativeDate(+this+offset);d.setUTCMonth(value,...rest);return this.setTime(+d-offset);}
    getTimezoneOffset(){return -480;}
  };
}
export function utilities(ctx){
  return {
    DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(algorithm,value)=>signed(createHash(algorithm).update(buffer(value)).digest()),
    computeHmacSha256Signature:(value,key)=>signed(createHmac('sha256',buffer(key)).update(buffer(value)).digest()),
    base64Encode:value=>buffer(value).toString('base64'),
    base64EncodeWebSafe:value=>buffer(value).toString('base64url'),
    base64Decode:value=>signed(Buffer.from(value,'base64')),
    base64DecodeWebSafe:value=>signed(Buffer.from(value,'base64url')),
    getUuid:()=>ctx.uuid(),newBlob:(bytes,mime,name)=>new BlobValue(bytes,mime,name),
    formatDate,
    parseDate(value,timezone,pattern){
      if(timezone!=='Asia/Taipei'||!['yyyy/MM/dd','yyyy/MM/dd HH:mm'].includes(pattern))throw Error('Unsupported date parser');
      const m=String(value).match(pattern.includes('HH')?/^(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2})$/:/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
      if(!m)throw Error('Invalid date text');
      const date=new ctx.Date(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0));
      if(formatDate(date,timezone,pattern)!==String(value))throw Error('Invalid date bounds');
      return date;
    },
    sleep(milliseconds){ctx.delayMs=Math.max(ctx.delayMs||0,Math.min(5000,Math.max(0,Number(milliseconds)||0)));},
  };
}
const iterator=items=>{let n=0;return{hasNext:()=>n<items.length,next:()=>{if(n>=items.length)throw Error('No more items');return items[n++];}};};
export function driveService(ctx){
  const file=id=>{
    const f=ctx.files.find(x=>x.id===id&&!x.trashed);
    if(!f)throw Error('File is absent from the private migration manifest');
    const value={
      getId:()=>f.id,getName:()=>f.name,getMimeType:()=>f.mime,getSize:()=>f.bytes,
      getLastUpdated:()=>new ctx.Date(f.source_modified_at),getDescription:()=>f.description||'',
      getUrl:()=>ctx.fileUrl(f.id),
      getBlob(){const blob=ctx.blobs.get(f.id);if(!blob){ctx.need('blob',f.id);return new BlobValue([],f.mime,f.name);}return blob;},
      getThumbnail(){if(!f.thumbnail_path&&f.storage_path)return value.getBlob();if(!ctx.thumbnails?.has(f.id)){ctx.need('thumbnail',f.id);return new BlobValue([],f.thumbnail_mime||f.mime,f.name);}return ctx.thumbnails.get(f.id);},
      setTrashed(trashed){f.trashed=!!trashed;ctx.dirtyFiles.add(id);return value;},
      setDescription(text){f.description=String(text);ctx.dirtyFiles.add(id);return value;},
      setSharing(){return value;},setShareableByEditors(){return value;},
      moveTo(folder){f.folder_id=folder.getId();ctx.dirtyFiles.add(id);return value;},
    };return value;
  };
  const folder=id=>{
    let f=ctx.folders.find(x=>x.id===id);
    if((ctx.refreshFolderIds||[]).includes(id)&&!ctx.refreshedFolders?.has(id)){
      ctx.need('googleFolder',id);if(!f){f={id,name:'',parent_id:null};ctx.folders.push(f);}
    }
    if(!f)throw Error('Folder was not included in migration');
    const value={
      getId:()=>f.id,getName:()=>f.name,getUrl:()=>ctx.folderUrl(f.id),
      getFoldersByName:name=>iterator(ctx.folders.filter(x=>x.parent_id===id&&x.name===name).map(x=>folder(x.id))),
      getFiles:()=>iterator(ctx.files.filter(x=>x.folder_id===id&&!x.trashed).map(x=>file(x.id))),
      getFilesByType:mime=>iterator(ctx.files.filter(x=>x.folder_id===id&&!x.trashed&&x.mime===mime).map(x=>file(x.id))),
      createFolder(name){const meta={id:ctx.uuid(),parent_id:id,name};ctx.folders.push(meta);ctx.newFolders.push(meta);return folder(meta.id);},
      createFile(blob){
        const meta={id:ctx.uuid(),folder_id:id,name:blob.getName(),mime:blob.getContentType(),bytes:blob.getBytes().length,source_modified_at:new ctx.Date().toISOString(),trashed:false};
        ctx.files.push(meta);ctx.blobs.set(meta.id,blob);ctx.dirtyFiles.add(meta.id);ctx.newFiles.add(meta.id);return file(meta.id);
      },
    };return value;
  };
  return {Access:{ANYONE_WITH_LINK:'link'},Permission:{VIEW:'view'},getFileById:file,getFolderById:folder,getFoldersByName:name=>iterator(ctx.folders.filter(x=>x.name===name).map(x=>folder(x.id))),createFolder(name){const meta={id:ctx.uuid(),parent_id:null,name};ctx.folders.push(meta);ctx.newFolders.push(meta);return folder(meta.id);}};
}
