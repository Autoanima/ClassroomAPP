import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {createRuntime} from './runtime.mjs';
import {BlobValue} from './platform.mjs';
const base=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const endpoint=base+'/functions/v1/classroom-api';
const sha=(text:string)=>createHash('sha256').update(text).digest('hex');
const origins=new Set(['https://autoanima.github.io','http://127.0.0.1:8765','http://localhost:8765']);
const cors=(req:Request)=>({'Access-Control-Allow-Origin':origins.has(req.headers.get('origin')||'')?req.headers.get('origin')!:'https://autoanima.github.io','Access-Control-Allow-Headers':'content-type,authorization,x-request-id,x-migration-run','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'});
async function db(path:string,body?:unknown){
  const response=await fetch(base+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok)throw Error('Database request failed');
  return await response.json();
}
const rpc=(name:string,body={})=>db('rpc/'+name,body);
async function storage(path:string,method='GET',body?:BodyInit,mime?:string){
  const response=await fetch(base+'/storage/v1/object/classroom-private/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,...(mime?{'Content-Type':mime}:{}),...(method==='POST'?{'x-upsert':'true'}:{})},body});
  if(!response.ok)throw Error('Private file request failed');
  return response;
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
    return new Response(response.body,{headers:{...cors(req),'Content-Type':file.mime,'Content-Disposition':'inline; filename="'+encodeURIComponent(file.name)+'"','Cache-Control':'private,max-age=300','X-Content-Type-Options':'nosniff'}});
  }
  if(kind==='book'&&id===snapshot.properties.PUBLIC_RANK_ID){
    const sheets=snapshot.sheets.filter((s:any)=>s.book_id===id);
    const tables=await Promise.all(sheets.map(async(s:any)=>{
      const rows=await rpc('classroom_read_sheet',{p_id:s.id});
      return '<h2>'+escape(s.name)+'</h2><table>'+rows.map((r:any)=>'<tr>'+r.cells.map((v:any)=>'<td>'+escape(v?.$type==='date'?v.value:v)+'</td>').join('')+'</tr>').join('')+'</table>';
    }));
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>段考班名次</title><style>body{font:16px system-ui;margin:20px}table{border-collapse:collapse}td{border:1px solid #ddd;padding:8px;white-space:nowrap}</style>'+tables.join(''),{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",'Cache-Control':'private,no-store'}});
  }
  return new Response('Not found',{status:404});
}
function resolveLinks(result:unknown,snapshot:any){
  const expires=String(Date.now()+3600e3),secret=snapshot.properties.SESSION_SECRET;
  const make=(kind:string,id:string)=>endpoint+'?'+new URLSearchParams({kind,id,expires,sig:linkSignature(secret,kind,id,expires)});
  const rank=snapshot.properties.PUBLIC_RANK_ID;
  const string=(s:string)=>{
    s=s.replace(/__CLASSROOM_FILE__([\w-]+)__/g,(_,id)=>secret?make('file',id):'');
    s=s.replace(/__CLASSROOM_BOOK__([\w-]+)__/g,(_,id)=>id===rank&&secret?make('book',id):'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(id)+'/view');
    if(rank&&secret)s=s.replaceAll('https://docs.google.com/spreadsheets/d/'+rank+'/view',make('book',rank));
    // Existing Google photo URLs remain readable during the staged migration.
    // Once copied, resolve those links through the same private file gateway.
    s=s.replace(/https:\/\/drive\.google\.com\/(?:file\/d\/([\w-]+)\/[^\s,]*|(?:open|uc)\?[^\s,]*)/g,(url,id)=>{
      if(!id){try{id=new URL(url).searchParams.get('id');}catch{return url;}}
      return secret&&snapshot.files.some((f:any)=>f.id===id&&f.storage_path&&!f.trashed)?make('file',id):url;
    });return s;
  };
  const walk=(v:any):any=>typeof v==='string'?string(v):Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):v;
  return walk(result);
}
async function execute(request:any,requestId:string,fingerprint:string,preview=false){
  const identity={now:Date.now(),uuids:[] as string[],randoms:[] as number[],newUuid:randomUUID,newRandom:Math.random};
  for(let conflict=0;conflict<5;conflict++){
    const snapshot=await rpc('classroom_snapshot');
    const loaded={sheets:new Map(),blobs:new Map(),thumbnails:new Map(),urls:new Map()};
    for(let pass=0;pass<30;pass++){
      const runtime=createRuntime(snapshot,loaded,identity),result=runtime.run(request);
      if(runtime.pending.size){
        await Promise.all([...runtime.pending.values()].map(async(dep:any)=>{
          if(dep.kind==='sheet'){
            const rows=await rpc('classroom_read_sheet',{p_id:dep.id}),grid:any[]=[];
            for(const row of rows){while(grid.length<row.row)grid.push([]);grid[row.row-1]=row.cells;}
            loaded.sheets.set(dep.id,grid);
          }else if(dep.kind==='blob'||dep.kind==='thumbnail'){
            const file=snapshot.files.find((f:any)=>f.id===dep.id);
            const path=dep.kind==='thumbnail'?file?.thumbnail_path:file?.storage_path;
            if(!path)throw Error('Referenced file has not been migrated');
            const response=await storage(path);
            (dep.kind==='thumbnail'?loaded.thumbnails:loaded.blobs).set(dep.id,new BlobValue(new Uint8Array(await response.arrayBuffer()),dep.kind==='thumbnail'?(file.thumbnail_mime||file.mime):file.mime,file.name));
          }else if(dep.kind==='url'){
            const {url,options}=JSON.parse(dep.id),host=new URL(url).hostname;
            if(!['autoanima.github.io','query1.finance.yahoo.com','www.twse.com.tw'].includes(host))throw Error('Unapproved external data provider');
            try{const response=await fetch(url,{signal:AbortSignal.timeout(12000)});loaded.urls.set(dep.id,{status:response.status,text:await response.text()});}
            catch{loaded.urls.set(dep.id,{status:503,text:'{}'});}
          }
        }));continue;
      }
      if(result?.ok===false||!runtime.dirty()||preview)return resolveLinks(result,{...snapshot,properties:runtime.ctx.properties,files:runtime.ctx.files});
      for(const id of runtime.ctx.newFiles){
        const file=runtime.ctx.files.find((f:any)=>f.id===id),blob=runtime.ctx.blobs.get(id);
        file.storage_path='live/'+requestId+'/'+id;
        await storage(file.storage_path,'POST',new Uint8Array(blob.getBytes().map((x:number)=>x&255)),file.mime);
      }
      const committed=await rpc('classroom_commit',{p_expected:snapshot.runtime.revision,p_request:requestId,p_fingerprint:fingerprint,p_response:result,p_changes:runtime.changes(request)});
      if(committed.conflict)break;
      const outputSnapshot={...snapshot,properties:runtime.ctx.properties,files:runtime.ctx.files};
      return resolveLinks(committed.response,outputSnapshot);
    }
  }
  throw Error('Busy transaction; retry with the same request ID');
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors(req)});
  try{
    const snapshot=await rpc('classroom_snapshot');
    if(req.method==='GET'){
      if(new URL(req.url).searchParams.has('kind'))return await fileResponse(req,snapshot);
      return Response.json({ok:true,backend:'supabase',active:!!snapshot.runtime?.active},{headers:cors(req)});
    }
    if(req.method!=='POST')return new Response('Method not allowed',{status:405,headers:cors(req)});
    if(!snapshot.runtime?.active&&!await allowedPreview(req))return Response.json({ok:false,error:'新後端正在搬移核對中，請繼續使用原站。'},{status:503,headers:cors(req)});
    const text=await req.text();
    if(text.length>12*1024*1024)return new Response('Request too large',{status:413,headers:cors(req)});
    const request=JSON.parse(text);
    if(!request||typeof request.action!=='string')throw Error('Invalid action');
    const id=req.headers.get('x-request-id')||randomUUID();
    if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Invalid request ID');
    const result=await execute(request,id,sha(text),!snapshot.runtime?.active);
    return Response.json(result,{headers:{...cors(req),'Cache-Control':'no-store','X-Request-ID':id}});
  }catch(error){
    console.error('Classroom API request failed',error instanceof Error?error.message:'Error');
    return Response.json({ok:false,error:'資料暫時無法讀取，請稍後重試。'},{status:503,headers:cors(req)});
  }
});
