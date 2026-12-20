const DAYMAX=9999999999999;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const keyPattern=/^\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const archiveOrderPrefix='ladder/top3-order/';
export const archiveOrderPath=archive=>archiveOrderPrefix+String(DAYMAX-archive.finishedAt).padStart(13,'0')+'-'+archive.id.toLowerCase()+'.json';
const filename=(b,prefix)=>b.pathname.slice(prefix.length).replace(/\.json$/,'');
const timestamp=key=>DAYMAX-Number(key.slice(0,13));
export async function allArchiveBlobs(list,prefix){
 const blobs=[];let cursor;
 do{
  const page=await list({prefix,limit:1000,...(cursor?{cursor}:{})});
  blobs.push(...page.blobs);
  if(!page.hasMore)break;
  if(!page.cursor||page.cursor===cursor)throw Error('Archive pagination did not advance');
  cursor=page.cursor;
 }while(true);
 return blobs;
}
// A keyset cursor is stable even if fresh matches arrive between page requests.
export function chronologicalArchivePage(blobs,indexBlobs,prefix,ownerScope,cursor,limit=100){
 const exact=new Map(indexBlobs.map(b=>filename(b,archiveOrderPrefix)).filter(k=>keyPattern.test(k)).map(k=>[k.slice(14),timestamp(k)]));
 const rows=blobs.map(b=>{
  const id=filename(b,prefix),finishedAt=ownerScope&&keyPattern.test(id)?timestamp(id):exact.get(id);
  return {id,uploadedAt:b.uploadedAt,size:b.size,...(finishedAt===undefined?{}:{finishedAt}),time:finishedAt??new Date(b.uploadedAt).getTime()};
 }).filter(b=>(ownerScope?keyPattern:idPattern).test(b.id)&&Number.isFinite(b.time));
 const compare=(a,b)=>b.time-a.time||a.id.localeCompare(b.id);
 rows.sort(compare);
 let after=rows;
 if(cursor){
  let key;
  try{key=JSON.parse(Buffer.from(cursor,'base64url').toString())}catch{throw Error('Invalid archive cursor')}
  if(!Number.isSafeInteger(key?.time)||typeof key.id!=='string'||!(ownerScope?keyPattern:idPattern).test(key.id))throw Error('Invalid archive cursor');
  after=rows.filter(r=>compare(r,key)>0);
 }
 const page=after.slice(0,limit),hasMore=after.length>limit;
 const last=page.at(-1);
 return {archives:page.map(({time,...r})=>r),total:rows.length,
  cursor:hasMore?Buffer.from(JSON.stringify({time:last.time,id:last.id})).toString('base64url'):null,hasMore};
}
