export function mapStrings(value,fn){return typeof value==='string'?fn(value):Array.isArray(value)?value.map(x=>mapStrings(x,fn)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,x])=>[key,mapStrings(x,fn)])):value;}
export function canonicalFileLinks(value,endpoint,files){
  const escaped=endpoint.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp(escaped+'\\?[A-Za-z0-9_=%&.\\-]+','g');
  return mapStrings(value,text=>text.includes(endpoint)?text.replace(pattern,link=>{
    const url=new URL(link),id=url.searchParams.get('id');
    return url.searchParams.get('kind')==='file'&&files.some(f=>f.id===id)?'__CLASSROOM_FILE__'+id+'__':link;
  }):text);
}
export function canLinkFile(id,snapshot,teacher){
  const file=snapshot.files.find(f=>f.id===id&&!f.trashed&&f.storage_path);
  if(!file)return false;
  if(teacher)return true;
  const folder=snapshot.folders.find(f=>f.id===file.folder_id);
  // Leave cards continue to use the owner/teacher-checked getLeaveCard action.
  // A pasted ID in a public message must never turn into a private-card URL.
  return folder?.name!=='請假卡'&&(/^image\//.test(file.mime)||file.mime==='application/pdf');
}
export function retiredGoogleImage(file,folderId,incomingIds){
  return file.folder_id===folderId&&/^image\//.test(file.mime)&&!/^[a-f0-9]{8}-[a-f0-9-]{27}$/i.test(file.id)&&!incomingIds.has(file.id);
}
