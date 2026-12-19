import {createHash,createHmac,randomBytes} from 'node:crypto';
import {createProfiles,clearOldMatchingSettings} from './profiles.js';
import {applyRecoilDrawCorrections} from './match-corrections.js';
import {applyRecordedMatchVoids,COCO_VOID_BATCH} from './match-voids.js';
import {applyWinRewardReview,applyWinRewardReview20,legacyRatingFloor} from './rating-policy.js';
import {applyWinRewardReviewV3} from './rating-policy-v3.js';
import {ratingFloor} from '../src/ladder.js';
import {applyRatingMinimum} from './rating-minimum.js';
import {applyRecentResultsMigration} from './recent-results-migration.js';
import {applyRecentResultsWindow20} from './recent-results-window20.js';
import {trimHistories} from './history.js';
const vault='https://manosaba-pokemon.vercel.app/api/profile-store';
const digest=s=>createHash('sha256').update(s).digest('hex');
export function openPersistence(send=fetch,{retryClock=Date.now,claimWriter=false,onStaleWriter}={}){
 const proofs=new Map(),profiles={};
 let ready=false,loading,etag=null,previous=null,pending,saving,retry,failed=false,retryAt=0;
 // Each deployed instance has exactly one credential; never change it on an
 // ordinary network retry or a transient storage outage.
 const writerToken=claimWriter?randomBytes(32).toString('hex'):null;
 let conflictSealed=false;
 async function request(args){
  const secret=randomBytes(32).toString('hex'),body=JSON.stringify(args);
  proofs.set(secret,digest(body));
  try{
   const headers={authorization:'Bearer '+secret,'content-type':'text/plain; charset=utf-8'};
   // Keep the profile vault protected; only the Render server receives this bypass.
   if(process.env.VERCEL_AUTOMATION_BYPASS_SECRET)headers['x-vercel-protection-bypass']=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
   const shared=process.env.PROFILE_STORE_HMAC_SECRET;
   if(shared){
    if(!/^[a-f0-9]{64}$/i.test(shared))throw Error('Invalid profile HMAC secret configuration');
    const time=String(Date.now());
    headers['x-profile-proof-time']=time;
    headers['x-profile-proof-signature']=createHmac('sha256',Buffer.from(shared,'hex')).update(time+'.'+body).digest('hex');
   }
   // Reads can be retried safely after an intermittent 5xx or timeout.
   // Writes are NOT blindly replayed: drain() verifies whether their commit
   // already landed before deciding how to recover.
   const tries=args.action==='load'?2:1;
   for(let attempt=0;attempt<tries;attempt++){
    try{
     const res=await send(vault,{method:'POST',body,headers,signal:AbortSignal.timeout(45000),redirect:'error'});
     if(!res.ok){
      if(attempt+1<tries&&[502,503,504].includes(res.status))continue;
      throw Error('Snapshot HTTP '+res.status);
     }
     return await res.json();
    }catch(e){
     if(attempt+1>=tries||e.message?.startsWith('Snapshot HTTP '))throw e;
     console.warn('Transient profile storage read failure; retrying once',e.name??'network');
    }
   }
  }finally{proofs.delete(secret)}
 }
 async function restore(){
  let snapshot=await request(writerToken?{action:'claim-writer',writerToken}:{action:'load'});
  if(snapshot.data!==null&&!snapshot.data?.players)throw Error('Invalid snapshot');
  const historicVoid=snapshot.data?.matchVoidUpdates?.[COCO_VOID_BATCH];
  const ratingUndoId='selected-coco-rating-preserved-20261213-v2';
  if(historicVoid&&!historicVoid.ratingPreserved&&!snapshot.data.matchVoidUpdates?.[ratingUndoId]){
   const undo=await request({action:'void-rating-restore'});
   console.info('Historical void rating preservation',JSON.stringify({
    correctedPlayers:undo.corrected??0,matchedVoids:undo.voided??null,already:!!undo.already
   }));
   snapshot=await request({action:'load'});
  }
  // Report only safe migration totals, never a player name, profile key, ID or row.
  const persistedVoid=snapshot.data?.matchVoidUpdates?.[COCO_VOID_BATCH];
  console.info('Historical match void persisted status',JSON.stringify({
   applied:!!persistedVoid,
   voided:persistedVoid?.voidedMatches?.length??null,
   affectedPlayers:persistedVoid?.affectedPlayers??null,
   skippedIncomplete:persistedVoid?.skippedIncomplete??null,
   skippedUnaligned:persistedVoid?.skippedUnaligned??null,
   skippedCounters:persistedVoid?.skippedCounters??null
  }));
  const base=applyRatingMinimum(applyRecoilDrawCorrections(snapshot.data));
  // Old migrations retain their original rank boundaries. The new award
  // review adds win rewards and refunds recorded losses above the new cap.
  const legacy=applyWinRewardReview(base,legacyRatingFloor);
  const reviewed=applyWinRewardReviewV3(applyWinRewardReview20(legacy),ratingFloor);
  // Truncate legacy 50-entry rolling windows BEFORE validating against 20.
  let corrected=applyRecordedMatchVoids(applyRecentResultsMigration(applyRecentResultsWindow20(reviewed)));
  // Reuse the backed-up migration path without mutating the original snapshot.
  const clean=structuredClone(corrected);
  if(clearOldMatchingSettings(clean))corrected=clean;
  // Do not migrate the live ladder without a verified immutable backup.
  if(corrected!==snapshot.data){
   // Backfill the independent 20-result windows before enforcing the existing
   // storage budget, so added migration fields cannot displace ranked results.
   trimHistories(corrected);
   const archive={version:1,kind:'profile-recovery',capturedAt:Date.now(),etag:snapshot.etag,states:{previous:snapshot.data}};
   const backup=await request({action:'backup',snapshot:archive});
   if(backup.digest!==digest(JSON.stringify(archive)))throw Error('Invalid migration backup receipt');
  }
  if(corrected!==snapshot.data){
   // Validate before the write, without allowing legacy usage backfills to
   // modify the exact migration snapshot. Expose no profiles until durable.
   const restored=createProfiles(structuredClone(corrected),save);
   const saved=await request({action:'save',etag:snapshot.etag,baseDigest:digest(JSON.stringify(snapshot.data)),db:corrected});
   if(!saved.etag)throw Error('Missing ETag');
   etag=saved.etag;previous=JSON.stringify(corrected);
   const voidReceipt=corrected.matchVoidUpdates?.[COCO_VOID_BATCH];
   if(voidReceipt&&!snapshot.data?.matchVoidUpdates?.[COCO_VOID_BATCH])console.info('Historical match void migration',JSON.stringify({voided:voidReceipt.voidedMatches.length,players:voidReceipt.affectedPlayers,skippedIncomplete:voidReceipt.skippedIncomplete,skippedUnaligned:voidReceipt.skippedUnaligned,skippedCounters:voidReceipt.skippedCounters,ambiguousNamedDuels:voidReceipt.ambiguousNamedDuels}));
   Object.assign(profiles,restored);ready=true;return;
  }
  etag=snapshot.etag;previous=JSON.stringify(snapshot.data);
  // Only an already-existing rolling match window is eligible for this
  // additive migration. Legacy rating migrations and empty histories must
  // not trigger an extra startup write.
  const beforeWindow=snapshot.data?.usage?.recent100;
  const priorWindow=JSON.stringify(beforeWindow??[]);
  Object.assign(profiles,createProfiles(snapshot.data,save));
  if(beforeWindow?.length&&JSON.stringify(snapshot.data?.usage?.recent100??[])!==priorWindow){
   const restoredWindow=structuredClone(snapshot.data);
   trimHistories(restoredWindow);
   save(restoredWindow);
  }
  ready=true;
 }
 // Archive every unsaved local state before retiring an outdated server.
 // Each state is archived separately to obey the 3MB request-size limit.
 async function sealConflict(remote){
  if(conflictSealed)return;
  const values={previous,pending,uncertain,live:remote};
  const done=new Set();
  for(const [key,value] of Object.entries(values)){
   if(!value)continue;
   let db;
   try{db=typeof value==='string'?JSON.parse(value):value}catch{continue}
   if(!db?.players||db.version!==1)continue;
   const fingerprint=digest(JSON.stringify(db));
   if(done.has(fingerprint))continue;
   done.add(fingerprint);
   const snapshot={version:1,kind:'profile-recovery',capturedAt:Date.now(),etag,states:{[key]:db}};
   const confirmation=await request({action:'backup',snapshot});
   if(confirmation.digest!==digest(JSON.stringify(snapshot)))throw Error('Writer conflict backup was not verified');
  }
  conflictSealed=true;
  console.error('Retiring stale profile writer after verified private snapshot backups');
  await onStaleWriter?.();
 }
 // Only send one snapshot at a time. Coalesce later changes. If the response
 // got lost, verify what was committed before trying to replace it.
 async function drain(){
  while(pending){
   const db=pending;
   const content=JSON.stringify(db);
   if(failed){
    const check=await request({action:'load'});
    const stored=JSON.stringify(check.data);
    if(stored!==previous&&stored!==content&&stored!==uncertain){
     await sealConflict(check.data);
     throw Error('Profile database changed on another instance; unsaved states archived');
    }
    etag=check.etag;previous=stored;failed=false;retryAt=0;
    if(stored===content){if(pending===db)pending=null;continue}
   }
   uncertain=content;
   let saved;
   try{saved=await request({action:'save',etag,baseDigest:digest(previous??'null'),db})}
   catch(e){
    if(e.message==='Snapshot HTTP 409'){
     const latest=await request({action:'load'});
     const remote=JSON.stringify(latest.data);
     if(remote===content){saved={etag:latest.etag}}
     else if(remote===previous){
      // The conditional storage ETag moved without modifying the payload.
      etag=latest.etag;
      saved=await request({action:'save',etag,baseDigest:digest(previous??'null'),db});
     }else{
      await sealConflict(latest.data);
      throw Error('Snapshot conflict with another writer; unsaved states archived');
     }
    }else throw e;
   }
   if(!saved.etag)throw Error('Missing ETag');
   etag=saved.etag;previous=content;uncertain=null;
   if(pending===db)pending=null;
  }
 }
 let uncertain=null;
 function run(){
  if(saving)return saving;
  if(failed&&retryClock()<retryAt)return Promise.resolve();
  clearTimeout(retry);
  saving=drain().catch(e=>{
   failed=true;retryAt=retryClock()+12000;console.error('Profile save retry',e.message);
   retry=setTimeout(run,12050);retry.unref();
  }).finally(()=>{saving=null;if(pending&&!failed)run()});
  return saving;
 }
 function save(db){pending=db;void run()}
 async function initialize(){
  if(ready)return;
  loading??=restore().finally(()=>{loading=null});
  return loading;
 }
 async function handlePersistence(req,res){
  const path=req.url.split('?')[0];
  if(path==='/internal/prove'){
   const secret=req.headers.authorization?.replace(/^Bearer /,'');
   const valid=req.method==='POST'&&proofs.has(secret)&&proofs.get(secret)===req.headers['x-request-digest'];
   if(valid)proofs.delete(secret);
   res.writeHead(valid?204:403,{'Cache-Control':'no-store'});res.end();return true;
  }
  if(path==='/health')res.setHeader('X-Profile-Storage',!ready?'idle':failed?'retry':pending?'saving':'ready');
  if(req.method==='POST'&&(path==='/profile'||path==='/avoid-opponent'||path==='/queue'||path==='/history'||path==='/transfer/create'||path==='/transfer/redeem'||path==='/party-sync/load'||path==='/party-sync/save')||req.method==='GET'&&(path==='/admin/users'||path==='/admin/history'||path==='/admin/parties'||path==='/admin/ability-usage'||path==='/usage'||path==='/leaderboard')){
   if(!ready){
    try{await initialize()}catch(e){console.error('Profile restore failed',e.message);throw e}
   }
   if(failed){
    // A healthy storage service should not require a full Render redeploy
    // just because a previous write timed out. Recheck a pending write once
    // its normal retry window has elapsed, before failing the user request.
    if(pending&&retryClock()>=retryAt)await run();
    if(failed)throw Error('Profile storage currently unavailable');
   }
  }
  return false;
 }
 const archiveMatch=async (archive,scope)=>{
  const res=await request({action:'match-archive-save',archive,...(scope?{scope}:{})});
  if(res.digest!==digest(JSON.stringify(archive)))throw Error('Invalid match archive receipt');
  return res;
 };
 const readMatchArchive=async id=>(await request({action:'match-archive-read',id})).archive;
 const listMatchArchives=async cursor=>(await request({action:'match-archive-list',cursor}));
 const archiveOwnerMatch=archive=>archiveMatch(archive,'owner');
 const readOwnerArchive=async id=>(await request({action:'match-archive-read',scope:'owner',id})).archive;
 const listOwnerArchives=async cursor=>request({action:'match-archive-list',scope:'owner',cursor});
 return {profiles,initialize,handlePersistence,archiveMatch,readMatchArchive,listMatchArchives,archiveOwnerMatch,readOwnerArchive,listOwnerArchives,flush:async()=>{if(pending)await run();return !pending}};
}


