const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
test('HTTP handler reuses its snapshot, refreshes only on a conflict, and denies unauthenticated reads',async()=>{
 const originalFetch=global.fetch,originalDeno=global.Deno;let handler,conflict=false,commits=0;const calls=[];
 const snapshot={runtime:{active:true,revision:1},config:{TOKEN:'teacher-test',TEACHER_NAME:'Teacher',SHEET_ID:'book',TIMEZONE:'Asia/Taipei'},properties:{},cache:{},books:[{id:'book',name:'Class',timezone:'Asia/Taipei'}],sheets:[],files:[],folders:[]};
 global.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://database.test':'test-key'},serve:fn=>{handler=fn;}};
 global.fetch=async(url,options)=>{
  const name=new URL(url).pathname,payload=options.body?JSON.parse(options.body):null;calls.push({name,payload});
  if(name.endsWith('/classroom_snapshot_v2'))return Response.json(snapshot);
  if(name.endsWith('/app_requests'))return Response.json([]);
  if(name.endsWith('/classroom_commit')){commits++;return Response.json(conflict&&commits===1?{conflict:true}:{response:payload.p_response});}
  if(name.endsWith('/classroom_sheet_page'))return Response.json([]);
  throw Error('Unexpected database request '+name);
 };
 try{
  await import('../supabase/functions/classroom-api/index.ts');
  async function request(body){return (await handler(new Request('https://app.test',{method:'POST',body:JSON.stringify(body)}))).json();}
  assert.equal((await request({action:'ping',token:'teacher-test'})).ok,true);
  assert.equal(calls.filter(x=>x.name.endsWith('classroom_snapshot_v2')).length,1);assert.equal(calls[0].payload.p_include_files,false);
  calls.length=0;const denied=await request({action:'getMail',token:'wrong'});assert.equal(denied.ok,false);assert.equal(calls.length,1);
  calls.length=0;conflict=true;const id=randomUUID();
  const saved=await request({action:'saveFeatureNote',token:'teacher-test',text:'test',id:randomUUID(),_requestId:id});
  assert.equal(saved.ok,true);assert.equal(saved.notes.length,1);assert.equal(commits,2);
  assert.equal(calls.filter(x=>x.name.endsWith('classroom_snapshot_v2')).length,2);
  const writes=calls.filter(x=>x.name.endsWith('classroom_commit'));assert.equal(writes[0].payload.p_request,id);assert.equal(writes[1].payload.p_request,id);assert.deepEqual(writes[0].payload.p_changes,writes[1].payload.p_changes);
 }finally{global.fetch=originalFetch;global.Deno=originalDeno;}
});
