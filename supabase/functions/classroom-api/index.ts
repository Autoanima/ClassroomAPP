import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {createRuntime} from './runtime.mjs';
import {BlobValue} from './platform.mjs';
import {canonicalFileLinks,canLinkFile,retiredGoogleImage} from './links.mjs';
import {readSheetPages,readMailPages,needsFileManifest} from './query-data.mjs';
const base=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const endpoint=base+'/functions/v1/classroom-api';
const googleRefreshes=new Map<string,number>();
const sha=(text:string)=>createHash('sha256').update(text).digest('hex');
const origins=new Set(['https://autoanima.github.io','http://127.0.0.1:8765','http://localhost:8765']);
const cors=(req:Request)=>({'Access-Control-Allow-Origin':origins.has(req.headers.get('origin')||'')?req.headers.get('origin')!:'https://autoanima.github.io','Access-Control-Allow-Headers':'content-type,authorization,x-request-id,x-migration-run','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'});
async function db(path:string,body?:unknown){
  const response=await fetch(base+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok)throw Error('Database request failed: '+response.status+' / '+path.split('?')[0]);
  return await response.json();
}
const rpc=(name:string,body={})=>db('rpc/'+name,body);
async function storage(path:string,method='GET',body?:BodyInit,mime?:string){
  const response=await fetch(base+'/storage/v1/object/classroom-private/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,...(mime?{'Content-Type':mime}:{}),...(method==='POST'?{'x-upsert':'true'}:{})},body});
  if(!response.ok)throw Error('Private file request failed');
  return response;
}
async function googlePortrait(snapshot:any,payload:any){
  const url=snapshot.config.GOOGLE_SOURCE_URL||'https://script.google.com/macros/s/AKfycbxx3fbtNORxbXP7M0pywVkVNcDi9vKiqggLWVckq6xJlbVOTx9-btsNRDXFgmj749VLFQ/exec';
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,bridgeToken:snapshot.config.TOKEN}),signal:AbortSignal.timeout(45000)});
  const data=await response.json();if(!response.ok||!data.ok)throw Error('Google portrait import is temporarily unavailable');return data;
}
async function allowedPreview(req:Request){
  const run=req.headers.get('x-migration-run')||'',token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!/^[a-f0-9-]{36}$/.test(run)||token.length!==64)return false;
  const rows=await db('migration_runs?select=id&id=eq.'+run+'&token_hash=eq.'+sha(token)+'&revoked_at=is.null&expires_at=gt.'+encodeURIComponent(new Date().toISOString()));
  return rows.length===1;
}
const linkSignature=(secret:string,kind:string,id:string,expires:string)=>createHmac('sha256',secret).update(kind+'|'+id+'|'+expires).digest('base64url');
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
async function fileResponse(req:Request,snapshot:any){
  const url=new URL(req.url),kind=url.searchParams.get('kind')||'',id=url.searchParams.get('id')||'',expires=url.searchParams.get('expires')||'',signature=url.searchParams.get('sig')||'';
  const secret=snapshot.properties.SESSION_SECRET;
  if(!secret||!/^\d+$/.test(expires)||+expires<Date.now()||+expires>Date.now()+2*3600e3)return new Response('Expired link',{status:403});
  const expected=linkSignature(secret,kind,id,expires);
  if(signature.length!==expected.length||!timingSafeEqual(new TextEncoder().encode(signature),new TextEncoder().encode(expected)))return new Response('Invalid link',{status:403});
  if(kind==='file'){
    const file=snapshot.files.find((f:any)=>f.id===id&&!f.trashed&&f.storage_path);
    if(!file)return new Response('Not found',{status:404});
    const response=await storage(file.storage_path);
    const inline=/^image\/(png|jpeg|gif|webp|bmp)$/.test(file.mime)||file.mime==='application/pdf';
    return new Response(response.body,{headers:{...cors(req),'Content-Type':file.mime,'Content-Disposition':(inline?'inline':'attachment')+'; filename="'+encodeURIComponent(file.name)+'"','Cache-Control':'private,max-age=300','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
  }
  if(kind==='book'&&id===snapshot.properties.PUBLIC_RANK_ID){
    const sheets=snapshot.sheets.filter((s:any)=>s.book_id===id);
    const tables=await Promise.all(sheets.map(async(s:any)=>{
      const rows=await readSheetPages(rpc,s.id);
      return '<h2>'+escape(s.name)+'</h2><table>'+rows.map((r:any)=>'<tr>'+r.cells.map((v:any)=>'<td>'+escape(v?.$type==='date'?v.value:v)+'</td>').join('')+'</tr>').join('')+'</table>';
    }));
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>段考班名次</title><style>body{font:16px system-ui;margin:20px}table{border-collapse:collapse}td{border:1px solid #ddd;padding:8px;white-space:nowrap}</style>'+tables.join(''),{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",'Cache-Control':'private,no-store'}});
  }
  return new Response('Not found',{status:404});
}
function resolveLinks(result:unknown,snapshot:any,request:any){
  const expires=String(Date.now()+3600e3),secret=snapshot.properties.SESSION_SECRET;
  const make=(kind:string,id:string)=>endpoint+'?'+new URLSearchParams({kind,id,expires,sig:linkSignature(secret,kind,id,expires)});
  const rank=snapshot.properties.PUBLIC_RANK_ID;
  const string=(s:string)=>{
    s=s.replace(/__CLASSROOM_FILE__([\w-]+)__/g,(_,id)=>secret&&canLinkFile(id,snapshot,!request.sid)?make('file',id):'');
    s=s.replace(/__CLASSROOM_BOOK__([\w-]+)__/g,(_,id)=>id===rank&&secret?make('book',id):'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(id)+'/view');
    if(rank&&secret)s=s.replaceAll('https://docs.google.com/spreadsheets/d/'+rank+'/view',make('book',rank));
    // Existing Google photo URLs remain readable during the staged migration.
    // Once copied, resolve those links through the same private file gateway.
    s=s.replace(/https:\/\/drive\.google\.com\/(?:file\/d\/([\w-]+)\/[^\s,]*|(?:open|uc)\?[^\s,]*)/g,(url,id)=>{
      if(!id){try{id=new URL(url).searchParams.get('id');}catch{return url;}}
      return secret&&canLinkFile(id,snapshot,!request.sid)?make('file',id):url;
    });return s;
  };
  const walk=(v:any):any=>typeof v==='string'?string(v):Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):v;
  return walk(canonicalFileLinks(result,endpoint,snapshot.files));
}
async function execute(request:any,requestId:string,fingerprint:string,initialSnapshot:any,preview=false,handler?:string){
  const identity:any={now:Date.now(),uuids:[] as string[],randoms:[] as number[],newUuid:randomUUID,newRandom:Math.random};
  const reads=new Set(['bootstrap','login','staffLogin','stuLogin','guestLogin','ping','pointsBoard','rankOrder','rankInfo','studentSnapshot','shopState','selState','stuState','investState','arenaState','cleanLeaves','boardPrefs','accImages','petImage','rideImage','giftBoxImage','checkHistory']);
  const cacheable=!handler&&!preview&&!/^get[A-Z]/.test(request.action)&&!reads.has(request.action);
  let cached:any;
  for(let conflict=0;conflict<5;conflict++){
    if(cacheable){const saved=await db('app_requests?select=fingerprint,response&id=eq.'+encodeURIComponent(requestId));cached=saved[0];if(cached&&cached.fingerprint!==fingerprint)throw Error('Request identity conflict');}
    const snapshot=conflict===0?initialSnapshot:await rpc('classroom_snapshot_v2',{p_include_files:needsFileManifest(request.action)});
    request=canonicalFileLinks(request,endpoint,snapshot.files);
    const linked=snapshot.properties.FACE_LINK_ID||snapshot.config.FACE_FOLDER_ID||'';
    const requested=String(request.url||''),folderMatch=requested.match(/folders\/([\w-]{10,})/)||requested.match(/[?&]id=([\w-]{10,})/)||requested.match(/^([\w-]{20,})$/);
    identity.refreshFolderIds=request.action==='setFaceFolder'&&folderMatch?[folderMatch[1]]:request.action==='getFaces'&&linked&&Date.now()-(googleRefreshes.get(linked)||0)>5*60e3?[linked]:[];
    const bookMatch=requested.match(/\/d\/([\w-]{20,})/)||requested.match(/^([\w-]{20,})$/);
    identity.refreshBookIds=request.action==='setOutdoorSheet'&&bookMatch?[bookMatch[1]]:[];
    const loaded={sheets:new Map(),fullSheets:new Set<string>(),partialRows:new Map<string,Set<number>>(),mailQueries:new Map(),beforeSheets:new Map(),blobs:new Map(),thumbnails:new Map(),urls:new Map(),newFolders:[] as any[],changedFiles:new Set<string>(),refreshedFolders:new Set<string>(),refreshedBooks:new Set<string>(),importedBooks:[] as any[],importedSheets:[] as any[],importedSheetIds:new Set<string>()};
    for(let pass=0;pass<30;pass++){
      const runtime=createRuntime(snapshot,loaded,identity),result=runtime.run(request,cached?'__authorize':handler);
      if(runtime.pending.size){
        const dependencies=[...runtime.pending.values()] as any[];
        await Promise.all(dependencies.filter(dep=>dep.kind!=='sheet'||!dependencies.some(other=>other.kind==='googleBook'&&dep.id.startsWith(other.id+':'))).map(async(dep:any)=>{
          if(dep.kind==='sheet'){
            const rows=await readSheetPages(rpc,dep.id),grid:any[]=[];
            for(const row of rows){while(grid.length<row.row)grid.push([]);grid[row.row-1]=row.cells;}
            loaded.sheets.set(dep.id,grid);loaded.fullSheets.add(dep.id);
          }else if(dep.kind==='sheetRange'){
            const range=JSON.parse(dep.id),rows=await readSheetPages(rpc,range.id,range.start,range.end);
            const meta=snapshot.sheets.find((s:any)=>s.id===range.id),grid=loaded.sheets.get(range.id)||new Array(meta.source_rows);
            for(const row of rows)grid[row.row-1]=row.cells;
            loaded.sheets.set(range.id,grid);
            const covered=loaded.partialRows.get(range.id)||new Set<number>();for(let i=range.start;i<=range.end;i++)covered.add(i);loaded.partialRows.set(range.id,covered);
          }else if(dep.kind==='mailQuery'){
            const query=JSON.parse(dep.id);loaded.mailQueries.set(dep.id,await readMailPages(rpc,query.id,query.filter));
          }else if(dep.kind==='googleBook'){
            const data=await googlePortrait(snapshot,{action:'_bridgeWorkbook',book:dep.id});
            const current=snapshot.books.find((b:any)=>b.id===dep.id);if(current)Object.assign(current,data.book);else snapshot.books.push(data.book);
            loaded.importedBooks.push(data.book);
            for(const sheet of data.sheets){
              const current=snapshot.sheets.find((s:any)=>s.id===sheet.id);
              const before:any[]=[];
              if(current){const old=await readSheetPages(rpc,sheet.id);for(const row of old){while(before.length<row.row)before.push([]);before[row.row-1]=row.cells;}}
              loaded.beforeSheets.set(sheet.id,before);loaded.sheets.set(sheet.id,sheet.values);loaded.fullSheets.add(sheet.id);loaded.importedSheetIds.add(sheet.id);
              const meta={id:sheet.id,book_id:dep.id,source_sheet_id:sheet.source_sheet_id,name:sheet.name,revision:current?.revision||0,source_rows:sheet.values.length,source_columns:sheet.values[0]?.length||1};
              if(current)Object.assign(current,meta);else{snapshot.sheets.push(meta);loaded.importedSheets.push(meta);}
            }
            loaded.refreshedBooks.add(dep.id);
          }else if(dep.kind==='googleFolder'){
            const data=await googlePortrait(snapshot,{action:'_bridgeFaceFolder',folder:dep.id});
            const existingFolder=snapshot.folders.find((f:any)=>f.id===dep.id);
            if(!existingFolder){snapshot.folders.push(data.folder);loaded.newFolders.push(data.folder);}
            const ids=new Set(data.files.map((f:any)=>f.id));
            for(const file of snapshot.files.filter((f:any)=>retiredGoogleImage(f,dep.id,ids))){file.trashed=true;loaded.changedFiles.add(file.id);}
            for(const incoming of data.files){
              const existing=snapshot.files.find((f:any)=>f.id===incoming.id);
              if(!existing){snapshot.files.push({...incoming,storage_path:null});loaded.changedFiles.add(incoming.id);}
              else if(existing.trashed||Date.parse(existing.source_modified_at)!==Date.parse(incoming.source_modified_at)||existing.bytes!==incoming.bytes){
                Object.assign(existing,incoming,{storage_path:null,thumbnail_path:null,checksum:null});loaded.changedFiles.add(existing.id);
              }
            }
            loaded.refreshedFolders.add(dep.id);
          }else if(dep.kind==='blob'||dep.kind==='thumbnail'){
            const file=snapshot.files.find((f:any)=>f.id===dep.id);
            let path=dep.kind==='thumbnail'?file?.thumbnail_path:file?.storage_path;
            let bytes:Uint8Array,mime=dep.kind==='thumbnail'?(file?.thumbnail_mime||file?.mime):file?.mime;
            if(!path){
              if(!file?.folder_id)throw Error('Referenced file has not been migrated');
              const data=await googlePortrait(snapshot,{action:'_bridgeFaceFile',folder:file.folder_id,file:file.id,thumbnail:dep.kind==='thumbnail'});
              bytes=Uint8Array.from(atob(data.data),(c:string)=>c.charCodeAt(0));mime=data.mime;
              path='linked/'+file.id+'/'+Date.parse(file.source_modified_at)+(dep.kind==='thumbnail'?'.thumb':'.image');
              await storage(path,'POST',bytes,mime);
              if(dep.kind==='thumbnail'){file.thumbnail_path=path;file.thumbnail_mime=mime;}
              else{file.storage_path=path;file.checksum=createHash('sha256').update(bytes).digest('hex');}
              loaded.changedFiles.add(file.id);
            }else{const response=await storage(path);bytes=new Uint8Array(await response.arrayBuffer());}
            (dep.kind==='thumbnail'?loaded.thumbnails:loaded.blobs).set(dep.id,new BlobValue(bytes,mime,file.name));
          }else if(dep.kind==='url'){
            const {url,options}=JSON.parse(dep.id),host=new URL(url).hostname;
            if(!['autoanima.github.io','query1.finance.yahoo.com','www.twse.com.tw'].includes(host))throw Error('Unapproved external data provider');
            try{const response=await fetch(url,{signal:AbortSignal.timeout(12000)});loaded.urls.set(dep.id,{status:response.status,text:await response.text()});}
            catch{loaded.urls.set(dep.id,{status:503,text:'{}'});}
          }
        }));continue;
      }
      if(runtime.ctx.delayMs)await new Promise(resolve=>setTimeout(resolve,runtime.ctx.delayMs));
      if(cached)return result?.ok?resolveLinks(cached.response,snapshot,request):result;
      if(result?.ok===false||!runtime.dirty()||preview){
        if(!preview&&result?.ok!==false)for(const folder of loaded.refreshedFolders)googleRefreshes.set(folder,Date.now());
        return resolveLinks(result,{...snapshot,properties:runtime.ctx.properties,files:runtime.ctx.files},request);
      }
      for(const id of runtime.ctx.newFiles){
        const file=runtime.ctx.files.find((f:any)=>f.id===id),blob=runtime.ctx.blobs.get(id);
        file.storage_path='live/'+requestId+'/'+id;
        const bytes=new Uint8Array(blob.getBytes().map((x:number)=>x&255));
        await storage(file.storage_path,'POST',bytes,file.mime);file.checksum=createHash('sha256').update(bytes).digest('hex');
      }
      const changes=runtime.changes(request);if(handler)changes.actor='system';
      const committed=await rpc('classroom_commit',{p_expected:snapshot.runtime.revision,p_request:requestId,p_fingerprint:fingerprint,p_response:result,p_changes:changes});
      if(committed.conflict)break;
      for(const folder of loaded.refreshedFolders)googleRefreshes.set(folder,Date.now());
      const outputSnapshot={...snapshot,properties:runtime.ctx.properties,files:runtime.ctx.files};
      return resolveLinks(committed.response,outputSnapshot,request);
    }
  }
  throw Error('Busy transaction; retry with the same request ID');
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors(req)});
  try{
    if(!['GET','POST'].includes(req.method))return new Response('Method not allowed',{status:405,headers:cors(req)});
    let request:any;
    let text='';
    if(req.method==='POST'){
      text=await req.text();
      if(text.length>12*1024*1024)return new Response('Request too large',{status:413,headers:cors(req)});
      request=JSON.parse(text);
      if(!request||typeof request.action!=='string')throw Error('Invalid action');
    }
    const includeFiles=req.method==='GET'?new URL(req.url).searchParams.get('kind')==='file':needsFileManifest(request.action);
    const snapshot=await rpc('classroom_snapshot_v2',{p_include_files:includeFiles});
    if(req.method==='GET'){
      if(new URL(req.url).searchParams.has('kind'))return await fileResponse(req,snapshot);
      return Response.json({ok:true,backend:'supabase',active:!!snapshot.runtime?.active},{headers:cors(req)});
    }
    if(!snapshot.runtime?.active&&!await allowedPreview(req))return Response.json({ok:false,error:'新後端正在搬移核對中，請繼續使用原站。'},{status:503,headers:cors(req)});
    let handler:string|undefined;
    if(request.action==='_systemTick'){
      const supplied=req.headers.get('x-classroom-cron')||'';
      if(!supplied||!snapshot.runtime.cron_token_hash||sha(supplied)!==snapshot.runtime.cron_token_hash)return new Response('Unauthorized scheduled request',{status:403});
      if(!['dutyTickV2','weeklyCadreTick'].includes(request.handler))return new Response('Unknown job',{status:400});
      handler=request.handler;
    }
    const id=req.headers.get('x-request-id')||request._requestId||randomUUID();
    if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Invalid request ID');
    const result=await execute(request,id,sha(text),snapshot,!snapshot.runtime?.active,handler);
    if(request.action==='ping'&&result?.ok)Object.assign(result,{backend:'supabase',sheetName:result.sheetName+'（Supabase）',sheetUrl:''});
    return Response.json(result,{headers:{...cors(req),'Cache-Control':'no-store','X-Request-ID':id}});
  }catch(error){
    console.error('Classroom API request failed',error instanceof Error?error.message:'Error');
    return Response.json({ok:false,error:'資料暫時無法讀取，請稍後重試。'},{status:503,headers:cors(req)});
  }
});
