import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles,profileView} from './profiles.js';
import {openPersistence} from './persistence.js';
import {HISTORY_LIMIT,SNAPSHOT_BYTE_LIMIT,excludedMatch} from './history.js';

const keyA='a'.repeat(64),keyB='b'.repeat(64),keyC='c'.repeat(64);
const idsA=['ema','sherry','hanna','hiro','margo','nanoka'];
const idsB=['anan','miria','noa','reia','arisa','coco'];
const excluded=['計画性のないナノカ','テスト用ナノちゃん'];
const hash=key=>createHash('sha256').update(key).digest('hex');

async function api(t,options={}){
 const server=createServer(options);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 return async(path,token,body,status=200)=>{
  const response=await fetch(base+path,{
   method:body===undefined?'GET':'POST',
   headers:{Origin:'https://manosaba-pokemon.vercel.app',...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:body===undefined?undefined:JSON.stringify(body)
  });
  if(Array.isArray(status))assert(status.includes(response.status),path+' returned '+response.status);
  else assert.equal(response.status,status,path);
  return response.json();
 };
}

async function pair(call,names=['花','星'],code=''){
 await call('/profile',null,{profileKey:keyA,nickname:names[0]});
 await call('/profile',null,{profileKey:keyB,nickname:names[1]});
 const left=await call('/queue',null,{profileKey:keyA,party:{ids:idsA},code});
 const right=await call('/queue',null,{profileKey:keyB,party:{ids:idsB},code});
 return [left.token,right.token];
}

function fixtureMatch(players,id=randomUUID(),overrides={}){
 return {id,rated:true,profileCards:players.map(profileView),
  players:players.map((profile,i)=>({profile,party:{ids:i===0?idsA:idsB}})),
  selections:[idsA.slice(0,3),idsB.slice(0,3)],
  state:{turn:8,teams:[idsA.slice(0,3).map((id,i)=>({id,seen:i===0})),idsB.slice(0,3).map((id,i)=>({id,seen:i<2}))]},
  ...overrides};
}

test('online history is private, immutable, records one finished result, and survives reload',async t=>{
 const saves=[],profiles=createProfiles(null,db=>saves.push(db));
 const call=await api(t,{profiles,clock:()=>1234000});
 const health=await call('/health');assert.equal(health.history,true);assert(health.features.includes('match-history'));
 await call('/history',null,{},400);
 await call('/history',null,{profileKey:'bad'},400);
 await call('/history',null,{profileKey:keyC},404);
 const [A,B]=await pair(call);
 assert.deepEqual(await call('/history',null,{profileKey:keyA}),{records:[],limit:HISTORY_LIMIT});
 await call('/select',A,{revision:0,ids:idsA.slice(0,3)});
 await call('/select',B,{revision:0,ids:idsB.slice(0,3)});
 const opening=await call('/state',A);
 assert.equal(opening.recordExcluded,false);
 const result=await call('/leave',B,{winner:1,records:[{outcome:'win'}]});
 assert.equal(result.profile.losses,1);
 const first=await call('/history',null,{profileKey:keyA});
 assert.equal(first.records.length,1);
 const row=first.records[0];
 assert.equal(row.id,opening.matchId);assert.equal(row.finishedAt,1234000);
 assert.equal(row.mode,'ranked');assert.equal(row.outcome,'win');assert.equal(row.reason,'降参');
 assert.deepEqual(row.opponent,{nickname:'星',rank:'モンスターボール級4'});
 assert.deepEqual(row.ownTeam,idsA);assert.deepEqual(row.opponentTeam,idsB);
 assert.deepEqual(row.ownSelection,idsA.slice(0,3));assert.deepEqual(row.opponentSelection,[idsB[0]]);
 assert.equal(row.ratingBefore,1000);assert.equal(row.ratingAfter,1022);assert.equal(row.ratingChange,22);
 assert.equal(row.turns,1);
 const loss=(await call('/history',null,{profileKey:keyB})).records[0];
 assert.equal(loss.outcome,'loss');assert.equal(loss.ratingChange,-16);assert.deepEqual(loss.opponentSelection,[idsA[0]]);
 await call('/state',A);await call('/state',A);await call('/leave',A,{});
 assert.equal((await call('/history',null,{profileKey:keyA})).records.length,1);
 assert.equal(saves.length,3,'two registrations and one atomic result snapshot');
 const serialized=JSON.stringify(first);
 for(const secret of [keyA,keyB,hash(keyA),hash(keyB),A,B])assert(!serialized.includes(secret));
 for(const hidden of ['builds','moves','actions','profileKey','code','hp'])assert(!Object.hasOwn(row,hidden));
 assert.deepEqual(Object.keys(row.opponent).sort(),['nickname','rank']);
 first.records[0].opponent.nickname='改ざん';first.records[0].ownTeam.length=0;
 assert.equal(profiles.history(keyA).records[0].opponent.nickname,'星');
 profiles.register(keyB,'月');
 assert.equal(profiles.history(keyA).records[0].opponent.nickname,'星','opponent name is the match-time snapshot');
 assert.equal(saves[2].players[hash(keyB)].nickname,'星','queued snapshots are immutable');
 const reopened=await api(t,{profiles:createProfiles(structuredClone(saves.at(-1)))});
 assert.deepEqual(await reopened('/history',null,{profileKey:keyA}),profiles.history(keyA));
});

test('only the exact normalized two-name pair is excluded, in either queue order and either online mode',async t=>{
 for(const names of [excluded,[...excluded].reverse(),['計画性のないﾅﾉｶ','ﾃｽﾄ用ﾅﾉちゃん']]){
  for(const code of ['', 'TEST'])await t.test(names.join(' / ')+' '+(code||'random'),async t=>{
   const saves=[],profiles=createProfiles(null,db=>saves.push(db));
   const call=await api(t,{profiles});
   const [A,B]=await pair(call,names,code);
   const start=await call('/state',A);
   assert.equal(start.recordExcluded,true);assert.equal(start.rated,false);
   const quit=await call('/leave',B,{});
   assert.equal(quit.recordExcluded,true);assert.equal(quit.ratingChange,null);
   const end=await call('/state',A);assert.equal(end.result.winner,0);
   for(const key of [keyA,keyB]){
    assert.deepEqual(profiles.history(key).records,[]);
    const p=profiles.get(key);
    assert.equal(p.rating,1000);assert.equal(p.wins+p.losses+p.draws,0);
   }
   assert.equal(saves.length,2,'excluded results never create a snapshot write');
  });
 }
 for(const special of excluded)await t.test(special+' vs 別の相手',async t=>{
  const profiles=createProfiles(),call=await api(t,{profiles});
  const [A,B]=await pair(call,[special,'別の相手']);
  assert.equal((await call('/state',A)).recordExcluded,false);
  await call('/leave',B,{});
  assert.equal(profiles.get(keyA).wins,1);assert.equal(profiles.history(keyA).records.length,1);
 });
 assert.equal(excludedMatch([{nickname:excluded[0]},{nickname:excluded[0]}]),false);
});

test('private matches retain their results but do not change rating or ranked counters, including a guest',async t=>{
 const profiles=createProfiles(),call=await api(t,{profiles});
 const [A,B]=await pair(call,['花','星'],'ROOM');
 await call('/leave',B,{});
 const first=profiles.history(keyA).records[0];
 assert.equal(first.mode,'private');assert.equal(first.outcome,'win');assert.equal(first.ratingChange,null);
 assert.equal(first.ratingBefore,1000);assert.equal(first.ratingAfter,1000);
 assert.equal(profiles.get(keyA).wins,0);assert.equal(profiles.get(keyB).losses,0);
 const C=(await call('/queue',null,{profileKey:keyA,party:{ids:idsA},code:'GUEST'})).token;
 const D=(await call('/queue',null,{party:{ids:idsB},code:'GUEST'})).token;
 await call('/leave',C,{});await call('/state',D);
 const latest=profiles.history(keyA).records[0];
 assert.equal(latest.outcome,'loss');assert.deepEqual(latest.opponent,{nickname:'ゲスト',rank:null});
 assert(!JSON.stringify(profiles.history(keyA)).includes('ROOM'));assert(!JSON.stringify(profiles.history(keyA)).includes('GUEST'));
 assert.equal(profiles.history(keyA).records.length,2);
 await call('/leave',A,{});
});

test('timeouts and disconnect draws are finalized once with the original reason and completion time',async t=>{
 let now=100;
 const profiles=createProfiles(),call=await api(t,{profiles,clock:()=>now,selectionMs:50,turnMs:30,disconnectMs:100});
 const [A,B]=await pair(call);
 await call('/select',A,{revision:0,ids:idsA.slice(0,3)});
 now=151;
 const selected=await call('/state',B);
 assert.equal(selected.phase,'battle');assert.deepEqual(selected.selection,idsB.slice(0,3));
 assert.equal(profiles.history(keyA).records.length,0);
 await call('/action',A,{revision:selected.revision,action:{kind:'move',index:0}});
 now=182;
 const timed=await call('/state',B);
 assert.deepEqual(timed.result,{winner:0,reason:'時間切れ'});
 const row=profiles.history(keyA).records[0];
 assert.equal(row.finishedAt,182);assert.equal(row.reason,'時間切れ');assert.equal(row.turns,1);
 assert.deepEqual(row.ownSelection,idsA.slice(0,3));assert.deepEqual(row.opponentSelection,idsB.slice(0,1));
 const C=(await call('/queue',null,{profileKey:keyA,party:{ids:idsA}})).token;
 const D=(await call('/queue',null,{profileKey:keyB,party:{ids:idsB}})).token;
 now=283;
 assert.equal((await call('/state',C)).result.winner,2);
 await call('/state',D);await call('/leave',C,{});await call('/leave',D,{});
 const rows=profiles.history(keyA).records;
 assert.equal(rows.length,2);assert.equal(rows[0].outcome,'draw');assert.equal(rows[0].reason,'切断');assert.equal(rows[0].finishedAt,283);
 assert.equal(profiles.get(keyA).draws,1);
});

test('natural finish records outcome, revealed opponent choices, frozen names and one record after retry/restart',()=>{
 let saved;
 const profiles=createProfiles(null,db=>saved=db);
 const players=[profiles.register(keyA,'花'),profiles.register(keyB,'星')];
 const match=fixtureMatch(players);
 profiles.settle(match,0,{finishedAt:1000,reason:'対戦終了'});
 profiles.settle(match,0,{finishedAt:2000,reason:'対戦終了'});
 const row=profiles.history(keyA).records[0];
 assert.equal(row.reason,'対戦終了');assert.equal(row.turns,8);assert.equal(row.finishedAt,1000);
 assert.deepEqual(row.opponentSelection,idsB.slice(0,2));
 const restored=createProfiles(structuredClone(saved));
 restored.settle(fixtureMatch([restored.get(keyA),restored.get(keyB)],match.id),0,{finishedAt:3000,reason:'対戦終了'});
 assert.equal(restored.history(keyA).records.length,1);assert.equal(restored.get(keyA).wins,1);
 const other=createProfiles();
 const frozen=[other.register(keyA,excluded[0]),other.register(keyB,excluded[1])];
 const excludedGame=fixtureMatch(frozen);
 frozen[1].nickname='変更後';
 other.settle(excludedGame,1,{finishedAt:4000,reason:'対戦終了'});
 assert.equal(excludedGame.recordExcluded,true);assert.equal(frozen[0].losses,0);assert.deepEqual(other.history(keyA).records,[]);
});

test('a failed snapshot rolls back history and counters, and retries the original terminal outcome',async t=>{
 let fail=false,saved,now=100;
 const profiles=createProfiles(null,db=>{if(fail)throw Error('temporary storage error');saved=db});
 const call=await api(t,{profiles,clock:()=>now,selectionMs:200,disconnectMs:1000});
 const [A,B]=await pair(call);
 fail=true;
 await call('/leave',B,{},500);
 assert.equal(profiles.get(keyA).wins,0);assert.equal(profiles.get(keyA).rating,1000);
 assert.equal(profiles.get(keyB).losses,0);assert.equal(profiles.get(keyB).rating,1000);
 assert.deepEqual(profiles.history(keyA).records,[]);assert.deepEqual(profiles.history(keyB).records,[]);
 assert.equal(Object.hasOwn(saved.players[hash(keyA)],'history'),false);
 now=5000;fail=false;
 const result=await call('/state',A);
 assert.deepEqual(result.result,{winner:0,reason:'降参'},'the later timeout cannot overwrite a pending surrender');
 await call('/state',B);await call('/leave',B,{});
 assert.equal(profiles.get(keyA).wins,1);assert.equal(profiles.history(keyA).records.length,1);
 assert.equal(profiles.history(keyA).records[0].finishedAt,100);
});

test('legacy snapshots stay valid, history is bounded to 50 newest entries, and responses omit unexpected fields',()=>{
 let saved;
 const profiles=createProfiles(null,db=>saved=db);
 const players=[profiles.register(keyA,'花'),profiles.register(keyB,'星')];
 const legacy=structuredClone(saved);
 assert.deepEqual(createProfiles(legacy).history(keyA),{records:[],limit:HISTORY_LIMIT});
 for(let i=0;i<53;i++)profiles.settle(fixtureMatch(players,'game-'+i),i%3,{finishedAt:i,reason:'対戦終了'});
 const records=profiles.history(keyA).records;
 assert.equal(records.length,50);assert.equal(records[0].id,'game-52');assert.equal(records.at(-1).id,'game-3');
 assert.equal(players[0].wins+players[0].losses+players[0].draws,53);
 const restored=createProfiles(structuredClone(saved));
 assert.deepEqual(restored.history(keyA),profiles.history(keyA));
 restored.get(keyA).history[0].token='private session secret';
 restored.get(keyA).history[0].opponent.profileKey='private identity secret';
 assert(!JSON.stringify(restored.history(keyA)).includes('private'));
 assert.throws(()=>createProfiles({...legacy,players:{...legacy.players,[hash(keyA)]:{...legacy.players[hash(keyA)],history:[{id:'broken'}]}}}));
});

test('global snapshot budget prunes oldest history only, preserving every account and all ranked counters',()=>{
 const base=createProfiles();
 const players=[base.register(keyA,'花'),base.register(keyB,'星')];
 const match=fixtureMatch(players);
 base.settle(match,0,{finishedAt:1,reason:'対戦終了'});
 const template=base.history(keyA).records[0];
 const db={version:1,players:{}};
 for(let i=0;i<140;i++){
  const key=i.toString(16).padStart(64,'0');
  db.players[hash(key)]={nickname:'記録'+i,rating:1200,wins:42,losses:37,draws:6,
   history:Array.from({length:50},(_,j)=>({...structuredClone(template),id:'game-'+i+'-'+j,finishedAt:10000+i*100-j}))};
 }
 assert(Buffer.byteLength(JSON.stringify(db))>SNAPSHOT_BYTE_LIMIT);
 let saved;
 const profiles=createProfiles(db,snapshot=>saved=snapshot);
 profiles.register(keyC,'新しい登録');
 assert(Buffer.byteLength(JSON.stringify(saved))<=SNAPSHOT_BYTE_LIMIT);
 assert.equal(Object.keys(saved.players).length,141);
 assert.equal(saved.players[hash('0'.repeat(64))].history.length,0,'oldest records go first');
 assert.equal(saved.players[hash((139).toString(16).padStart(64,'0'))].history.length,50,'newest records are retained');
 for(const p of Object.values(saved.players).filter(p=>p.nickname!=='新しい登録')){
  assert.equal(p.rating,1200);assert.equal(p.wins,42);assert.equal(p.losses,37);assert.equal(p.draws,6);
 }
 assert.deepEqual(profiles.history('0'.repeat(64)).records,[],'live view matches the persisted retention');
});

test('history requests initialize persistence, and restart restores one result with the profile snapshot',async()=>{
 let store,data=null,etag=null;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,data);
   return Response.json({digest:hash(JSON.stringify(request.snapshot))});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);
  data=structuredClone(request.db);etag=randomUUID();return Response.json({etag});
 };
 store=openPersistence(send);
 await store.handlePersistence({url:'/history',method:'POST'},{});
 const players=[store.profiles.register(keyA,'花'),store.profiles.register(keyB,'星')];
 store.profiles.settle(fixtureMatch(players),2,{finishedAt:123,reason:'対戦終了'});
 assert(await store.flush());
 const restarted=openPersistence(send);
 await restarted.handlePersistence({url:'/history',method:'POST'},{});
 assert.equal(restarted.profiles.history(keyA).records[0].outcome,'draw');
 assert.equal(restarted.profiles.get(keyA).draws,1);
 const down=openPersistence(async()=>new Response(null,{status:503}));
 await assert.rejects(down.handlePersistence({url:'/history',method:'POST'},{}));
 assert.equal(down.profiles.history,undefined,'outages must not synthesize a blank history database');
});

test('asynchronous persistence gates result and history responses, retains reservations on failure, and retries once',async t=>{
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
 let stored=null,etag=null,hold=null,started=null,now=100,saves=0,retryNow=0;
 const send=async(url,{body})=>{
  const request=JSON.parse(body);
  if(request.action==='match-archive-save')return Response.json({digest:hash(JSON.stringify(request.archive))});
  if(request.action==='load')return Response.json({data:stored,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,stored);
   return Response.json({digest:hash(JSON.stringify(request.snapshot))});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);
  if(hold){
   const pending=hold;started.resolve();
   if(!await pending.promise)return new Response(null,{status:503});
  }
  stored=structuredClone(request.db);etag=randomUUID();saves++;
  return Response.json({etag});
 };
 const store=openPersistence(send,{retryClock:()=>retryNow});
 const call=await api(t,{...store,clock:()=>now,disconnectMs:10000,selectionMs:5000});
 const [A,B]=await pair(call);
 assert.equal(saves,2);
 hold=deferred();started=deferred();
 let leaveReturned=false;
 const leaving=call('/leave',B,{},503).then(data=>{leaveReturned=true;return data});
 await started.promise;
 assert.equal(leaveReturned,false);
 assert.equal(stored.players[hash(keyA)].wins,0);
 let historyReturned=false;
 const history=call('/history',null,{profileKey:keyA},503).then(data=>{historyReturned=true;return data});
 assert.equal((await call('/health')).ok,true,'other requests can run during the storage round trip');
 assert.equal(leaveReturned,false);assert.equal(historyReturned,false);
 hold.resolve(false);
 await leaving;await history;
 assert.equal(stored.players[hash(keyA)].wins,0,'no successful outcome was reported without a durable snapshot');
 assert.equal(store.profiles.get(keyA).wins,1,'the queued result is retained for an idempotent retry');
 // The storage adapter rejects these while its failed write remains pending.
 // The old match must still own the profile until a successful retry.
 await call('/queue',null,{profileKey:keyA,party:{ids:idsA}},503);
 await call('/profile',null,{profileKey:keyA,nickname:'改名'},503);
 assert.equal(store.profiles.get(keyA).nickname,'花');
 hold=deferred();started=deferred();now=400;retryNow=12001;
 let stateReturned=false;
 const state=call('/state',A).then(data=>{stateReturned=true;return data});
 await started.promise;
 assert.equal(stateReturned,false);
 let blockedQueueReturned=false;
 const queued=call('/queue',null,{profileKey:keyA,party:{ids:idsA}}).then(data=>{blockedQueueReturned=true;return data});
 let durableHistoryReturned=false;
 const durableHistory=call('/history',null,{profileKey:keyA}).then(data=>{durableHistoryReturned=true;return data});
 await call('/health');
 assert.equal(blockedQueueReturned,false);assert.equal(durableHistoryReturned,false);
 hold.resolve(true);
 const completed=await state;
 assert.equal(completed.phase,'finished');assert.deepEqual(completed.result,{winner:0,reason:'降参'});
 assert.equal((await durableHistory).records[0].finishedAt,100);
 assert((await queued).token,'the profile is available only after durable completion');
 assert.equal(stored.players[hash(keyA)].wins,1);assert.equal(stored.players[hash(keyA)].history.length,1);assert.equal(saves,3);
 hold=null;
 const restarted=openPersistence(send);
 await restarted.handlePersistence({url:'/history',method:'POST'},{});
 assert.equal(restarted.profiles.history(keyA).records.length,1);
 assert.equal(restarted.profiles.get(keyA).wins,1);
});

test('concurrent availability checks reserve one queue slot per profile',async t=>{
 const call=await api(t);
 await call('/profile',null,{profileKey:keyA,nickname:'花'});
 await call('/profile',null,{profileKey:keyB,nickname:'星'});
 const simultaneous=await Promise.all([
  call('/queue',null,{profileKey:keyA,party:{ids:idsA}},[200,409]),
  call('/queue',null,{profileKey:keyA,party:{ids:idsA}},[200,409])
 ]);
 assert.equal(simultaneous.filter(result=>result.token).length,1);
 const A=simultaneous.find(result=>result.token).token;
 const B=(await call('/queue',null,{profileKey:keyB,party:{ids:idsB}})).token;
 assert.equal((await call('/state',A)).matchId,(await call('/state',B)).matchId);
 await call('/leave',B,{});
 assert.equal((await call('/history',null,{profileKey:keyA})).records.length,1);
});

test('a one-sided disconnect forfeits a rated match on either side and is recorded once',async t=>{
 for(const disconnected of [0,1]){
  let now=1000;
  const profiles=createProfiles(),call=await api(t,{profiles,clock:()=>now,disconnectMs:45,selectionMs:120,turnMs:90});
  const tokens=await pair(call),keys=[keyA,keyB],winner=1-disconnected;
  await call('/select',tokens[0],{revision:0,ids:idsA.slice(0,3)});
  await call('/select',tokens[1],{revision:0,ids:idsB.slice(0,3)});
  now+=30;await call('/state',tokens[winner]);
  now+=16;
  const result=await call('/state',tokens[winner]);
  assert.deepEqual(result.result,{winner,reason:'切断'});
  assert.deepEqual((await call('/state',tokens[disconnected])).result,result.result);
  assert.equal(profiles.get(keys[winner]).wins,1);
  assert.equal(profiles.get(keys[disconnected]).losses,1);
  assert.equal(profiles.get(keys[winner]).rating,1022);
  assert.equal(profiles.get(keys[disconnected]).rating,984);
  assert.equal(profiles.history(keys[winner]).records[0].outcome,'win');
  assert.equal(profiles.history(keys[disconnected]).records[0].outcome,'loss');
  assert.equal(profiles.history(keys[disconnected]).records[0].reason,'切断');
  await call('/leave',tokens[disconnected],{});
  assert.equal(profiles.history(keys[disconnected]).records.length,1);
 }
});
