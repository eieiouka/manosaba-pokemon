import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openPersistence} from './persistence.js';
import {LEGACY_RATING_POLICY_VERSION,RATING_POLICY_VERSION} from './rating-policy.js';
import {RECENT_RESULTS_MIGRATION} from './recent-results-migration.js';

const key='d'.repeat(64);
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(){
 const history=Array.from({length:10},(_,i)=>({id:'legacy-win-'+i,finishedAt:100+i,mode:'ranked',outcome:'win',reason:'対戦終了',
  opponent:{nickname:'相手',rank:'モンスターボール級4'},ownTeam:['hiro'],opponentTeam:['noa'],
  ownSelection:['hiro'],opponentSelection:['noa'],turns:3,
  ratingBefore:1000+18*i,ratingAfter:1018+18*i,ratingChange:18,ratingPolicyVersion:LEGACY_RATING_POLICY_VERSION})).reverse();
 return {version:1,players:{[hash(key)]:{nickname:'移行対象',rating:1180,wins:10,losses:0,draws:0,history}},
  ratingPolicyUpdates:{[LEGACY_RATING_POLICY_VERSION]:{appliedAt:1,window:10,winMultiplier:1.1}}};
}
const initialize=store=>store.handlePersistence({url:'/leaderboard?order=winRate',method:'GET'},{});
function memoryVault(original,{backupStatus=200,badDigest=false,saveStatus=200,loseSaveResponse=false}={}){
 let data=structuredClone(original),etag='before',saves=0,backups=0,loads=0;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load'){loads++;return Response.json({data,etag})}
  if(request.action==='backup'){
   backups++;
   assert.deepEqual(request.snapshot.states.previous,data,'backup is the exact source, before any correction');
   assert.equal(request.snapshot.etag,etag);
   return backupStatus===200?Response.json({digest:badDigest?'wrong':hash(JSON.stringify(request.snapshot))}):new Response(null,{status:backupStatus});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);assert.equal(request.baseDigest,hash(JSON.stringify(data)));
  assert.equal(backups,saves+1,'every attempted migration follows a verified backup');
  saves++;
  if(saveStatus!==200)return new Response(null,{status:saveStatus});
  data=structuredClone(request.db);etag='after';
  if(loseSaveResponse)throw Error('save response lost');
  return Response.json({etag});
 };
 return {send,data:()=>structuredClone(data),counts:()=>({loads,backups,saves})};
}

test('a single durable migration includes 20% awards and recovered ranked windows for every player',async()=>{
 const original=fixture(),vault=memoryVault(original),store=openPersistence(vault.send);
 await initialize(store);
 const p=store.profiles.get(key),saved=vault.data();
 assert.equal(p.rating,1220);
 assert.deepEqual(p.history.map(row=>row.ratingChange),new Array(10).fill(22));
 assert.equal(p.history[0].ratingAfter,p.rating);
 assert.equal(p.history.at(-1).ratingBefore,1000);
 assert.deepEqual(p.recentRankedResults,new Array(10).fill('win'));
 assert.equal(saved.ratingPolicyUpdates[RATING_POLICY_VERSION].affectedPlayers,1);
 assert.equal(saved.ratingPolicyUpdates[RATING_POLICY_VERSION].affectedRows,10);
 assert.equal(saved.ratingPolicyUpdates[RATING_POLICY_VERSION].totalIncrease,40);
 assert.equal(saved.winRateUpdates[RECENT_RESULTS_MIGRATION].recoveredMatches,10);
 assert.deepEqual(vault.counts(),{loads:1,backups:1,saves:1});
 assert.deepEqual(original,fixture());
 const restart=openPersistence(vault.send);await initialize(restart);
 assert.equal(restart.profiles.get(key).rating,1220);
 assert.deepEqual(vault.counts(),{loads:2,backups:1,saves:1});
});

test('the same durable review applies win minimum 12 and loss maximum 20 to the latest ten',async()=>{
 const original=fixture(),player=original.players[hash(key)],base=player.history[0];
 const chronological=[
  {id:'minimum-win',mode:'ranked',outcome:'win',ratingBefore:2000,ratingAfter:2005,ratingChange:5},
  {id:'private-gap',mode:'private',outcome:'win',ratingBefore:2005,ratingAfter:2005,ratingChange:null},
  {id:'capped-loss',mode:'ranked',outcome:'loss',ratingBefore:2005,ratingAfter:1978,ratingChange:-27},
  {id:'ordinary-win',mode:'ranked',outcome:'win',ratingBefore:1978,ratingAfter:1996,ratingChange:18},
  {id:'ordinary-draw',mode:'ranked',outcome:'draw',ratingBefore:1996,ratingAfter:1985,ratingChange:-11}
 ];
 player.history=chronological.map((row,i)=>({...structuredClone(base),...row,finishedAt:200+i})).reverse();
 Object.assign(player,{rating:1985,wins:2,losses:1,draws:1});
 const vault=memoryVault(original),store=openPersistence(vault.send);await initialize(store);
 const current=store.profiles.get(key),receipt=vault.data().ratingPolicyUpdates[RATING_POLICY_VERSION];
 assert.equal(current.rating,2011,'the new win minimum and mid-history promotion floor are applied after the v2 correction');
 assert.deepEqual(current.history.map(row=>[row.ratingBefore,row.ratingAfter,row.ratingChange]),[
  [2022,2011,-11],[2000,2022,22],[2015,2000,-15],[2015,2015,null],[2000,2015,15]
 ]);
 assert.equal(receipt.minRatingWin,12);assert.equal(receipt.maxRatingLoss,20);
 assert.equal(receipt.winIncreaseTotal,11);assert.equal(receipt.lossRefundTotal,7);assert.equal(receipt.totalIncrease,18);
 assert.deepEqual(current.recentRankedResults,['draw','win','loss','win']);
 const restarted=openPersistence(vault.send);await initialize(restarted);
 assert.equal(restarted.profiles.get(key).rating,2011);
 assert.deepEqual(vault.counts(),{loads:2,backups:1,saves:1});
});

test('failed or unverified backups block all migration writes and profile exposure',async()=>{
 for(const options of [{backupStatus:503},{badDigest:true}]){
  const original=fixture(),vault=memoryVault(original,options),store=openPersistence(vault.send);
  await assert.rejects(initialize(store));
  assert.equal(store.profiles.get,undefined);
  assert.deepEqual(vault.data(),original);
  assert.equal(vault.counts().saves,0);
 }
});

test('a CAS conflict leaves the live ladder untouched and unavailable',async()=>{
 const original=fixture(),vault=memoryVault(original,{saveStatus:409}),store=openPersistence(vault.send);
 await assert.rejects(initialize(store),/HTTP 409/);
 assert.equal(store.profiles.get,undefined);
 assert.deepEqual(vault.data(),original);
 assert.deepEqual(vault.counts(),{loads:1,backups:1,saves:1});
});

test('lost success responses and restart never repeat the historical award increase',async()=>{
 const vault=memoryVault(fixture(),{loseSaveResponse:true}),store=openPersistence(vault.send);
 await assert.rejects(initialize(store),/save response lost/);
 assert.equal(store.profiles.get,undefined);
 assert.equal(vault.data().players[hash(key)].rating,1220);
 await initialize(store);
 const restarted=openPersistence(vault.send);await initialize(restarted);
 assert.equal(restarted.profiles.get(key).rating,1220);
 assert.deepEqual(vault.counts(),{loads:3,backups:1,saves:1});
});

test('profiles stay hidden until the complete new snapshot is durably saved',async()=>{
 const vault=memoryVault(fixture());
 let release,announce;
 const wait=new Promise(resolve=>{release=resolve}),started=new Promise(resolve=>{announce=resolve});
 const store=openPersistence(async(...args)=>{
  if(JSON.parse(args[1].body).action==='save'){announce();await wait}
  return vault.send(...args);
 });
 const pending=initialize(store);await started;
 assert.equal(store.profiles.get,undefined);
 assert.equal(vault.data().players[hash(key)].rating,1180);
 release();await pending;
 assert.equal(store.profiles.get(key).rating,1220);
});
