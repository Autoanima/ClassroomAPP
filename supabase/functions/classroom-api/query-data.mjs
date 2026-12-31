// Bounded database reads preserve original row identities and never discard history.
const leanActions=new Set(['bootstrap','login','staffLogin','stuLogin','guestLogin','ping','getStudents','getRoster','getSeats','getDuty','cleanLeaves']);
export const needsFileManifest=action=>!leanActions.has(action);
export async function readSheetPages(rpc,id,start=1,end=Infinity){
  const rows=[];let after=start-1;
  while(after<end){
    const limit=Math.min(500,end-after),page=await rpc('classroom_sheet_page',{p_id:id,p_after:after,p_limit:limit,p_until:Number.isFinite(end)?end:null});
    rows.push(...page);
    if(page.length<limit)break;
    const last=page.at(-1)?.row;if(!(last>after))throw Error('Invalid worksheet cursor');after=last;
  }
  return rows;
}
export async function readMailPages(rpc,id,filter){
  if(!filter||!['to','from','id'].some(k=>typeof filter[k]==='string'&&filter[k]))throw Error('Mail queries require a scope');
  const rows=[];let after=0;
  for(;;){
    const page=await rpc('classroom_mail_page',{p_id:id,p_filter:filter,p_after:after,p_limit:500});rows.push(...page);
    if(page.length<500)break;
    const last=page.at(-1)?.row;if(!(last>after))throw Error('Invalid mail cursor');after=last;
  }
  return rows;
}
export function mailMatches(cells,filter){
  const value=cells[0];if(value?.$type!=='date'||!Number.isFinite(Date.parse(value.value)))return false;
  return (!filter.to||String(cells[2])===filter.to)&&(!filter.from||String(cells[1])===filter.from)&&(!filter.id||String(cells[4])===filter.id)&&(!filter.since||Date.parse(value.value)>=Date.parse(filter.since));
}
