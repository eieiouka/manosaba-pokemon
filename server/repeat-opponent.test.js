import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles,profileView} from './profiles.js';

const ids=['ema','sherry','hanna','hiro','margo','nanoka'];
const keys=Object.fromEntries(['A','B','C','D'].map((name,i)=>[name,(i+1).toString(16).repeat(64)]));
async function fixture(t,options={}){
 let now=1000;
 const profiles=options.profiles??createProfiles();
 for(const name of Object.keys(keys))profiles.register(keys[name],name);
 const server=createServer({profiles,clock:()=>now,disconnectMs:60000,...options});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const call=async(path,token,body,status=200)=>{
  const response=await fetch(url+path,{method:body===undefined?'GET':'POST',
   headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();assert.equal(response.status,status,path+': '+JSON.stringify(data));return data;
 };
 const join=async(name,code='')=>(await call('/queue',null,{party:{ids},profileKey:keys[name],code})).token;
 const state=token=>call('/state',token);
 const complete=async(left,right)=>{
  const opening=await state(left);
  assert.equal(opening.phase,'selection');assert.equal(opening.matchId,(await state(right)).matchId);
  await call('/select',left,{revision:opening.revision,ids:ids.slice(0,3)});
  await call('/select',right,{revision:opening.revision,ids:ids.slice(0,3)});
  await call('/leave',right,{});
  const finished=await state(left);assert.equal(finished.phase,'finished');return finished;
 };
 return {profiles,server,call,join,state,complete,now:()=>now,advance:ms=>{now+=ms}};
}

test('ranked replay waits for a different opponent and a third player bypasses the previous pair',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');
 const old=await f.complete(A,B),profileA=profileView(f.profiles.get(keys.A));
 await f.call('/leave',A,{});
 const nextA=await f.join('A'),nextB=await f.join('B');
 for(const token of [nextA,nextB]){
  const waiting=await f.state(token);assert.equal(waiting.phase,'queue');
  assert.equal(waiting.repeatOpponentWaitUntil,f.now()+30000);
  const serialized=JSON.stringify(waiting);
  for(const secret of [keys.A,keys.B,nextA,nextB])assert(!serialized.includes(secret));
 }
 const C=await f.join('C'),matched=await f.state(nextA);
 assert.equal(matched.phase,'selection');assert.equal(matched.matchId,(await f.state(C)).matchId);
 assert.notEqual(matched.matchId,old.matchId);assert.equal((await f.state(nextB)).phase,'queue');
 assert(!Object.hasOwn(await f.state(nextB),'repeatOpponentWaitUntil'));
 assert.deepEqual(profileView(f.profiles.get(keys.A)),profileA);
 assert.equal(f.profiles.history(keys.A).records.length,1);
 assert.equal(f.profiles.history(keys.B).records.length,1);
 assert((await f.call('/health')).features.includes('avoid-repeat-opponents'));
});

test('a requeue matches an already waiting new player without waiting for the previous opponent',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');
 const old=await f.complete(A,B),C=await f.join('C');
 assert.equal((await f.state(C)).phase,'queue');
 await f.call('/leave',A,{});
 const replay=await f.join('A');
 assert.equal((await f.state(replay)).matchId,(await f.state(C)).matchId);
 assert.notEqual((await f.state(replay)).matchId,old.matchId);
});

test('both players get thirty seconds from their first requeue before same-opponent fallback',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A');f.advance(5000);const nextB=await f.join('B');
 const deadline=f.now()+30000;
 assert.equal((await f.state(nextA)).repeatOpponentWaitUntil,deadline);
 f.advance(29999);
 assert.equal((await f.state(nextA)).phase,'queue');assert.equal((await f.state(nextB)).phase,'queue');
 f.advance(1);
 const next=await f.state(nextA);assert.equal(next.phase,'selection');
 assert.equal(next.matchId,(await f.state(nextB)).matchId);
 await f.complete(nextA,nextB);
 const thirdA=await f.join('A'),thirdB=await f.join('B');
 assert.equal((await f.state(thirdA)).repeatOpponentWaitUntil,f.now()+30000);
 assert.equal((await f.state(thirdB)).phase,'queue');
});

test('the tick matches two waiting players after the delay without a new arrival or state poll',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 await f.join('A');await f.join('B');f.advance(30000);
 await new Promise(resolve=>setTimeout(resolve,1100));
 // A and B must consume each other on the tick. If the tick did not match
 // them, C would get priority over their fallback when C's request arrives.
 const token=await f.call('/queue',null,{party:{ids},profileKey:keys.C});
 assert.equal((await f.state(token.token)).phase,'queue');
});

test('cancelling, reconnecting and renaming preserve the fixed repeat search deadline',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A'),nextB=await f.join('B'),deadline=f.now()+30000;
 f.advance(10000);await f.call('/leave',nextA,{});
 await f.call('/profile',null,{profileKey:keys.A,nickname:'名前変更後'});
 const reconnect=await f.join('A');assert.notEqual(reconnect,nextA);
 assert.equal((await f.state(reconnect)).repeatOpponentWaitUntil,deadline);
 assert.equal((await f.state(nextB)).phase,'queue');
 await f.call('/state',nextA,undefined,401);
 f.advance(20000);
 assert.equal((await f.state(reconnect)).matchId,(await f.state(nextB)).matchId);
});

test('a new arrival takes priority over an eligible repeat even when the old pair timeout elapsed',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A'),nextB=await f.join('B');
 f.advance(30000);
 // No poll/tick between advancing the deterministic clock and C's arrival.
 const C=await f.join('C');
 assert.equal((await f.state(nextA)).matchId,(await f.state(C)).matchId);
 assert.equal((await f.state(nextB)).phase,'queue');
});

test('a repeat is avoided if it is the previous opponent of either player',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextB=await f.join('B'),C=await f.join('C');await f.complete(nextB,C);
 // A last fought B, but B last fought C.
 const nextA=await f.join('A'),thirdB=await f.join('B');
 assert.equal((await f.state(nextA)).phase,'queue');assert.equal((await f.state(thirdB)).phase,'queue');
 const D=await f.join('D');
 assert.equal((await f.state(nextA)).matchId,(await f.state(D)).matchId);
 assert.equal((await f.state(thirdB)).phase,'queue');
});

test('private rematches stay immediate and do not replace the remembered random opponent',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const codedA=await f.join('A','ROOM'),codedB=await f.join('B','ROOM');
 await f.complete(codedA,codedB);
 const againA=await f.join('A','ROOM'),againB=await f.join('B','ROOM');await f.complete(againA,againB);
 const privateA=await f.join('A','TEST'),privateC=await f.join('C','TEST');await f.complete(privateA,privateC);
 const nextA=await f.join('A'),nextB=await f.join('B');
 assert.equal((await f.state(nextA)).phase,'queue');assert.equal((await f.state(nextB)).phase,'queue');
 const guest=(await f.call('/queue',null,{party:{ids}})).token;
 assert.equal((await f.state(guest)).phase,'queue');
 const guestTwo=(await f.call('/queue',null,{party:{ids}})).token;
 assert.equal((await f.state(guest)).matchId,(await f.state(guestTwo)).matchId);
});

test('expired and cancelled waiters are removed without blocking a different live opponent',async t=>{
 const f=await fixture(t,{disconnectMs:10000}),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A'),nextB=await f.join('B');
 f.advance(9000);await f.state(nextB);f.advance(1001);
 const C=await f.join('C');
 await f.call('/state',nextA,undefined,401);
 assert.equal((await f.state(nextB)).matchId,(await f.state(C)).matchId);
 await f.complete(nextB,C);
 const afterB=await f.join('B'),afterC=await f.join('C');
 await f.call('/leave',afterB,{});await f.call('/state',afterB,undefined,401);
 assert.equal((await f.state(afterC)).phase,'queue');
 assert(!Object.hasOwn(await f.state(afterC),'repeatOpponentWaitUntil'));
 const D=await f.join('D');assert.equal((await f.state(afterC)).matchId,(await f.state(D)).matchId);
});

test('completed old sessions do not remove new waiting sessions or duplicate results',async t=>{
 const f=await fixture(t),A=await f.join('A'),B=await f.join('B'),old=await f.complete(A,B);
 const nextA=await f.join('A'),nextB=await f.join('B');
 await f.call('/leave',A,{});
 assert.equal((await f.state(nextA)).phase,'queue');assert.equal((await f.state(nextB)).phase,'queue');
 const D=await f.join('D'),matched=await f.state(nextA);
 assert.equal(matched.matchId,(await f.state(D)).matchId);assert.notEqual(matched.matchId,old.matchId);
 assert.equal(f.profiles.history(keys.A).records.length,1);
 assert.equal(f.profiles.history(keys.B).records.length,1);
});

test('the excluded test-name pair still gets random repeat avoidance without recording the match',async t=>{
 const f=await fixture(t);
 f.profiles.register(keys.A,'計画性のないナノカ');f.profiles.register(keys.B,'テスト用ナノちゃん');
 const A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A'),nextB=await f.join('B');
 assert.equal((await f.state(nextA)).phase,'queue');assert.equal((await f.state(nextB)).phase,'queue');
 assert.equal(f.profiles.history(keys.A).records.length,0);
 assert.equal(f.profiles.history(keys.B).records.length,0);
});

test('result persistence must finish before profiles requeue and the next repeat grace begins',async t=>{
 let durable=true;
 const f=await fixture(t,{flush:async()=>durable}),A=await f.join('A'),B=await f.join('B');
 await f.call('/select',A,{revision:0,ids:ids.slice(0,3)});
 await f.call('/select',B,{revision:0,ids:ids.slice(0,3)});
 durable=false;
 await f.call('/leave',B,{},503);
 await f.call('/queue',null,{party:{ids},profileKey:keys.A},503);
 f.advance(5000);durable=true;
 const finished=await f.state(A);assert.equal(finished.phase,'finished');
 assert.equal(finished.result.reason,'降参');assert.equal(finished.result.winner,0);
 const nextA=await f.join('A'),nextB=await f.join('B');
 assert.equal((await f.state(nextA)).repeatOpponentWaitUntil,f.now()+30000);
 assert.equal((await f.state(nextB)).phase,'queue');
 assert.equal(f.profiles.history(keys.A).records.length,1);
 assert.equal(f.profiles.history(keys.B).records.length,1);
});

test('live waiting counts include all held repeat players and keep queue categories distinct',async t=>{
 const password='repeat-test-admin-password';
 const f=await fixture(t,{adminPassword:password}),A=await f.join('A'),B=await f.join('B');await f.complete(A,B);
 const nextA=await f.join('A');await f.join('B');await f.join('C','ROOM');
 await f.call('/queue',null,{party:{ids}});
 const before=await f.call('/admin/live',password);
 assert.equal(before.waiting,4);assert.equal(before.rankedWaiting,2);
 assert.equal(before.privateWaiting,1);assert.equal(before.guestWaiting,1);assert.equal(before.activeMatches,0);
 await f.call('/leave',nextA,{});
 const cancelled=await f.call('/admin/live',password);
 assert.equal(cancelled.waiting,3);assert.equal(cancelled.rankedWaiting,1);
 await f.join('D');
 const matched=await f.call('/admin/live',password);
 assert.equal(matched.waiting,2);assert.equal(matched.rankedWaiting,0);
 assert.equal(matched.activeMatches,1);assert.equal(matched.selectingMatches,1);
});
