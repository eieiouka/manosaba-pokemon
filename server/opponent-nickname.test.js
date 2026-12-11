import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer,view} from './index.js';
import {createProfiles,profileView} from './profiles.js';

const keys=['a'.repeat(64),'b'.repeat(64)];
const hash=value=>createHash('sha256').update(value).digest('hex');
const parties=[['ema','sherry','hanna','hiro','margo','nanoka'],['anan','miria','noa','reia','arisa','coco']];
const adminPassword='synthetic-admin-password-for-nickname-tests';

async function api(t,data=null){
 let now=1000,saved=data===null?null:structuredClone(data);
 const profiles=createProfiles(data===null?null:structuredClone(data),db=>{saved=structuredClone(db)});
 const server=createServer({profiles,clock:()=>now,turnMs:100,disconnectMs:10000,adminPassword});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 const call=async(path,token,body)=>{
  const response=await fetch(root+path,{method:body===undefined?'GET':'POST',
   headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal(response.status,200,path);
  return response.json();
 };
 return {profiles,call,snapshot:()=>structuredClone(saved),setNow:value=>{now=value}};
}

async function play(api,names,expectedOpponents,order=[0,1]){
 const {call,profiles}=api,tokens=[];
 for(let i=0;i<2;i++)assert.equal((await call('/profile',null,{profileKey:keys[i],nickname:names[i]})).profile.nickname,names[i]);
 for(const i of order)tokens[i]=(await call('/queue',null,{profileKey:keys[i],party:{ids:parties[i]}})).token;
 const assertViews=async phase=>{
  const states=[];
  for(let i=0;i<2;i++){
   const state=await call('/state',tokens[i]);states.push(state);
   assert.equal(state.phase,phase);
   assert.equal(state.side,order.indexOf(i));
   assert.equal(state.profile.nickname,names[i],'own profile keeps its full nickname');
   assert.equal(state.players[state.side].nickname,names[i],'own player card keeps its full nickname');
   assert.equal(state.players[1-state.side].nickname,expectedOpponents[i],'only the opponent card is filtered');
   assert.equal(profiles.get(keys[i]).nickname,names[i],'reading the other perspective must not rename a profile');
  }
  assert.equal(states[0].matchId,states[1].matchId);
  return states;
 };
 await assertViews('selection');
 for(let i=0;i<2;i++)await call('/select',tokens[i],{revision:0,ids:parties[i].slice(0,3)});
 const battling=await assertViews('battle');
 // Leave one valid action pending, then let the other side's clock expire.
 // Both sessions remain available for inspecting the finished perspectives.
 await call('/action',tokens[0],{revision:battling[0].revision,action:battling[0].allowed.find(action=>action.kind==='move')});
 api.setNow(battling[0].deadline+1);
 const finished=await assertViews('finished');
 assert.equal(finished[0].result.winner,finished[0].side);
 assert.equal(finished[0].ratingChange,16);assert.equal(finished[0].profile.rating,1016);assert.equal(finished[0].profile.wins,1);
 assert.equal(finished[1].ratingChange,-16);assert.equal(finished[1].profile.rating,984);assert.equal(finished[1].profile.losses,1);
 return {tokens,finished};
}

async function assertPrivateAndRawViews(api,names,expectedOpponents){
 const {call,profiles}=api,snapshot=api.snapshot();
 const originals=keys.map(key=>structuredClone(profiles.get(key)));
 for(let i=0;i<2;i++){
  const history=await call('/history',null,{profileKey:keys[i]});
  assert.equal(history.records.length,1);
  assert.equal(history.records[0].opponent.nickname,expectedOpponents[i]);
  assert.equal(history.records[0].outcome,i===0?'win':'loss');
  assert.equal(history.records[0].ratingChange,i===0?16:-16);
  assert.equal((await call('/profile',null,{profileKey:keys[i]})).profile.nickname,names[i]);
  assert.equal(snapshot.players[hash(keys[i])].nickname,names[i]);
  assert.equal(snapshot.players[hash(keys[i])].history[0].opponent.nickname,names[1-i]);
  assert.equal(profiles.get(keys[i]).history[0].opponent.nickname,names[1-i]);
  // The direct personal-history projection is also an independent copy.
  const projected=profiles.history(keys[i]);projected.records[0].opponent.nickname='表示コピーだけを変更';
  assert.equal(profiles.get(keys[i]).history[0].opponent.nickname,names[1-i]);
 }
 const users=await call('/admin/users',adminPassword);
 assert.deepEqual(users.users.map(player=>player.nickname).sort(),[...names].sort());
 const archive=await call('/admin/history',adminPassword);
 assert.equal(archive.records.length,1);
 for(let i=0;i<2;i++){
  const row=archive.records[0].participants.find(player=>player.player===names[i]);
  assert(row);assert.equal(row.opponent.nickname,names[1-i]);
 }
 const leaderboard=await call('/leaderboard');
 assert.deepEqual(leaderboard.players.map(player=>player.nickname).sort(),[...names].sort(),'public ranking is outside this display change');
 assert.deepEqual(api.snapshot(),snapshot,'read endpoints do not rewrite the saved snapshot');
 keys.forEach((key,i)=>assert.deepEqual(profiles.get(key),originals[i]));
}

for(const order of [[0,1],[1,0]])test(`one targeted opponent is filtered throughout an HTTP match with queue order ${order.join(',')}`,async t=>{
 const server=await api(t),names=['閲覧者','名言bOtナノカ'],opponents=['ナノカ','閲覧者'];
 await play(server,names,opponents,order);
 await assertPrivateAndRawViews(server,names,opponents);
 const restarted=await api(t,server.snapshot());
 await assertPrivateAndRawViews(restarted,names,opponents);
});

for(const [label,names,opponents] of [
 ['both targeted players',['閲覧者名言BOT','名Bot言ナノカ'],['名Bot言ナノカ','閲覧者名言BOT']],
 ['multiple nested markers',['閲覧者','b名Bot言otナノカ'],['ナノカ','閲覧者']],
 ['empty result and a viewer with only one marker',['閲覧者Bot','名Bot言'],['','閲覧者Bot']],
 ['opponent containing only one marker',['閲覧者','ナノカBot'],['ナノカBot','閲覧者']]
])test(`opponent nickname HTTP projections handle ${label} without changing stored identities`,async t=>{
 const server=await api(t);
 await play(server,names,opponents);
 await assertPrivateAndRawViews(server,names,opponents);
});

test('personal history uses the viewer current nickname for the exception while retaining match-time opponent names',async t=>{
 const server=await api(t),names=['閲覧者','名Bot言ナノカ'];
 await play(server,names,['ナノカ','閲覧者']);
 const read=async()=>((await server.call('/history',null,{profileKey:keys[0]})).records[0].opponent.nickname);
 assert.equal(await read(),'ナノカ');
 await server.call('/profile',null,{profileKey:keys[0],nickname:'閲覧者名言BOT'});
 assert.equal(await read(),names[1],'becoming a targeted viewer reveals the original match-time name');
 await server.call('/profile',null,{profileKey:keys[1],nickname:'改名したナノカ'});
 assert.equal(await read(),names[1],'the opponent snapshot does not follow the opponent current nickname');
 await server.call('/profile',null,{profileKey:keys[0],nickname:names[0]});
 assert.equal(await read(),'ナノカ','becoming an ordinary viewer filters the historical target again');
 assert.equal(server.profiles.get(keys[0]).history[0].opponent.nickname,names[1]);
 assert.equal(server.profiles.adminHistory({nickname:names[0]}).records[0].opponent.nickname,names[1]);
 assert.equal(server.snapshot().players[hash(keys[0])].history[0].opponent.nickname,names[1]);
 const restarted=await api(t,server.snapshot());
 assert.equal((await restarted.call('/history',null,{profileKey:keys[0]})).records[0].opponent.nickname,'ナノカ');
 await restarted.call('/profile',null,{profileKey:keys[0],nickname:'閲覧者名言BOT'});
 assert.equal((await restarted.call('/history',null,{profileKey:keys[0]})).records[0].opponent.nickname,names[1]);
 assert.equal(restarted.profiles.adminHistory({nickname:'閲覧者名言BOT'}).records[0].opponent.nickname,names[1]);
 assert.equal(restarted.profiles.get(keys[0]).rating,1016);assert.equal(restarted.profiles.get(keys[1]).rating,984);
});

function deepFreeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.freeze(value);Object.values(value).forEach(deepFreeze);
 }
 return value;
}

test('opposite public view projections never mutate shared profiles, frozen cards or final profiles',()=>{
 const names=['閲覧者','名Bot言ナノカ'];
 for(const finished of [false,true]){
  const players=names.map((nickname,i)=>({profile:{nickname,rating:1000,wins:0,losses:0,draws:0},party:{ids:parties[i]},code:''}));
  const match={id:'nickname-view-immutability',state:null,result:finished?{winner:0,reason:'時間切れ'}:null,
   rated:true,revision:0,players,profileCards:players.map(player=>profileView(player.profile)),selections:[null,null],actions:[null,null],
   ...(finished?{finalProfiles:players.map(player=>profileView(player.profile))}:{})};
  const original=structuredClone(match);deepFreeze(match);
  const ordinary=view(match,0,1000),targeted=view(match,1,1000);
  assert.equal(ordinary.players[1].nickname,'ナノカ');
  assert.equal(targeted.players[1].nickname,names[1]);
  assert.equal(targeted.profile.nickname,names[1]);
  assert.deepEqual(view(match,0,1000),ordinary,'reading the opposite side does not contaminate the first side');
  ordinary.players[1].nickname='変更した表示コピー';
  assert.equal(view(match,1,1000).players[1].nickname,names[1]);
  assert.deepEqual(match,original);
 }
});
