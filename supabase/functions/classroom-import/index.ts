import {validatePayload} from './validate.mjs';
import {activationManifest,activationGrid} from './activation.mjs';
const base=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const digest=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
async function rest(path:string,method='GET',body?:unknown){
  const r=await fetch(base+'/rest/v1/'+path,{method,headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok){let code='unknown';try{code=(await r.json()).code||code;}catch{}throw Error('Database operation failed: '+r.status+' '+code);}
  return r.status===204?null:await r.json();
}
Deno.serve(async(req:Request)=>{
  if(req.method!=='POST')return new Response('Method not allowed',{status:405});
  try{
    const run=req.headers.get('x-migration-run')||'',token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
    if(!/^[a-f0-9-]{36}$/.test(run)||token.length!==64)return new Response('Unauthorized',{status:401});
    const hash=await digest(new TextEncoder().encode(token));
    const rows=await rest('migration_runs?select=id,expires_at,revoked_at,status&id=eq.'+encodeURIComponent(run)+'&token_hash=eq.'+hash);
    if(rows.length!==1||rows[0].status!=='importing'||rows[0].revoked_at||Date.parse(rows[0].expires_at)<=Date.now())return new Response('Unauthorized',{status:401});
    const bytes=new Uint8Array(await req.arrayBuffer());
    if(bytes.length>12*1024*1024)return new Response('Chunk too large',{status:413});
    const body=JSON.parse(new TextDecoder().decode(bytes)),kind=body.kind,key=body.key;
    if(typeof key!=='string'||!/^[\w.:-]{1,240}$/.test(key))throw Error('Invalid object key');
    if(kind==='activate'){
      const p=body.payload,manifest=activationManifest(p),finalKey='final:'+p.round+':complete';
      const checksum=await digest(new TextEncoder().encode(JSON.stringify(manifest)));
      const completed=await rest('migration_objects?select=checksum&run_id=eq.'+run+'&kind=eq.finalManifest&object_key=eq.'+encodeURIComponent(finalKey));
      if(completed.length!==1||completed[0].checksum!==checksum)throw Error('Invalid activation manifest');
      const proof=[];
      for(let start=0;start<p.expected.length;start+=4){
        const batch=await Promise.all(p.expected.slice(start,start+4).map(async(expected:any)=>{
          const snapshot=await rest('rpc/classroom_activation_sheet','POST',{p_id:expected.id}),grid=activationGrid(snapshot.rows);
          if(grid.length!==expected.rows||await digest(new TextEncoder().encode(JSON.stringify(grid)))!==expected.hash)throw Error('Invalid activation content');
          return{id:expected.id,fingerprint:snapshot.fingerprint};
        }));proof.push(...batch);
      }
      const result=await rest('rpc/classroom_finish_import','POST',{p_run:run,p_key:finalKey,p_checksum:checksum,p_manifest:manifest,p_proof:proof});
      return Response.json(result);
    }
    if(kind==='verifySheet'){
      const p=body.payload;
      if(!p||typeof p.id!=='string'||!Number.isInteger(p.rows)||!/^([a-f0-9]{64})$/.test(p.hash))throw Error('Invalid verification');
      const rows=await rest('rpc/classroom_read_sheet','POST',{p_id:p.id}),grid=[];
      for(const row of rows){while(grid.length<row.row)grid.push([]);grid[row.row-1]=row.cells;}
      const hash=await digest(new TextEncoder().encode(JSON.stringify(grid)));
      return Response.json({ok:true,match:grid.length===p.rows&&hash===p.hash,rows:grid.length,hash});
    }
    const payload=validatePayload(kind,body.payload);
    const binary=['file','archive','thumbnail'].includes(kind);
    const raw=binary?Uint8Array.from(atob(payload.data),c=>c.charCodeAt(0)):new TextEncoder().encode(JSON.stringify(payload));
    const checksum=await digest(raw),path=run+'/'+key;
    const existing=await rest('migration_objects?select=checksum&run_id=eq.'+run+'&object_key=eq.'+encodeURIComponent(key));
    if(existing.length){
      if(existing[0].checksum!==checksum)return Response.json({ok:false,error:'Source changed for existing chunk'},{status:409});
      return Response.json({ok:true,alreadyImported:true,checksum,bytes:raw.length});
    }
    const upload=await fetch(base+'/storage/v1/object/classroom-private/'+path,{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':binary?payload.mime:'application/json','x-upsert':'true'},body:raw});
    if(!upload.ok)throw Error('Private archive upload failed: '+upload.status);
    const result=await rest('rpc/migration_apply_chunk','POST',{p_run:run,p_key:key,p_kind:kind,p_payload:binary?{id:payload.id,mime:payload.mime}:payload,p_checksum:checksum,p_path:path,p_bytes:raw.length});
    return Response.json({...result,checksum,bytes:raw.length});
  }catch(error){
    // Responses contain no source rows, account identifiers, or credentials.
    console.error('Migration chunk rejected',error instanceof Error?error.message:'Error');
    const message=error instanceof Error&&/^(Invalid|Missing|Database operation failed|Private archive upload failed)/.test(error.message)?error.message:'Import failed; retry this chunk or inspect the private migration log.';
    return Response.json({ok:false,error:message},{status:400});
  }
});
