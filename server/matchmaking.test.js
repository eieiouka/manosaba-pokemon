import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
import {ratingMatchChance,ratingMatchRoll,RATING_RETRY_WINDOW_MS} from './matchmaking.js';

const owner='計画性のないナノカちゃん';
const names=[owner,'モンボ待機者','スパボ待機者','別のスパボ','別のモンボ','上位待機者','追加モンボ','別の上位'];
const ratings=[2300,1499,1500,3499,1000,3500,999,5000];
const keys=[...'abcdef12'].map(c=>c.repeat(64));
const hash=key=>createHash('sha256').update(key).digest('hex');
const party={ids:['ema','sherry','hanna','hiro','margo','nanoka']};

async function start(t,{roll=0,rareRoll=0.5,randomValues,disconnectMs=45000,blocked=[],rated=[],database=null,flush}={}){
 let now=1_000_000,draws=0,saved=database?structuredClone(database):null;
 const profiles=createProfiles(database?structuredClone(database):null,data=>{saved=structuredClone(data);});
 if(!database)keys.forEach((key,i)=>{const p=profiles.register(key,names[i]);p.rating=ratings[i];if(rated.includes(i))p.wins=1;});
 if(blocked.length)profiles.get(keys[0]).avoidedOpponents=blocked.map(i=>hash(keys[i]));
 const server=createServer({profiles,clock:()=>now,disconnectMs,flush,
  matchmakingRandom:()=>{const i=draws++;return randomValues?(randomValues[i]??0.5):i%2===0?roll:rareRoll;}});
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

const initialNow=1_000_000;
const seedFor=predicate=>{
 for(let i=0;i<100000;i++){const seed=i/100000;if(predicate(seed))return seed;}
 assert.fail('no deterministic seed found');
};
const nextWindow=(Math.floor(initialNow/RATING_RETRY_WINDOW_MS)+1)*RATING_RETRY_WINDOW_MS;

test('rating eligibility increases continuously past fifth place; rank bands have no role',()=>{
 assert(ratingMatchChance(1)<.05);
 assert(ratingMatchChance(5)>.2&&ratingMatchChance(5)<.3);
 assert(ratingMatchChance(6)>ratingMatchChance(5));
 assert(ratingMatchChance(10)>.5);
 assert(ratingMatchChance(20)>.9);
 assert(ratingMatchChance(30)>.99);
 for(let i=1;i<50;i++)assert(ratingMatchChance(i)<=ratingMatchChance(i+1));
 assert.equal(ratingMatchChance(null),1);
});

test('unranked opponents of both Monster and Super Ball rank match the owner immediately',async t=>{
 const api=await start(t,{roll:0.69});
 const pilot=await api.join(0),superPlayer=await api.join(2);
 const a=await api.state(pilot.token),b=await api.state(superPlayer.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);assert.equal(api.draws(),2);
 assertPrivatePolicy(a);assertPrivatePolicy(b);
 assertPrivatePolicy(await api.request('/profile',null,{profileKey:keys[0]}));
});

test('rating positions use the current global leaderboard, exclude the owner, and include sixth and lower',async t=>{
 const api=await start(t,{rated:[0,1,2,3,4,5,6,7]});
 const positions=api.profiles.ratingPositions();
 assert.equal(positions.get(api.profiles.get(keys[7])),1);
 assert.equal(positions.get(api.profiles.get(keys[5])),2);
 assert.equal(positions.get(api.profiles.get(keys[6])),7);
 assert.equal(positions.has(api.profiles.get(keys[0])),false);
 // Change rank while keeping the same player identity; it is not a fixed blacklist.
 api.profiles.get(keys[6]).rating=6000;
 assert.equal(api.profiles.ratingPositions().get(api.profiles.get(keys[6])),1);
});

test('a failed rating opportunity is sticky across owner and opponent rejoining, then may retry in a new window',async t=>{
 const seed=seedFor(x=>ratingMatchRoll(x,hash(keys[5]),initialNow)>=ratingMatchChance(1)&&ratingMatchRoll(x,hash(keys[5]),nextWindow)<ratingMatchChance(1));
 const api=await start(t,{rated:[5],roll:seed,disconnectMs:300000});
 let pilot=await api.join(0),top=await api.join(5);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 await api.request('/leave',pilot.token,{});pilot=await api.join(0);
 await api.request('/leave',top.token,{});top=await api.join(5);
 assert.equal((await api.state(top.token)).phase,'queue');
 assert.equal(api.draws(),2);assert.equal(api.profiles.get(keys[0]).rankedMatchSeed,seed);
 api.advance(nextWindow-initialNow-1);await api.tick();
 assert.equal((await api.state(top.token)).phase,'queue');
 api.advance(1);await api.tick();
 const a=await api.state(pilot.token),b=await api.state(top.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assert.equal(api.draws(),2);
});

test('rating-rejected upper opponent is not forced onto the owner and can match a different player normally',async t=>{
 const seed=seedFor(x=>ratingMatchRoll(x,hash(keys[5]),initialNow)>=ratingMatchChance(1)&&ratingMatchRoll(x,hash(keys[3]),initialNow)>=ratingMatchChance(2));
 const api=await start(t,{rated:[3,5],roll:seed});
 const pilot=await api.join(0),top=await api.join(5);
 assert.equal((await api.state(top.token)).phase,'queue');
 const other=await api.join(3);
 const a=await api.state(top.token),b=await api.state(other.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 const superPlayer=await api.join(2);
 assert.equal((await api.state(pilot.token)).matchId,(await api.state(superPlayer.token)).matchId);
});

test('a sixth-place candidate is subject to its own graduated chance, not automatically accepted',async t=>{
 // Excluding the owner, the sixth opponent is the 1000-rated profile.
 const denied=seedFor(x=>ratingMatchRoll(x,hash(keys[4]),initialNow)>=ratingMatchChance(6));
 const api=await start(t,{rated:[1,2,3,4,5,6,7],roll:denied});
 const pilot=await api.join(0),sixth=await api.join(4);
 assert.equal(api.profiles.ratingPositions().get(api.profiles.get(keys[4])),6);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 assert.equal((await api.state(sixth.token)).phase,'queue');
});

test('non-avoided opponent retains owner priority even when a rare exception was granted',async t=>{
 const api=await start(t,{blocked:[2],rareRoll:0});
 const blocked=await api.join(2),pilot=await api.join(0);
 assert.equal((await api.state(blocked.token)).phase,'queue');
 assert.equal((await api.state(pilot.token)).phase,'queue');
 const compatibleSuper=await api.join(3);
 const a=await api.state(pilot.token),b=await api.state(compatibleSuper.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assert.equal((await api.state(blocked.token)).phase,'queue');
 assert.equal(api.draws(),2);
 assertPrivatePolicy(a);assertPrivatePolicy(b);
});

test('two waiting players stay blocked for minutes after a missed exception, including opponent cancellation and rejoin',async t=>{
 const api=await start(t,{blocked:[2]});
 const pilot=await api.join(0);
 let blocked=await api.join(2);
 for(const elapsed of [12000,40000,40000,40000]){
  api.advance(elapsed);
  // Keep both entries connected while moving the preference deadline far
  // into the past. Time and retries must not turn rejection into acceptance.
  assert.equal((await api.state(pilot.token)).phase,'queue');
  assert.equal((await api.state(blocked.token)).phase,'queue');
  await api.tick();
  assert.equal((await api.state(pilot.token)).phase,'queue');
  assert.equal((await api.state(blocked.token)).phase,'queue');
  await api.request('/leave',blocked.token,{});
  blocked=await api.join(2);
  assert.equal((await api.state(blocked.token)).phase,'queue');
  assert.equal(api.draws(),2,'the other player cannot reroll the owner decision by rejoining');
 }
 assert.deepEqual(api.profiles.get(keys[0]).avoidedOpponents,[hash(keys[2])]);
});

for(const [rareRoll,allowed] of [[0.099999,true],[0.1,false]]){
 test(`rare-exception boundary ${rareRoll} ${allowed?'allows':'rejects'} a blocked match only after the 12-second grace`,async t=>{
  // Both players are in the preferred band: this must still wait for the
  // grace period, independent of the ordinary rank-preference fallback.
  const api=await start(t,{blocked:[1],rareRoll});
  const pilot=await api.join(0),blocked=await api.join(1);
  assert.equal((await api.state(pilot.token)).phase,'queue');
  assert.equal((await api.state(blocked.token)).phase,'queue');
  api.advance(11999);await api.tick();
  assert.equal((await api.state(pilot.token)).phase,'queue');
  assert.equal((await api.state(blocked.token)).phase,'queue');
  api.advance(1);await api.tick();
  const a=await api.state(pilot.token),b=await api.state(blocked.token);
  assert.equal(a.phase,allowed?'selection':'queue');
  assert.equal(b.phase,a.phase);
  if(allowed)assert.equal(a.matchId,b.matchId);
  assert.equal(api.draws(),2);
  assert.equal(api.profiles.avoids(api.profiles.get(keys[0]),api.profiles.get(keys[1])),true);
  assert.deepEqual(api.profiles.get(keys[0]).avoidedOpponents,[hash(keys[1])],'an exception must not remove the saved rejection');
  assertPrivatePolicy(a);assertPrivatePolicy(b);
  assertPrivatePolicy(await api.request('/profile',null,{profileKey:keys[0]}));
 });
}

test('ordinary players across bands, guests, and owner private rooms remain immediate',async t=>{
 const api=await start(t,{roll:0.99,rareRoll:0,blocked:[4]});
 const ordinary=await api.join(1),higher=await api.join(5);
 assert.equal((await api.state(ordinary.token)).matchId,(await api.state(higher.token)).matchId);
 assert.equal((await api.state(ordinary.token)).phase,'selection');
 const guestA=await api.join(null),guestB=await api.join(null);
 assert.equal((await api.state(guestA.token)).phase,'selection');
 assert.equal((await api.state(guestA.token)).matchId,(await api.state(guestB.token)).matchId);
 const pilot=await api.join(0,'ROOM'),monster=await api.join(4,'ROOM');
 assert.equal((await api.state(pilot.token)).phase,'selection');
 assert.equal((await api.state(pilot.token)).matchId,(await api.state(monster.token)).matchId);
 assert.equal(api.draws(),0,'only the owner ranked queue should sample a preference');
});

test('cancelling a held entry removes it before the fallback timer can match it',async t=>{
 const api=await start(t,{blocked:[2]});
 const pilot=await api.join(0),superPlayer=await api.join(2);
 await api.request('/leave',pilot.token,{});
 api.advance(12000);await api.tick();
 assert.equal((await api.state(superPlayer.token)).phase,'queue');
 await api.request('/state',pilot.token,undefined,401);
 const monster=await api.join(1);
 assert.equal((await api.state(superPlayer.token)).matchId,(await api.state(monster.token)).matchId);
 assert.equal((await api.state(monster.token)).phase,'selection');
});

test('disconnected waiting candidates are pruned while an active owner can still match normally',async t=>{
 const api=await start(t,{disconnectMs:5000,blocked:[2]});
 const pilot=await api.join(0),superPlayer=await api.join(2);
 api.advance(4000);assert.equal((await api.state(pilot.token)).phase,'queue');
 api.advance(2000);await api.tick();
 await api.request('/state',superPlayer.token,undefined,401);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 const monster=await api.join(1);
 const a=await api.state(pilot.token),b=await api.state(monster.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
});

for(const allowed of [false,true]){
 test(`owner cancellation and rejoin retain the ${allowed?'winning':'losing'} avoided-opponent draw`,async t=>{
  const api=await start(t,{blocked:[1],randomValues:[0.5,allowed?0.01:0.9,0.5,0.5]});
  let pilot=await api.join(0);
  const blocked=await api.join(1);
  for(let attempt=0;attempt<2;attempt++){
   await api.request('/leave',pilot.token,{});
   await api.request('/state',pilot.token,undefined,401);
   pilot=await api.join(0);
   assert.equal(api.draws(),2,'rejoining cannot redraw either persistent seed or exception');
   assert.equal((await api.state(pilot.token)).phase,'queue');
  }
  api.advance(12000);await api.tick();
  const a=await api.state(pilot.token),b=await api.state(blocked.token);
  assert.equal(a.phase,allowed?'selection':'queue');
  assert.equal(b.phase,a.phase);
  if(allowed)assert.equal(a.matchId,b.matchId);
  assert.equal(api.profiles.get(keys[0]).avoidedMatchException,allowed);
  assertPrivatePolicy(a);assertPrivatePolicy(b);
 });
}

test('owner disconnect expiry and rejoin preserve a failed avoided-opponent draw',async t=>{
 const api=await start(t,{blocked:[1],randomValues:[0.5,0.9,0.5,0.01]});
 const old=await api.join(0);
 api.advance(45000);
 await api.request('/state',old.token,undefined,401);
 const pilot=await api.join(0),blocked=await api.join(1);
 assert.equal(api.draws(),2);
 api.advance(12000);await api.tick();
 assert.equal((await api.state(pilot.token)).phase,'queue');
 assert.equal((await api.state(blocked.token)).phase,'queue');
 assert.equal(api.profiles.get(keys[0]).avoidedMatchException,false);
});

test('a new server restores a failed exception from its saved profile snapshot instead of drawing again',async t=>{
 const first=await start(t,{blocked:[1],randomValues:[0.5,0.9]});
 const old=await first.join(0);
 await first.request('/leave',old.token,{});
 const saved=JSON.parse(JSON.stringify(first.snapshot()));
 assert.equal(saved.players[hash(keys[0])].avoidedMatchException,false);
 await first.close();
 const restarted=await start(t,{database:saved,randomValues:[0.5,0.01]});
 const pilot=await restarted.join(0),blocked=await restarted.join(1);
 assert.equal(restarted.draws(),0,'restoring a profile must not resample either decision');
 restarted.advance(12000);await restarted.tick();
 const a=await restarted.state(pilot.token),b=await restarted.state(blocked.token);
 assert.equal(a.phase,'queue');assert.equal(b.phase,'queue');
 assertPrivatePolicy(a);assertPrivatePolicy(await restarted.request('/profile',null,{profileKey:keys[0]}));
});

test('only a settled ranked game renews the owner draw and an old finished session cannot clear its replacement',async t=>{
 const api=await start(t,{blocked:[1],randomValues:[0.5,0.9,0.5,0.01]});
 const pilot=await api.join(0),blocked=await api.join(1),opponent=await api.join(4);
 const selection=await api.state(pilot.token);
 assert.equal(selection.phase,'selection');
 await api.request('/select',pilot.token,{revision:0,ids:party.ids.slice(0,3)});
 await api.request('/select',opponent.token,{revision:0,ids:party.ids.slice(0,3)});
 assert.equal((await api.state(pilot.token)).phase,'battle');
 assert.equal(api.profiles.get(keys[0]).avoidedMatchException,false,'starting a game does not renew the draw');
 await api.request('/leave',opponent.token,{});
 assert.equal((await api.state(pilot.token)).phase,'finished');
 assert.equal(Object.hasOwn(api.profiles.get(keys[0]),'avoidedMatchException'),false);
 assert.equal(Object.hasOwn(api.profiles.get(keys[0]),'rankedMatchSeed'),false);
 const next=await api.join(0);
 assert.equal(api.draws(),4,'the next entry after settlement draws both decisions again');
 assert.equal(api.profiles.get(keys[0]).avoidedMatchException,true);
 await api.request('/leave',pilot.token,{});
 assert.equal(api.profiles.get(keys[0]).avoidedMatchException,true,'the old result is idempotent');
 api.advance(12000);await api.tick();
 const a=await api.state(next.token),b=await api.state(blocked.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assertPrivatePolicy(a);assertPrivatePolicy(b);
});

test('failed queue persistence leaves no ghost session and retry keeps the already sampled exception',async t=>{
 let healthy=false;
 const api=await start(t,{blocked:[1],randomValues:[0.5,0.9,0.5,0.01],flush:async()=>healthy});
 const blocked=await api.join(1);
 await api.request('/queue',null,{party,profileKey:keys[0]},503);
 assert.equal(api.draws(),2);
 assert.equal((await api.state(blocked.token)).phase,'queue');
 assert.equal(api.profiles.get(keys[0]).avoidedMatchException,false);
 healthy=true;
 const pilot=await api.join(0);
 assert.equal(api.draws(),2,'retry does not reroll either decision already queued for persistence');
 api.advance(12000);await api.tick();
 assert.equal((await api.state(pilot.token)).phase,'queue');
 assert.equal((await api.state(blocked.token)).phase,'queue');
});

test('concurrent owner queue requests share one exception and admit only one session after a slow flush',{timeout:5000},async t=>{
 let release,ready,flushCalls=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const waiting=new Promise(resolve=>{ready=resolve;});
 t.after(()=>release(true));
 const api=await start(t,{blocked:[2],randomValues:[0.5,0.9,0.5,0.01],flush:()=>{if(++flushCalls===2)ready();return gate;}});
 const requests=[api.request('/queue',null,{party,profileKey:keys[0]},null),api.request('/queue',null,{party,profileKey:keys[0]},null)];
 await waiting;
 assert.equal(api.draws(),2,'concurrent requests share both persistent decisions');
 api.advance(60000);
 release(true);
 const results=await Promise.all(requests);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const pilot=results.find(r=>r.status===200).data;
 const superPlayer=await api.join(2);
 assert.equal((await api.state(pilot.token)).phase,'queue','disconnect grace starts after the flush, not before it');
 assert.equal((await api.state(superPlayer.token)).phase,'queue','the 12-second preference also starts at actual admission');
 assertPrivatePolicy(pilot);
 await api.request('/leave',pilot.token,{});
 const monster=await api.join(1);
 assert.equal((await api.state(superPlayer.token)).matchId,(await api.state(monster.token)).matchId);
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
test('lower-only also applies to delayed exceptions',async t=>{
 const api=await start(t,{blocked:[5],rareRoll:0});
 const a=await lower(api,0);await api.join(5);
 api.advance(13000);await api.tick();
 assert.equal((await api.state(a.token)).phase,'queue');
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
