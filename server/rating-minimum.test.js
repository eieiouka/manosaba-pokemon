import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applyRatingMinimum} from './rating-minimum.js';
import {openPersistence} from './persistence.js';
import {encodePartyBundle} from './party-sync.js';
import {exportPartyBundle} from '../src/build-storage.js';

const batchId='rating-minimum-900-20261212-v1';
const appliedAt=Date.UTC(2026,11,12,2);
const hash=value=>createHash('sha256').update(value).digest('hex');
const keys=['a','b','c','d'].map(char=>char.repeat(64));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const partySync={revision:2,packed:encodePartyBundle(exportPartyBundle({getItem:()=>null})).packed};
function fixture(ratings=[899,900,901]){
 return {version:1,players:Object.fromEntries(ratings.map((rating,i)=>[hash(keys[i]),{
  nickname:`本人${i}名言Bot`,rating,wins:3,losses:2,draws:1,partySync:structuredClone(partySync),
  history:[{id:`previous-game-${i}`,finishedAt:100,mode:'ranked',outcome:'loss',reason:'対戦終了',
   opponent:{nickname:'相手名言Bot',rank:'モンスターボール級4'},
   ownTeam:['hiro'],opponentTeam:['noa'],ownSelection:['hiro'],opponentSelection:['noa'],
   ownBuilds:[{id:'hiro',item:'band',moves:['ひかきぼう']}],turns:3,
   ratingBefore:1000,ratingAfter:984,ratingChange:-16}]
 }])),usage:{version:1,matches:1,since:100,updatedAt:100,recoveryFiltered:true,
  characters:{hiro:{included:1,selected:1,moves:{'ひかきぼう':1}}}},
  resultCorrections:{'previous-correction':{version:1,appliedAt:50,matches:[]}},
  ratingMinimumUpdates:{'previous-minimum-policy':{minimum:800,appliedAt:60,affectedPlayers:2}}};
}
function freeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.freeze(value);Object.values(value).forEach(freeze);
 }
 return value;
}
const initialize=store=>store.handlePersistence({url:'/profile',method:'POST'},{});

test('rating minimum corrects 899 while preserving 900 and 901',()=>{
 const db=fixture(),corrected=applyRatingMinimum(db,appliedAt);
 assert.notEqual(corrected,db);
 assert.deepEqual(keys.slice(0,3).map(key=>corrected.players[hash(key)].rating),[900,900,901]);
 assert.deepEqual(corrected.ratingMinimumUpdates[batchId],{minimum:900,appliedAt,affectedPlayers:1});
});

test('multiple corrections preserve the source, names, counters, history, builds, usage and existing receipts',()=>{
 const db=fixture([0,898,899,1500]),original=structuredClone(db);
 freeze(db);
 const corrected=applyRatingMinimum(db,appliedAt),expected=structuredClone(original);
 for(const key of keys.slice(0,3))expected.players[hash(key)].rating=900;
 expected.ratingMinimumUpdates[batchId]={minimum:900,appliedAt,affectedPlayers:3};
 assert.deepEqual(db,original);
 assert.deepEqual(corrected,expected,'only current low ratings and the new compact receipt change');
 assert.deepEqual(corrected.players[hash(keys[0])].history,original.players[hash(keys[0])].history);
 assert.equal(corrected.players[hash(keys[0])].history[0].ratingAfter,984,'old matches are not recalculated');
});

test('empty, absent and already compliant snapshots are reference-preserving no-ops',()=>{
 assert.equal(applyRatingMinimum(null,appliedAt),null);
 assert.equal(applyRatingMinimum(undefined,appliedAt),undefined);
 for(const db of [{version:1,players:{}},fixture([900,901,1000])]){
  const original=structuredClone(db);
  assert.equal(applyRatingMinimum(db,appliedAt),db);
  assert.deepEqual(db,original);
  assert.equal(db.ratingMinimumUpdates?.[batchId],undefined);
 }
});

test('reapplication is a no-op, while an existing receipt does not suppress correction of a later low rating',()=>{
 const corrected=applyRatingMinimum(fixture(),appliedAt);
 assert.equal(applyRatingMinimum(corrected,appliedAt+1),corrected);
 const reloaded=JSON.parse(JSON.stringify(corrected));
 assert.equal(applyRatingMinimum(reloaded,appliedAt+2),reloaded);
 reloaded.players[hash(keys[1])].rating=899;
 const before=structuredClone(reloaded),repaired=applyRatingMinimum(reloaded,appliedAt+3);
 assert.equal(repaired.players[hash(keys[1])].rating,900);
 assert.deepEqual(repaired.ratingMinimumUpdates,before.ratingMinimumUpdates,'existing receipts remain unchanged');
 assert.deepEqual(reloaded,before);
});

test('malformed databases or ratings abort without modifying any record',()=>{
 for(const db of [false,0,'db',[],{}, {version:2,players:{}},{version:1,players:null},
  {version:1,players:[]},{version:1,players:{bad:null}},{version:1,players:{bad:[]}},
  {version:1,players:{bad:{}}},{version:1,players:{},ratingMinimumUpdates:[]}])
  assert.throws(()=>applyRatingMinimum(db,appliedAt));
 for(const rating of [NaN,Infinity,-Infinity,899.5,'899',null,undefined,Number.MAX_SAFE_INTEGER+1]){
  const db=fixture([899,900]);db.players[hash(keys[1])].rating=rating;
  const original=structuredClone(db);
  assert.throws(()=>applyRatingMinimum(db,appliedAt));
  assert.deepEqual(db,original);
 }
 for(const now of [-1,NaN,Infinity,1.5,'100']){
  const db=fixture(),original=structuredClone(db);
  assert.throws(()=>applyRatingMinimum(db,now));assert.deepEqual(db,original);
 }
});

test('restoration waits for the correction CAS save before exposing profiles',async()=>{
 const original=fixture(),started=deferred(),hold=deferred();
 let data=structuredClone(original),etag='v1',saves=0;
 const store=openPersistence(async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,data);
   return Response.json({digest:hash(JSON.stringify(request.snapshot))});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);
  assert.equal(request.baseDigest,hash(JSON.stringify(data)));
  assert.equal(request.db.players[hash(keys[0])].rating,900);
  started.resolve();await hold.promise;
  data=structuredClone(request.db);etag='v2';saves++;
  return Response.json({etag});
 });
 let returned=false;
 const restoring=initialize(store).then(()=>{returned=true});
 await started.promise;
 assert.equal(returned,false);assert.equal(store.profiles.get,undefined);
 assert.deepEqual(data,original);
 hold.resolve();await restoring;
 assert.equal(saves,1);assert.equal(store.profiles.get(keys[0]).rating,900);
 assert.equal(store.profiles.get(keys[0]).nickname,original.players[hash(keys[0])].nickname);
 assert.deepEqual(data.players[hash(keys[0])].history,original.players[hash(keys[0])].history);
 assert.equal(data.ratingMinimumUpdates[batchId].affectedPlayers,1);
});

test('a failed correction save leaves profiles unavailable and retries the original snapshot safely',async()=>{
 const original=fixture();
 let data=structuredClone(original),etag='v1',attempts=0;
 const store=openPersistence(async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,data);
   return Response.json({digest:hash(JSON.stringify(request.snapshot))});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(data)));
  if(++attempts===1)return new Response(null,{status:503});
  data=structuredClone(request.db);etag='v2';return Response.json({etag});
 });
 await assert.rejects(initialize(store),/Snapshot HTTP 503/);
 assert.equal(store.profiles.get,undefined);assert.deepEqual(data,original);
 await initialize(store);
 assert.equal(attempts,2);assert.equal(store.profiles.get(keys[0]).rating,900);
 assert.deepEqual(data.players[hash(keys[0])].history,original.players[hash(keys[0])].history);
 assert.equal(data.ratingMinimumUpdates[batchId].affectedPlayers,1);
});

test('a lost save response is recovered by reloading the durable correction without another write',async()=>{
 const original=fixture();
 let data=structuredClone(original),etag='v1',saves=0;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,data);
   return Response.json({digest:hash(JSON.stringify(request.snapshot))});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(data)));
  data=structuredClone(request.db);etag='v2';saves++;
  throw Error('response lost after commit');
 };
 const store=openPersistence(send);
 await assert.rejects(initialize(store),/response lost/);
 assert.equal(store.profiles.get,undefined);assert.equal(data.players[hash(keys[0])].rating,900);
 const committed=structuredClone(data);
 await initialize(store);
 assert.equal(store.profiles.get(keys[0]).rating,900);assert.equal(saves,1);assert.deepEqual(data,committed);
 const restarted=openPersistence(send);await initialize(restarted);
 assert.equal(restarted.profiles.get(keys[0]).rating,900);assert.equal(saves,1);
 assert.deepEqual(data.players[hash(keys[0])].history,original.players[hash(keys[0])].history);
});

test('malformed restored ratings never produce a correction write or a partial profile database',async()=>{
 const db=fixture();db.players[hash(keys[1])].rating='900';
 let saves=0;
 const store=openPersistence(async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data:db,etag:'v1'});
  saves++;return Response.json({etag:'v2'});
 });
 await assert.rejects(initialize(store));
 assert.equal(store.profiles.get,undefined);assert.equal(saves,0);
 assert.equal(db.players[hash(keys[0])].rating,899);
});
