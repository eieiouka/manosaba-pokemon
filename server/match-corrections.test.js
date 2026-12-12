import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applyRecoilDrawCorrections,RECOIL_DRAW_CORRECTION_BATCH_ID,RECOIL_DRAW_CORRECTIONS} from './match-corrections.js';
import {createProfiles} from './profiles.js';
import {openPersistence} from './persistence.js';
import {encodePartyBundle} from './party-sync.js';
import {exportPartyBundle} from '../src/build-storage.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
const correctedAt=Date.UTC(2026,11,12,1);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const partySync={revision:3,packed:encodePartyBundle(exportPartyBundle({getItem:()=>null})).packed};
// This fixture's corrected target win is 17 -> 19 under the legacy review ->
// 23 under the current review. Its later win is 8 -> 9 -> the minimum 12.
// Startup also raises the previously minimum-12 later win to 15 (+3) on both sides.
const expectedStartupRating=(db,account)=>db.players[account.hash].rating+(account.role==='winner'?29:-9);

// Only the public correction guards are reused. Accounts, other matches,
// counters, current names and builds are synthetic; no live profile is copied.
function fixture(){
 const db={version:1,players:{},usage:{version:1,matches:7,since:1,updatedAt:20,
  historyBackfilled:true,recoveryFiltered:true,characters:{arisa:{included:3,selected:2,moves:{'フレアドライブ':1}}}}};
 const accounts=[];
 for(const [index,correction] of RECOIL_DRAW_CORRECTIONS.entries()){
  for(const role of ['winner','loser']){
   const guard=correction[role],other=correction[role==='winner'?'loser':'winner'];
   const key=(accounts.length+1).toString(16).repeat(64);
   const target={...structuredClone(guard),id:correction.id,finishedAt:correction.finishedAt,turns:correction.turns,
    mode:'ranked',outcome:'draw',reason:'対戦終了',opponentTeam:[...other.ownTeam],opponentSelection:[...other.ownSelection],
    ownBuilds:guard.ownTeam.map(id=>({id,item:null,moves:['たいあたり']}))};
   const later={...structuredClone(target),id:`later-${index}-${role}`,finishedAt:target.finishedAt+1,
    outcome:'win',ratingBefore:target.ratingAfter,ratingAfter:target.ratingAfter+8,ratingChange:8};
   const sameTime={...structuredClone(target),id:`same-time-${index}-${role}`,mode:'private',outcome:'win',
    ratingBefore:target.ratingAfter,ratingAfter:target.ratingAfter,ratingChange:null};
   const older={...structuredClone(target),id:`older-${index}-${role}`,finishedAt:target.finishedAt-1,
    outcome:'loss',ratingBefore:target.ratingBefore+8,ratingAfter:target.ratingBefore,ratingChange:-8};
   db.players[hash(key)]={nickname:`改名した${role==='winner'?'勝者':'敗者'}${index+1}`,
    rating:later.ratingAfter,wins:5,losses:6,draws:2,history:[later,sameTime,target,older],partySync:structuredClone(partySync)};
   accounts.push({key,hash:hash(key),role,index,correction});
  }
 }
 const unrelatedKey='f'.repeat(64),unrelatedHash=hash(unrelatedKey);
 db.players[unrelatedHash]={nickname:'無関係な利用者',rating:1100,wins:3,losses:1,draws:0,history:[]};
 return {db,accounts,unrelatedHash};
}

test('authorized recoil corrections change both exact draws, ranked counters and current ratings atomically',()=>{
 const {db,accounts,unrelatedHash}=fixture(),original=structuredClone(db);
 const result=applyRecoilDrawCorrections(db,correctedAt);
 assert.notEqual(result,db);
 assert.deepEqual(db,original,'the input snapshot remains untouched');
 for(const account of accounts){
  const before=original.players[account.hash],after=result.players[account.hash],winning=account.role==='winner';
  const target=after.history.find(row=>row.id===account.correction.id),delta=winning?17:-17,adjustment=winning?16:-16;
  assert.equal(target.outcome,winning?'win':'loss');
  assert.equal(target.ratingBefore,account.correction[account.role].ratingBefore);
  assert.equal(target.ratingChange,delta);
  assert.equal(target.ratingAfter,target.ratingBefore+delta);
  assert.equal(after.rating,before.rating+adjustment);
  assert.equal(after.wins,before.wins+(winning?1:0));
  assert.equal(after.losses,before.losses+(winning?0:1));
  assert.equal(after.draws,before.draws-1);
  assert.equal(after.wins+after.losses+after.draws,before.wins+before.losses+before.draws);
  assert.equal(after.nickname,before.nickname,'renames do not change match identity');
  assert.deepEqual(after.partySync,before.partySync);
  assert.equal(after.history.length,before.history.length);
 }
 assert.deepEqual(result.players[unrelatedHash],original.players[unrelatedHash]);
 assert.deepEqual(result.usage,original.usage,'a result correction is not another played match');
 const receipt=result.resultCorrections[RECOIL_DRAW_CORRECTION_BATCH_ID];
 assert.equal(receipt.appliedAt,correctedAt);
 assert.deepEqual(receipt.matches.map(row=>row.id),RECOIL_DRAW_CORRECTIONS.map(row=>row.id));
 for(const account of accounts){
  const audit=receipt.matches[account.index][account.role],before=original.players[account.hash],after=result.players[account.hash];
  assert.equal(audit.outcome,account.role==='winner'?'win':'loss');
  assert.deepEqual(audit.player,{nickname:before.nickname,ratingBefore:before.rating,ratingAfter:after.rating,
   ratingAdjustment:account.role==='winner'?16:-16});
  assert.deepEqual(audit.before,{outcome:'draw',ratingBefore:before.history[2].ratingBefore,
   ratingAfter:before.history[2].ratingAfter,ratingChange:before.history[2].ratingChange});
 }
 const profiles=createProfiles(structuredClone(result));
 for(const account of accounts)assert.equal(profiles.get(account.key).rating,result.players[account.hash].rating);
 assert(!JSON.stringify(profiles.adminHistory()).includes('resultCorrections'));
});

test('historical offsets include newer equal-time and unrated rows while preserving later deltas and earlier history',()=>{
 const {db,accounts}=fixture(),result=applyRecoilDrawCorrections(db,correctedAt);
 for(const account of accounts){
  const before=db.players[account.hash],after=result.players[account.hash],adjustment=account.role==='winner'?16:-16;
  for(const index of [0,1]){
   const expected=structuredClone(before.history[index]);
   expected.ratingBefore+=adjustment;expected.ratingAfter+=adjustment;
   assert.deepEqual(after.history[index],expected);
  }
  assert.equal(after.history[1].ratingChange,null);
  assert.deepEqual(after.history[3],before.history[3]);
  assert.deepEqual(after.history[2].ownBuilds,before.history[2].ownBuilds);
  for(const key of ['id','finishedAt','turns','reason','ownTeam','ownSelection','opponentTeam','opponentSelection','opponent'])
   assert.deepEqual(after.history[2][key],before.history[2][key],key);
  for(let i=0;i<after.history.length-1;i++)assert.equal(after.history[i].ratingBefore,after.history[i+1].ratingAfter);
  assert.equal(after.rating,after.history[0].ratingAfter);
 }
});

test('correction receipt remains idempotent across reload and complete history pruning',()=>{
 const {db,accounts}=fixture(),result=applyRecoilDrawCorrections(db,correctedAt);
 assert.equal(applyRecoilDrawCorrections(result,correctedAt+1),result);
 const reloaded=JSON.parse(JSON.stringify(result));
 assert.equal(applyRecoilDrawCorrections(reloaded,correctedAt+2),reloaded);
 for(const player of Object.values(reloaded.players))player.history=[];
 const pruned=structuredClone(reloaded);
 assert.equal(applyRecoilDrawCorrections(reloaded,correctedAt+3),reloaded);
 assert.deepEqual(reloaded,pruned);
 for(const account of accounts)assert.equal(reloaded.players[account.hash].rating,result.players[account.hash].rating);
});

test('unrelated databases are no-ops even when names, times and scores resemble the affected games',()=>{
 assert.equal(applyRecoilDrawCorrections(null,correctedAt),null);
 const empty={version:1,players:{}};
 assert.equal(applyRecoilDrawCorrections(empty,correctedAt),empty);
 const {db}=fixture();
 for(const player of Object.values(db.players))for(const row of player.history)row.id='unrelated-'+row.id;
 const original=structuredClone(db);
 assert.equal(applyRecoilDrawCorrections(db,correctedAt),db);
 assert.deepEqual(db,original);
});

test('partial or mismatched evidence aborts the entire batch without any input mutation',()=>{
 const cases={
  'one target side missing':(db,accounts)=>db.players[accounts[0].hash].history.splice(2,1),
  'second match wrong timestamp':(db,accounts)=>db.players[accounts[2].hash].history[2].finishedAt++,
  'second match wrong turn':(db,accounts)=>db.players[accounts[2].hash].history[2].turns++,
  'second match already decided without receipt':(db,accounts)=>db.players[accounts[2].hash].history[2].outcome='win',
  'second match different original rating':(db,accounts)=>db.players[accounts[2].hash].history[2].ratingBefore++,
  'second match different opponent':(db,accounts)=>db.players[accounts[2].hash].history[2].opponent.nickname='別の人',
  'second match not ranked':(db,accounts)=>db.players[accounts[2].hash].history[2].mode='private',
  'second match different opposing selection':(db,accounts)=>db.players[accounts[2].hash].history[2].opponentSelection=[],
  'negative draw counter would result':(db,accounts)=>db.players[accounts[2].hash].draws=0,
  'current rating adjustment would overflow':(db,accounts)=>db.players[accounts[2].hash].rating=Number.MAX_SAFE_INTEGER,
  'third participant has the same target id':(db,accounts,unrelatedHash)=>db.players[unrelatedHash].history=[structuredClone(db.players[accounts[2].hash].history[2])]
 };
 for(const [label,alter] of Object.entries(cases)){
  const {db,accounts,unrelatedHash}=fixture();alter(db,accounts,unrelatedHash);
  const original=structuredClone(db);
  assert.throws(()=>applyRecoilDrawCorrections(db,correctedAt),undefined,label);
  assert.deepEqual(db,original,label);
 }
});

test('a malformed correction receipt cannot hide inconsistent or incomplete correction state',()=>{
 const {db}=fixture(),result=applyRecoilDrawCorrections(db,correctedAt);
 delete result.resultCorrections[RECOIL_DRAW_CORRECTION_BATCH_ID].matches[0].winner;
 const original=structuredClone(result);
 assert.throws(()=>applyRecoilDrawCorrections(result,correctedAt+1));
 assert.deepEqual(result,original);
});

test('startup waits for one durable correction snapshot before exposing profiles to concurrent requests',async()=>{
 const {db,accounts}=fixture();let stored=structuredClone(db),etag='before',saves=0,loads=0;
 const started=deferred(),permit=deferred();
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load'){loads++;return Response.json({data:stored,etag})}
  if(request.action==='backup'){
    assert.deepEqual(request.snapshot.states.previous,stored);
    return Response.json({digest:hash(JSON.stringify(request.snapshot))});
   }
   assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(stored)));
  started.resolve();await permit.promise;
  stored=structuredClone(request.db);etag='after';saves++;
  return Response.json({etag});
 };
 const store=openPersistence(send);let historyReturned=false,profileReturned=false;
 const history=store.handlePersistence({url:'/history',method:'POST'},{}).then(()=>{historyReturned=true});
 await Promise.race([started.promise,history.then(()=>{throw Error('Startup returned before saving corrections')})]);
 const profile=store.handlePersistence({url:'/profile',method:'POST'},{}).then(()=>{profileReturned=true});
 await Promise.resolve();
 assert.equal(historyReturned,false);assert.equal(profileReturned,false);
 assert.equal(store.profiles.get,undefined);
 assert.deepEqual(stored,db);
 permit.resolve();await Promise.all([history,profile]);
 assert.equal(saves,1);assert.equal(loads,1);assert(await store.flush());
 assert(stored.resultCorrections[RECOIL_DRAW_CORRECTION_BATCH_ID]);
 for(const account of accounts)assert.equal(store.profiles.get(account.key).rating,expectedStartupRating(db,account));
 const receipt=structuredClone(stored.resultCorrections);
 store.profiles.register(accounts[0].key,'更に改名した勝者');assert(await store.flush());
 assert.equal(saves,2,'an ordinary profile update is saved separately');
 assert.deepEqual(stored.resultCorrections,receipt,'ordinary writes retain the durable correction receipt');
 const restarted=openPersistence(send);
 await restarted.handlePersistence({url:'/history',method:'POST'},{});
 assert.equal(saves,2,'a restart must not save the same correction again');
 for(const account of accounts)assert.deepEqual(restarted.profiles.get(account.key),store.profiles.get(account.key));
});

test('a lost save response retries from the durable receipt without applying correction twice',async()=>{
 const {db,accounts}=fixture();let stored=structuredClone(db),etag='before',saves=0;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data:stored,etag});
  if(request.action==='backup'){
    assert.deepEqual(request.snapshot.states.previous,stored);
    return Response.json({digest:hash(JSON.stringify(request.snapshot))});
   }
   assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(stored)));
  stored=structuredClone(request.db);etag='saved-but-response-lost';saves++;
  throw Error('simulated response lost after durable save');
 };
 const store=openPersistence(send);
 await assert.rejects(store.handlePersistence({url:'/history',method:'POST'},{}));
 assert.equal(store.profiles.get,undefined);
 assert.equal(saves,1);assert(stored.resultCorrections[RECOIL_DRAW_CORRECTION_BATCH_ID]);
 await store.handlePersistence({url:'/history',method:'POST'},{});
 assert.equal(saves,1);
 for(const account of accounts)assert.equal(store.profiles.get(account.key).rating,expectedStartupRating(db,account));
 const restarted=openPersistence(send);
 await restarted.handlePersistence({url:'/profile',method:'POST'},{});
 assert.equal(saves,1);
 for(const account of accounts)assert.deepEqual(restarted.profiles.get(account.key),store.profiles.get(account.key));
});

test('a rejected correction save exposes no profiles and safely recomputes from the unchanged snapshot',async()=>{
 const {db,accounts}=fixture();let stored=structuredClone(db),etag='before',accept=false,saves=0;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data:stored,etag});
  if(request.action==='backup'){
    assert.deepEqual(request.snapshot.states.previous,stored);
    return Response.json({digest:hash(JSON.stringify(request.snapshot))});
   }
   assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(stored)));
  if(!accept)return new Response(null,{status:503});
  stored=structuredClone(request.db);etag='saved';saves++;
  return Response.json({etag});
 };
 const store=openPersistence(send);
 await assert.rejects(store.handlePersistence({url:'/history',method:'POST'},{}));
 assert.equal(store.profiles.get,undefined);assert.deepEqual(stored,db);
 accept=true;await store.handlePersistence({url:'/history',method:'POST'},{});
 assert.equal(saves,1);
 for(const account of accounts)assert.equal(store.profiles.get(account.key).rating,expectedStartupRating(db,account));
});
