// Private single-writer snapshot for the Render match server. No browser can
// request the ladder directly. Both load and commit need a fresh, single-use
// proof checked against the fixed live match host over HTTPS.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {get,head,put,list} from '@vercel/blob';
const file='ladder/v1.json';
const archivePrefix='ladder/top3/';
const matchId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const archivePath=id=>archivePrefix+id.toLowerCase()+'.json';
const verifier='https://manosaba-pokemon-online.onrender.com/internal/prove';
const digest=db=>createHash('sha256').update(JSON.stringify(db)).digest('hex');
const sameTag=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.replace(/^"|"$/g,'')===b.replace(/^"|"$/g,'');
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
// Recovery is an archive, not a restore or a migration. Check the stable core
// schema without normalizing names, histories, usage or older extension fields.
function recoveryDatabase(value){
 if(!record(value)||value.version!==1||!record(value.players))return false;
 return Object.entries(value.players).every(([key,player])=>/^[0-9a-f]{64}$/i.test(key)&&record(player)&&
  typeof player.nickname==='string'&&Number.isSafeInteger(player.rating)&&
  ['wins','losses','draws'].every(field=>Number.isSafeInteger(player[field])&&player[field]>=0)&&
  (player.history===undefined||Array.isArray(player.history)));
}
function recoverySnapshot(snapshot){
 const fields=new Set(['version','kind','capturedAt','etag','states']);
 if(!record(snapshot)||Object.keys(snapshot).some(key=>!fields.has(key))||snapshot.version!==1||snapshot.kind!=='profile-recovery'||
  !Number.isSafeInteger(snapshot.capturedAt)||snapshot.capturedAt<0||
  !(snapshot.etag===null||typeof snapshot.etag==='string'&&snapshot.etag.length>0&&snapshot.etag.length<=1024)||!record(snapshot.states))return false;
 const entries=Object.entries(snapshot.states),allowed=new Set(['previous','pending','uncertain','live']);
 if(!entries.length||entries.some(([key])=>!allowed.has(key)))return false;
 let hasDatabase=false;
 for(const [,raw] of entries){
  let value=raw;
  if(typeof raw==='string'){try{value=JSON.parse(raw)}catch{return false}}
  if(value===null)continue;
  if(!recoveryDatabase(value))return false;
  hasDatabase=true;
 }
 return hasDatabase;
}
async function readMetadata(){
 try{return await head(file)}
 catch(e){if(e?.name==='BlobNotFoundError'||e?.constructor?.name==='BlobNotFoundError')return null;throw e}
}
// The CDN response ETag can differ from the storage API's write ETag.
// Bracket an uncached read with two storage metadata reads, using only the
// authoritative storage ETag for conditional writes. On a mismatch between
// CDN and metadata, confirm the bytes with another uncached read.
async function readSnapshot(){
 for(let attempt=0;attempt<3;attempt++){
  const before=await readMetadata();
  const obj=await get(file,{access:'private',useCache:false});
  if(!before&&!obj){
   if(!await readMetadata())return {data:null,etag:null};
   continue;
  }
  if(!before||!obj||!obj.stream||!before.etag)continue;
  const data=await new Response(obj.stream).json();
  const after=await readMetadata();
  if(!after||!sameTag(before.etag,after.etag))continue;
  if(!sameTag(after.etag,obj.blob?.etag)){
   const again=await get(file,{access:'private',useCache:false});
   if(!again?.stream)continue;
   const confirmed=await new Response(again.stream).json();
   const last=await readMetadata();
   if(!last||!sameTag(after.etag,last.etag)||digest(data)!==digest(confirmed))continue;
  }
  return {data,etag:after.etag};
 }
 throw Error('Snapshot changed during verified read');
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const token=req.headers.authorization;
 if(req.method!=='POST'||!/^Bearer [0-9a-f]{64}$/.test(token??'')){
  console.warn('Private profile API rejected: token-header-shape');
  return res.status(403).end();
 }
 const payload=req.body;
 let stage='verify';
 if(typeof payload!=='string'||payload.length>3000000)return res.status(400).end();
 try{
  const hash=createHash('sha256').update(payload).digest('hex');
  const shared=process.env.PROFILE_STORE_HMAC_SECRET;
  if(shared){
   // Signed request from the Render single-writer, with a short freshness window.
   const time=req.headers['x-profile-proof-time'],signature=req.headers['x-profile-proof-signature'];
   const now=Date.now(),stamp=Number(time);
   if(!/^[a-f0-9]{64}$/i.test(shared)||typeof time!=='string'||!/^\d{13}$/.test(time)||!Number.isSafeInteger(stamp)||
     Math.abs(now-stamp)>60000||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature)){
    console.warn('Private profile API rejected: signature-headers');
    return res.status(403).end();
   }
   const expected=createHmac('sha256',Buffer.from(shared,'hex')).update(time+'.'+payload).digest();
   if(!timingSafeEqual(expected,Buffer.from(signature,'hex'))){
    console.warn('Private profile API rejected: signature-mismatch');
    return res.status(403).end();
   }
  }else{
   const check=await fetch(verifier,{method:'POST',headers:{authorization:token,'x-request-digest':hash},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(check.status!==204)return res.status(403).end();
  }
  stage='parse';
  const {action,etag,db,baseDigest,snapshot,archive,id,cursor}=JSON.parse(payload);
  if(action==='match-archive-save'){
   if(!record(archive)||archive.version!==1||typeof archive.id!=='string'||!matchId.test(archive.id)||
      !Number.isSafeInteger(archive.finishedAt)||archive.finishedAt<0||
      !['対戦終了','降参','切断','時間切れ'].includes(archive.reason)||
      ![0,1,2].includes(archive.winner)||!Array.isArray(archive.players)||archive.players.length!==2||
      archive.players.some(p=>!record(p)||typeof p.nickname!=='string'||p.nickname.length>30||
       !Array.isArray(p.team)||p.team.length!==6||!Array.isArray(p.selection)||p.selection.length>3||
       !Array.isArray(p.builds)||p.builds.length>6)||
      !Array.isArray(archive.rounds)||archive.rounds.some(r=>!record(r)||
       !Number.isSafeInteger(r.turn)||r.turn<0||!Array.isArray(r.choices)||r.choices.length!==2)||
      JSON.stringify(archive).length>1900000)return res.status(400).end();
   const content=JSON.stringify(archive),pathname=archivePath(archive.id),checksum=digest(archive);
   stage='archive-write';
   try{await put(pathname,content,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json',cacheControlMaxAge:60})}
   catch(error){
    stage='archive-confirm';
    const existing=await get(pathname,{access:'private',useCache:false});
    if(!existing?.stream)throw error;
    if(await new Response(existing.stream).text()!==content)return res.status(409).json({error:'archive_conflict'});
   }
   return res.status(200).json({digest:checksum});
  }
  if(action==='match-archive-read'){
   if(typeof id!=='string'||!matchId.test(id))return res.status(400).end();
   stage='archive-read';
   const saved=await get(archivePath(id),{access:'private',useCache:false});
   return res.status(200).json({archive:saved?.stream?await new Response(saved.stream).json():null});
  }
  if(action==='match-archive-list'){
   if(cursor!==undefined&&(typeof cursor!=='string'||cursor.length>1024))return res.status(400).end();
   stage='archive-list';
   const page=await list({prefix:archivePrefix,limit:100,...(cursor?{cursor}:{})});
   return res.status(200).json({archives:page.blobs.map(b=>({id:b.pathname.slice(archivePrefix.length).replace(/\.json$/,''),uploadedAt:b.uploadedAt,size:b.size})),cursor:page.cursor??null,hasMore:page.hasMore});
  }
  if(action==='load'){
   stage='blob-read';
   return res.status(200).json(await readSnapshot());
  }
  if(action==='backup'){
   if(!recoverySnapshot(snapshot))return res.status(400).end();
   stage='backup-write';
   const content=JSON.stringify(snapshot),snapshotDigest=digest(snapshot),pathname='ladder/recovery/'+snapshotDigest+'.json';
   try{
    await put(pathname,content,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json',cacheControlMaxAge:60});
   }catch(error){
    // A retry after a lost response or a simultaneous identical request may
    // find the immutable object already present. Verify its exact bytes;
    // never overwrite it and never touch the current ladder snapshot.
    stage='backup-confirm';
    const existing=await get(pathname,{access:'private',useCache:false});
    if(!existing?.stream)throw error;
    if(await new Response(existing.stream).text()!==content)return res.status(409).json({error:'backup_conflict'});
   }
   return res.status(200).json({digest:snapshotDigest,pathname});
  }
  if(action!=='save'||!db?.players||db.version!==1||!(etag===null||typeof etag==='string'&&etag))return res.status(400).end();
  stage='blob-write';
  // Recover a lost success response or stale metadata only if the current
  // contents are the same base. Never disable the conditional overwrite.
  const current=await readSnapshot();
  if(current.data!==null&&digest(current.data)===digest(db))return res.status(200).json({etag:current.etag});
  const matchesBase=typeof baseDigest==='string'&&/^[a-f0-9]{64}$/.test(baseDigest)&&digest(current.data)===baseDigest;
  const baseSupplied=typeof baseDigest==='string';
  if(!(baseSupplied?matchesBase:etag===null&&current.etag===null||sameTag(etag,current.etag)))return res.status(409).json({error:'snapshot_conflict'});
  const result=await put(file,JSON.stringify(db),{access:'private',addRandomSuffix:false,contentType:'application/json',
   ...(current.etag?{allowOverwrite:true,ifMatch:current.etag}:{allowOverwrite:false}),cacheControlMaxAge:60});
  return res.status(200).json({etag:result.etag});
 }catch(e){
  // Do not log the request body, credentials or database contents.
  // Malformed JSON and storage errors can include excerpts of private data.
  if(stage==='parse'||stage.startsWith('backup')){
   console.error('Profile storage request failed',stage);
   return res.status(503).end();
  }
  const detail=String(e?.message??'').replace(/https?:\/\/\S+/g,'[url]').replace(/vercel_blob_\S+|Bearer\s+\S+|[0-9a-f]{64}/gi,'[redacted]').slice(0,240);
  console.error('Profile storage request failed',stage,e?.name,detail);
  return res.status(503).end();
 }
}
