import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';

const owner='計画性のないナノカちゃん';
const names=[owner,'モンボ待機者','スパボ待機者','別のスパボ','別のモンボ','上位待機者','追加モンボ','別の上位'];
const ratings=[2300,1499,1500,3499,1000,3500,999,5000];
const keys=[...'abcdef12'].map(c=>c.repeat(64));
const hash=key=>createHash('sha256').update(key).digest('hex');
const party={ids:['ema','sherry','hanna','hiro','margo','nanoka']};

async function start(t,{disconnectMs=45000,rated=[],database=null,flush}={}){
 let now=1_000_000,saved=database?structuredClone(database):null;
 const profiles=createProfiles(database?structuredClone(database):null,data=>{saved=structuredClone(data);});
 if(!database)keys.forEach((key,i)=>{const p=profiles.register(key,names[i]);p.rating=ratings[i];if(rated.includes(i))p.wins=1;});
 const server=createServer({profiles,clock:()=>now,disconnectMs,flush});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let closed=false;
 const close=async()=>{if(closed)return;closed=true;await new Promise(resolve=>server.close(resolve));};
 t.after(close);
 const base='http://127.0.0.1:'+server.address().port;
 const request=async(path,token,body,status=200)=>{
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{
   ...(token?{authorization:'Bearer '+token}:{}),
   ...(body===undefined?{}:{'content-type':'application/json'})
  },...(body===undefined?{}:{body:JSON.stringify(body)})});
  const value=await response.json();
  if(status===null)return {status:response.status,data:value};
  assert.equal(response.status,status,`${path}: ${JSON.stringify(value)}`);
  return value;
 };
 const join=async(i,code='')=>request('/queue',null,{party,...(i===null?{}:{profileKey:keys[i]}),code});
 const state=token=>request('/state',token);
 const advance=ms=>{now+=ms;};
 const tick=()=>new Promise(resolve=>setTimeout(resolve,1100));
 return {request,join,state,advance,tick,profiles,close,snapshot:()=>structuredClone(saved),draws:()=>draws};
}

function assertPrivatePolicy(value){
 const hidden=new Set(['preference','matchPreference','queuePreference','band','expiresAt','queuedAt','weight','matchmakingRandom','allowAvoided','avoidedMatchException','ratingSeed','rankedMatchSeed','ratingPositions']);
 const visit=node=>{
  if(!node||typeof node!=='object')return;
  for(const [key,child] of Object.entries(node)){
   assert(!hidden.has(key),`private matching field leaked: ${key}`);
   visit(child);
  }
 };
 visit(value);
}

test('unranked opponents of both Monster and Super Ball rank match the owner immediately',async t=>{
 const api=await start(t,{});
 const pilot=await api.join(0),superPlayer=await api.join(2);
 const a=await api.state(pilot.token),b=await api.state(superPlayer.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assertPrivatePolicy(a);assertPrivatePolicy(b);
 assertPrivatePolicy(await api.request('/profile',null,{profileKey:keys[0]}));
});

test('unrestricted owner matches the highest ranked player in either queue order',async t=>{
 for(const first of [0,7]){
  const api=await start(t,{rated:[1,2,3,4,5,6,7]});
  const a=await api.join(first),b=await api.join(7-first);
  const selection=await api.state(a.token);
  assert.equal(selection.phase,'selection');
  assert.equal(selection.matchId,(await api.state(b.token)).matchId);
  assert.equal(api.profiles.get(keys[0]).rankedMatchSeed,undefined);
  await api.close();
 }
});
test('owner lower-only excludes equal and higher ratings and accepts a lower leaderboard leader',async t=>{
 for(const i of [2,7]){
  const api=await start(t,{rated:[1,2,3,4,5,6,7]});
  if(i===2)api.profiles.get(keys[i]).rating=ratings[0];
  const a=await lower(api,0);await api.join(i);
  assert.equal((await api.state(a.token)).phase,'queue');
  await api.close();
 }
 const api=await start(t,{rated:[1,2,4,6]});
 const a=await lower(api,0),b=await api.join(2);
 assert.equal((await api.state(a.token)).phase,'selection');
 assert.equal((await api.state(a.token)).matchId,(await api.state(b.token)).matchId);
});
test('owner takes the next mutually eligible match ahead of another compatible waiter',async t=>{
 const api=await start(t);
 const older=await lower(api,2),mine=await lower(api,0),incoming=await api.join(4);
 const chosen=await api.state(mine.token);
 assert.equal(chosen.phase,'selection');
 assert.equal(chosen.matchId,(await api.state(incoming.token)).matchId);
 assert.equal((await api.state(older.token)).phase,'queue');
});
test('old saved exclusions and draws are cleared without modifying ratings',async t=>{
 const first=await start(t);
 const db=first.snapshot();
 const ownerProfile=db.players[hash(keys[0])];
 Object.assign(ownerProfile,{avoidedOpponents:[hash(keys[1])],avoidedMatchException:false,rankedMatchSeed:0.5});
 const api=await start(t,{database:db});
 const profile=api.profiles.get(keys[0]);
 assert.equal(profile.rating,ownerProfile.rating);
 for(const k of ['avoidedOpponents','avoidedMatchException','rankedMatchSeed'])assert(!Object.hasOwn(profile,k));
 const mine=await lower(api,0),guest=await api.join(1);
 const state=await api.state(mine.token);
 assert.equal(state.phase,'selection');
 assert.equal(state.matchId,(await api.state(guest.token)).matchId);
});
test('ordinary players across bands, guests, and owner private rooms remain immediate',async t=>{
 const api=await start(t,{});
 const ordinary=await api.join(1),higher=await api.join(5);
 assert.equal((await api.state(ordinary.token)).matchId,(await api.state(higher.token)).matchId);
 assert.equal((await api.state(ordinary.token)).phase,'selection');
 const guestA=await api.join(null),guestB=await api.join(null);
 assert.equal((await api.state(guestA.token)).phase,'selection');
 assert.equal((await api.state(guestA.token)).matchId,(await api.state(guestB.token)).matchId);
 const pilot=await api.join(0,'ROOM'),monster=await api.join(4,'ROOM');
 assert.equal((await api.state(pilot.token)).phase,'selection');
 assert.equal((await api.state(pilot.token)).matchId,(await api.state(monster.token)).matchId);
});

test('cancelled lower-only entries leave the queue',async t=>{
 const api=await start(t);
 const pilot=await lower(api,0),superPlayer=await lower(api,2);
 await api.request('/leave',pilot.token,{});
 api.advance(12000);await api.tick();
 assert.equal((await api.state(superPlayer.token)).phase,'queue');
 await api.request('/state',pilot.token,undefined,401);
 const monster=await api.join(1);
 assert.equal((await api.state(superPlayer.token)).matchId,(await api.state(monster.token)).matchId);
 assert.equal((await api.state(monster.token)).phase,'selection');
});

test('disconnected waiting candidates are pruned while an active owner can still match normally',async t=>{
 const api=await start(t,{disconnectMs:5000});
 const pilot=await lower(api,0),superPlayer=await lower(api,2);
 api.advance(4000);assert.equal((await api.state(pilot.token)).phase,'queue');
 api.advance(2000);await api.tick();
 await api.request('/state',superPlayer.token,undefined,401);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 const monster=await api.join(1);
 const a=await api.state(pilot.token),b=await api.state(monster.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
});

const lower=(api,i,code='')=>api.request('/queue',null,{party,profileKey:keys[i],code,lowerOnly:true});
test('lower-only uses strict server ratings and skips incompatible waiters',async t=>{
 const api=await start(t);
 api.profiles.get(keys[3]).rating=ratings[2];
 const a=await lower(api,2),b=await lower(api,3);
 assert.equal((await api.state(a.token)).lowerOnly,true);
 const high=await api.join(5);
 assert.equal((await api.state(high.token)).phase,'queue');
 const low=await api.join(1);
 assert.equal((await api.state(a.token)).phase,'selection');
 assert.equal((await api.state(a.token)).matchId,(await api.state(low.token)).matchId);
 assert.equal((await api.state(b.token)).phase,'queue');
});
test('lower-only works in either arrival order; both lower-only cannot pair',async t=>{
 const api=await start(t);
 const a=await lower(api,1),b=await lower(api,2);
 assert.equal((await api.state(b.token)).phase,'queue');
 await api.request('/leave',a.token,{});
 const c=await api.join(1);
 assert.equal((await api.state(c.token)).phase,'selection');
 const d=await api.join(5),e=await lower(api,7);
 assert.equal((await api.state(d.token)).phase,'selection');
 assert.equal((await api.state(d.token)).matchId,(await api.state(e.token)).matchId);
});
test('same rating excluded even against unrestricted; room codes bypass preference',async t=>{
 const api=await start(t);
 api.profiles.get(keys[2]).rating=ratings[1];
 const a=await api.join(1);await lower(api,2);
 assert.equal((await api.state(a.token)).phase,'queue');
 const room=await lower(api,4,'TEST');await lower(api,6,'TEST');
 assert.equal((await api.state(room.token)).phase,'selection');
});
test('restored queue can change range without forfeiting or creating another session',async t=>{
 const api=await start(t);
 const low=await lower(api,1),high=await api.join(2);
 assert.equal((await api.state(low.token)).lowerOnly,true);
 await api.request('/queue-setting',low.token,{lowerOnly:false});
 const a=await api.state(low.token);
 assert.equal(a.phase,'selection');
 assert.equal(a.matchId,(await api.state(high.token)).matchId);
});
