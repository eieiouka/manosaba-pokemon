import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';

const owner='計画性のないナノカちゃん';
const names=[owner,'モンボ待機者','スパボ待機者','別のスパボ','別のモンボ','上位待機者'];
const ratings=[2300,1499,1500,3499,1000,3500];
const keys=[...'abcdef'].map(c=>c.repeat(64));
const hash=key=>createHash('sha256').update(key).digest('hex');
const party={ids:['ema','sherry','hanna','hiro','margo','nanoka']};

async function start(t,{roll=0,rareRoll=0.5,randomValues,disconnectMs=45000,blocked=[],database=null,flush}={}){
 let now=1_000_000,draws=0,saved=database?structuredClone(database):null;
 const profiles=createProfiles(database?structuredClone(database):null,data=>{saved=structuredClone(data);});
 if(!database)keys.forEach((key,i)=>{profiles.register(key,names[i]).rating=ratings[i];});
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
 const hidden=new Set(['preference','matchPreference','queuePreference','band','expiresAt','queuedAt','weight','matchmakingRandom','allowAvoided','avoidedMatchException']);
 const visit=node=>{
  if(!node||typeof node!=='object')return;
  for(const [key,child] of Object.entries(node)){
   assert(!hidden.has(key),`private matching field leaked: ${key}`);
   visit(child);
  }
 };
 visit(value);
}

test('owner monster preference chooses a later monster over an earlier super candidate without disclosing the policy',async t=>{
 const api=await start(t,{roll:0.69});
 const superPlayer=await api.join(2),pilot=await api.join(0);
 assert.equal((await api.state(superPlayer.token)).phase,'queue');
 const waiting=await api.state(pilot.token);
 assert.equal(waiting.phase,'queue');
 assertPrivatePolicy(pilot);assertPrivatePolicy(waiting);
 const monster=await api.join(1);
 const ownerState=await api.state(pilot.token),monsterState=await api.state(monster.token);
 assert.equal(ownerState.phase,'selection');
 assert.equal(ownerState.matchId,monsterState.matchId);
 assert.deepEqual(ownerState.players.map(p=>p.nickname).sort(),[owner,names[1]].sort());
 assert.equal((await api.state(superPlayer.token)).phase,'queue');
 assert.equal(api.draws(),2,'rank and rare-exception draws happen once each for this owner queue entry');
 assertPrivatePolicy(ownerState);assertPrivatePolicy(monsterState);
 assertPrivatePolicy(await api.request('/profile',null,{profileKey:keys[0]}));
});

test('owner super preference leaves a monster waiting and accepts the super boundary',async t=>{
 const api=await start(t,{roll:0.7});
 const pilot=await api.join(0),monster=await api.join(1);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 const superPlayer=await api.join(2);
 const a=await api.state(pilot.token),b=await api.state(superPlayer.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assert.equal((await api.state(monster.token)).phase,'queue');
 assert.equal(api.draws(),2);
});

test('fixed 12-second fallback runs on the timer without a new arrival and heartbeats do not renew it',async t=>{
 const api=await start(t);
 const pilot=await api.join(0),superPlayer=await api.join(2);
 api.advance(11999);
 assert.equal((await api.state(pilot.token)).phase,'queue');
 assert.equal((await api.state(superPlayer.token)).phase,'queue');
 assert.equal(api.draws(),2,'heartbeats do not reroll either decision');
 api.advance(1);
 await api.tick();
 const a=await api.state(pilot.token),b=await api.state(superPlayer.token);
 assert.equal(a.phase,'selection');assert.equal(a.matchId,b.matchId);
 assert.equal(api.draws(),2);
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
 const api=await start(t);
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
 const api=await start(t,{disconnectMs:5000});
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
   assert.equal(api.draws(),3+attempt,'rejoining may choose a rank band, but cannot redraw the exception');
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
 assert.equal(api.draws(),3);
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
 assert.equal(restarted.draws(),1,'restoring a profile must not resample the exception');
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
 assert.equal(api.draws(),3,'retry does not reroll an exception already queued for persistence');
 api.advance(12000);await api.tick();
 assert.equal((await api.state(pilot.token)).phase,'queue');
 assert.equal((await api.state(blocked.token)).phase,'queue');
});

test('concurrent owner queue requests share one exception and admit only one session after a slow flush',{timeout:5000},async t=>{
 let release,ready,flushCalls=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const waiting=new Promise(resolve=>{ready=resolve;});
 t.after(()=>release(true));
 const api=await start(t,{randomValues:[0.5,0.9,0.5,0.01],flush:()=>{if(++flushCalls===2)ready();return gate;}});
 const requests=[api.request('/queue',null,{party,profileKey:keys[0]},null),api.request('/queue',null,{party,profileKey:keys[0]},null)];
 await waiting;
 assert.equal(api.draws(),3,'concurrent requests may draw separate bands, but share one persistent exception');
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
