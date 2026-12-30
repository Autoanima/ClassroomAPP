const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../supabase/functions/classroom-import/validate.mjs');
const sheet=()=>({spreadsheetId:'book',spreadsheetName:'Class',sheetId:1,sheetName:'Leave',timezone:'Asia/Taipei',capturedAt:'2026-12-30T00:00:00Z',startRow:1,totalRows:3,totalColumns:2,values:[['key',{$type:'date',value:'2026-12-01T00:00:00Z'}]]});
test('migration preserves dates, strings, numeric and boolean cell types',async()=>{
  const {validatePayload}=await modulePromise,p=sheet();p.values.push([0,false],['001','']);
  assert.equal(validatePayload('sheet',p),p);
});
test('migration rejects out-of-bounds chunks and unexpected cell objects',async()=>{
  const {validatePayload}=await modulePromise;
  const p=sheet();p.startRow=4;assert.throws(()=>validatePayload('sheet',p));
  p.startRow=1;p.values[0][0]={secret:true};assert.throws(()=>validatePayload('sheet',p));
});
test('migration validates manifest identities and property string values',async()=>{
  const {validatePayload}=await modulePromise,f={id:'f',name:'photo.jpg',mime:'image/jpeg',size:5,modified:'2026-12-01T00:00:00Z'};
  assert.throws(()=>validatePayload('manifest',{files:[f,f]}));
  assert.throws(()=>validatePayload('settings',{config:{},properties:{a:{bad:true}}}));
  assert.equal(validatePayload('manifest',{files:[f]}).files.length,1);
});
