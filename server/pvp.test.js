import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,normalizeParty,view,allowedActions} from './index.js';
import {startSequence,resolveSequence} from '../src/battle.js';
const a=['ema','sherry','hanna','hiro','margo','nanoka'],b=['anan','miria','noa','reia','arisa','coco'];
test('normalizes legal builds and rejects malformed parties',()=>{
 assert.throws(()=>normalizeParty({ids:['ema']}));
 const p=normalizeParty({ids:a,training:{ema:{points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]}},loadouts:{ema:{item:'sash',moves:['まじょごろし','マジカルフレイム','ハイパーボイス','ムーンフォース']},sherry:{item:'sash'}}});
 assert.equal(p.builds.ema.item,'sash');assert.equal(p.builds.sherry.item,null);assert.equal(p.builds.ema.points[0],32);assert.equal(p.builds.ema.moves[3].name,'ムーンフォース');
});
test('queue, selection, simultaneous actions, private opponent information and surrender',async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 async function call(path,token,body,status=200){const r=await fetch(url+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});assert.equal(r.status,status);return r.json()}
 try{
  const A=(await call('/queue',null,{party:{ids:a}})).token;
  assert.equal((await call('/state',A)).phase,'queue');
  const B=(await call('/queue',null,{party:{ids:b}})).token;
  const x=await call('/state',A),y=await call('/state',B);assert.equal(x.phase,'selection');assert.equal(x.matchId,y.matchId);
  await call('/select',A,{revision:0,ids:['ema','hanna','hiro']});
  const waiting=await call('/state',B);assert.equal(waiting.selected,false);assert.equal(waiting.battle,null);assert.equal(waiting.selections,undefined);
  await call('/select',B,{revision:0,ids:['miria','anan','noa']});
  const first=await call('/state',A);assert.equal(first.phase,'battle');assert.equal(first.battle.own[0].id,'ema');assert.equal(first.battle.enemy.id,'miria');assert.equal(first.battle.enemy.stats,undefined);assert.equal(first.battle.enemySeen.length,1);assert.equal(first.battle.enemy.moves.length,0);
  await call('/action',A,{revision:first.revision,action:{kind:'move',index:99}},400);
  const rev=first.revision;const locked=await call('/action',A,{revision:rev,action:{kind:'move',index:2}});assert.equal(locked.waiting,true);
  const other=await call('/state',B);assert.equal(other.revision,rev);assert.equal(other.battle.turn,1);assert.equal(other.battle.enemy.moves.length,0);
  await call('/action',B,{revision:rev,action:{kind:'move',index:1}});
  const next=await call('/state',A);assert.equal(next.revision,rev+1);assert.equal(next.battle.turn,2);assert.equal(next.waiting,false);
  await call('/action',A,{revision:rev,action:{kind:'move',index:2}},409);
  await call('/leave',B,{});assert.equal((await call('/state',A)).result.winner,0);
 }finally{await new Promise(r=>server.close(r))}
});
test('PvP preserves human action against Hanna and Sherry',()=>{
 const s=startSequence(['hanna','ema','hiro'],['nanoka','sherry','noa']).at(-1).state;
 const r=resolveSequence(s,{kind:'move',index:3},()=>.99,{pvp:true,opponentAction:{kind:'switch',index:1}}).at(-1).state;
 assert.equal(r.active[1],1);
});
test('manual pivot for second player and turn continuation',()=>{
 const s=startSequence(['hanna','sherry','ema'],['hiro','noa','nanoka']).at(-1).state;
 const r=resolveSequence(s,{kind:'move',index:3},()=>.5,{pvp:true,opponentAction:{kind:'move',index:2}}).at(-1).state;
 assert.equal(r.pendingSwitch?.reason,'pivot');assert.equal(r.pendingSwitch.side,1);
 const next=resolveSequence(r,{kind:'switch',index:1},()=>.5,{pvp:true}).at(-1).state;assert.equal(next.active[1],1);assert.equal(next.turn,2);
});
test('both players can manually choose simultaneous replacements',()=>{
 const s=startSequence(['ema','sherry','hanna'],['hiro','noa','nanoka']).at(-1).state;
 s.teams[0][0].hp=0;s.teams[1][0].hp=0;s.pendingSwitch={reason:'replacement',sides:[0,1]};
 const r=resolveSequence(s,{kind:'switch',index:2},()=>.5,{pvp:true,replacements:{0:2,1:2}}).at(-1).state;
 assert.deepEqual(r.active,[2,2]);assert.equal(r.pendingSwitch,null);assert.equal(r.turn,s.turn);
});

async function api(t,options={}){
 const server=createServer(options);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port;
 return async(path,token,body,status=200,origin='https://manosaba-pokemon.vercel.app')=>{
  const r=await fetch(url+path,{
   method:body===undefined?'GET':'POST',
   headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:JSON.stringify(body)
  });
  assert.equal(r.status,status,path);
  if(status!==403)assert.equal(r.headers.get('access-control-allow-origin'),origin);
  return r.json();
 };
}
test('room codes isolate random matchmaking, support cancellation and hide credentials',async t=>{
 const call=await api(t);
 const info=await call('/health');
 assert.equal(info.codes,true);assert.equal(info.version,3);assert.equal(info.profiles,true);
 await call('/queue',null,{party:{ids:a},code:'123'},400);
 await call('/queue',null,{party:{ids:a},code:'1234!'},400);
 await call('/queue',null,{party:{ids:a},code:'ABCD'},403,'https://example.org');
 await call('/state','unknown',undefined,401);
 const find=async code=>(await call('/queue',null,{party:{ids:a},code})).token;
 const first=await find('abcd'),random=await find(),other=await find('1234');
 for(const token of [first,random,other])assert.equal((await call('/state',token)).phase,'queue');
 await call('/leave',other,{});
 await call('/state',other,undefined,401);
 const retry=await find('1234');
 assert.equal((await call('/state',retry)).phase,'queue');
 const second=await find('ABcD'),third=await find('');
 const left=await call('/state',first),right=await call('/state',second);
 assert.equal(left.phase,'selection');assert.equal(left.code,'ABCD');
 assert.equal(left.matchId,right.matchId);assert.notEqual(left.matchId,(await call('/state',third)).matchId);
 assert.equal((await call('/state',random)).matchId,(await call('/state',third)).matchId);
 assert.ok(!JSON.stringify(left).includes(second));
 await call('/select',first,{revision:0,ids:a.slice(0,3)});
 assert.deepEqual((await call('/state',first)).selection,a.slice(0,3));
 assert.deepEqual((await call('/state',second)).selection,[]);
 await call('/select',first,{revision:0,ids:a.slice(1,4)},400);
});
test('server clock enforces selection, late heartbeats, expired queues and disconnected players',async t=>{
 let now=1000;
 const call=await api(t,{clock:()=>now,disconnectMs:100,selectionMs:50});
 const find=async()=> (await call('/queue',null,{party:{ids:a}})).token;
 const old=await find();now+=101;
 const A=await find();await call('/state',old,undefined,401);
 assert.equal((await call('/state',A)).phase,'queue');
 const B=await find();
 const state=await call('/select',A,{revision:0,ids:a.slice(1,4)});
 assert.equal(state.serverNow,now);assert.equal(state.deadline,now+50);
 now+=51;
 await call('/select',B,{revision:0,ids:a.slice(0,3)},409);
 const autoA=await call('/state',A),autoB=await call('/state',B);
 assert.equal(autoA.phase,'battle');assert.equal(autoB.phase,'battle');
 assert.deepEqual(autoA.selection,a.slice(1,4));assert.deepEqual(autoB.selection,a.slice(0,3));
 assert.equal(autoA.result,null);assert.equal(autoA.revision,1);
 assert.equal(autoA.battle.turn,1);assert.equal(autoA.deadline,now+90000);
 const C=await find(),D=await find();
 now+=101;
 assert.deepEqual((await call('/state',D)).result,{winner:2,reason:'切断'});
 assert.deepEqual((await call('/state',C)).result,{winner:2,reason:'切断'});
});
test('a player can reconnect within grace, after expiry the remaining player wins',async t=>{
 let now=5000;
 const call=await api(t,{clock:()=>now,disconnectMs:45,selectionMs:120});
 const A=(await call('/queue',null,{party:{ids:a}})).token;
 const B=(await call('/queue',null,{party:{ids:b}})).token;
 now+=40;
 assert.equal((await call('/state',A)).phase,'selection');
 now+=6;
 assert.deepEqual((await call('/state',B)).result,{winner:0,reason:'切断'});
 await call('/leave',A,{});
 assert.equal((await call('/state',B)).result.winner,0);
});
test('player two chooses pivot target while the other action remains concealed',async t=>{
 const call=await api(t);
 const A=(await call('/queue',null,{party:{ids:b}})).token;
 const B=(await call('/queue',null,{party:{ids:a}})).token;
 await call('/select',A,{revision:0,ids:['noa','miria','anan']});
 await call('/select',B,{revision:0,ids:['hiro','sherry','ema']});
 await call('/action',A,{revision:1,action:{kind:'move',index:1}});
 await call('/action',A,{revision:1,action:{kind:'move',index:0}},400);
 const p=await call('/action',B,{revision:1,action:{kind:'move',index:2}});
 assert.equal(p.battle.pending,true);assert.equal(p.battle.turn,1);
 assert.deepEqual(p.allowed,[{kind:'switch',index:1},{kind:'switch',index:2}]);
 assert.deepEqual(p.battle.enemy.moves,[]);assert.equal(p.battle.pendingSwitch,undefined);
 assert.ok(!JSON.stringify(p).includes('ねっとう'));
 const x=await call('/state',A);
 assert.deepEqual(x.allowed,[]);assert.deepEqual(x.battle.enemy.moves,['とんぼがえり']);
 assert.ok(p.battle.logs.some(l=>l.includes('自分の二階堂ヒロのとんぼがえり')));
 assert.ok(x.battle.logs.some(l=>l.includes('相手の二階堂ヒロのとんぼがえり')));
 const next=await call('/action',B,{revision:2,action:{kind:'switch',index:1}});
 assert.equal(next.battle.ownActive,1);assert.equal(next.battle.turn,2);
 assert.deepEqual(next.battle.enemy.moves,['ねっとう']);
});
test('two clients complete a full game using extended moves and manual replacements',async t=>{
 const call=await api(t);
 const A=(await call('/queue',null,{code:'TEST2026',party:{ids:a,loadouts:{ema:{moves:['マジカルシャイン','ハイパーボイス','ムーンフォース','あくのはどう']}}}})).token;
 const B=(await call('/queue',null,{code:'TEST2026',party:{ids:b,loadouts:{noa:{moves:['なみのり','ねっとう','えきたいそうさ','ねむる']}}}})).token;
 await call('/select',A,{revision:0,ids:['ema','sherry','hiro']});
 await call('/select',B,{revision:0,ids:['noa','miria','reia']});
 const tokens=[A,B];
 for(let step=0;step<80;step++){
  const views=await Promise.all(tokens.map(token=>call('/state',token)));
  const [x,y]=views;
  assert.equal(x.revision,y.revision);
  if(step===0){
   assert.equal(x.battle.own[0].moves[0].name,'マジカルシャイン');
   assert.equal(y.battle.own[0].moves[0].name,'なみのり');
   assert.deepEqual(x.battle.enemy.moves,[]);
  }
  if(x.phase==='finished'){
   assert.equal(x.result.reason,'対戦終了');assert.deepEqual(y.result,x.result);
   assert.ok(views.some(v=>v.battle.own.every(c=>c.hp===0)));
   return;
  }
  assert.ok(views.some(v=>v.allowed.length));
  for(const v of views){
   if(!v.allowed.length)continue;
   const own=v.battle.own[v.battle.ownActive];
   const action=v.allowed.find(a=>a.kind==='move'&&own.moves[a.index]?.category!=='status')??v.allowed[0];
   await call('/action',tokens[v.side],{revision:v.revision,action});
  }
 }
 assert.fail('match did not end');
});

import {createProfiles,ratingDelta} from './profiles.js';
import {rankOf,ranks,rankThresholds,nextRating} from '../src/ladder.js';
const keyA='a'.repeat(64),keyB='b'.repeat(64);
test('all 17 divisions, exact thresholds and symmetric Elo changes',()=>{
 assert.equal(ranks.length,17);
 assert.equal(rankOf(984),'モンスターボール級4');
 assert.equal(rankOf(1100),'モンスターボール級3');
 assert.equal(rankOf(1200),'モンスターボール級2');
 assert.equal(rankOf(1400),'モンスターボール級1');
 assert.equal(rankOf(1600),'スーパーボール級4');
 assert.equal(rankOf(1800),'スーパーボール級4');
 assert.equal(rankOf(2200),'スーパーボール級3');
 assert.equal(rankOf(2600),'スーパーボール級2');
 assert.equal(rankOf(3000),'スーパーボール級1');
 assert.equal(rankOf(3800),'ハイパーボール級4');
 assert.equal(rankOf(4100),'ハイパーボール級3');
 assert.equal(rankOf(4700),'ハイパーボール級2');
 assert.equal(rankOf(5300),'ハイパーボール級1');
 assert.equal(rankOf(6000),'マスターボール級4');
 assert.equal(rankOf(9000),'マスターボール級1');
 assert.equal(rankOf(10000),'チャンピオン級1');
 assert.equal(nextRating(1900),2000);
 assert.equal(nextRating(3000),3500);
 assert.equal(nextRating(3500),4100);
 assert.equal(nextRating(4100),4700);
 assert.equal(nextRating(4700),5300);
 assert.equal(nextRating(5300),6000);
 assert.equal(nextRating(10000),null);
 for(let i=1;i<ranks.length;i++){
  const at=rankThresholds[i];
  assert.equal(nextRating(at-1),at);
  assert.equal(rankOf(at-1),ranks[i-1]);
  assert.equal(rankOf(at),ranks[i]);
 }
 assert.equal(ratingDelta(1000,1000,0),16);
 assert.equal(ratingDelta(1000,1000,2),0);
 assert.equal(ratingDelta(2400,900,0),3);
 assert.equal(ratingDelta(900,2400,1),-3);
 assert.equal(ratingDelta(900,2400,0),29);
});
test('nickname validation, uniqueness, protected updates, recovery from saved snapshots',async t=>{
 const saves=[];
 const call=await api(t,{profiles:createProfiles(null,db=>saves.push(db))});
 const profile=(profileKey,nickname,status)=>call('/profile',null,{profileKey,nickname,wins:20,rating:4000},status);
 assert.equal((await profile(keyA)).profile,null);
 await profile('fake','テスト',400);
 for(const bad of ['\u202eabc','\nA','\t','1234567890123','　',12345])await profile(keyA,bad,400);
 const first=await profile(keyA,'　Ａｌｉｃｅ　');
 assert.deepEqual(first.profile,{nickname:'Ａｌｉｃｅ',rating:1000,nextRating:1100,rank:'モンスターボール級4',wins:0,losses:0,draws:0});
 await profile(keyB,'aLICE',409);
 await profile(keyA,'ナノカ');
 await profile(keyB,'Alice');
 assert.equal(saves.length,3);
 assert.equal((await profile(keyA.toUpperCase())).profile.nickname,'ナノカ');
 assert(!JSON.stringify(saves).includes(keyA));
 assert(!JSON.stringify(saves).includes(keyB));
 assert.equal(createProfiles(saves[0]).get(keyA).nickname,'Ａｌｉｃｅ');
 const reopened=await api(t,{profiles:createProfiles(saves.at(-1))});
 assert.equal((await reopened('/profile',null,{profileKey:keyA})).profile.nickname,'ナノカ');
 await reopened('/profile',null,{profileKey:keyA,nickname:'Alice'},409);
});
test('ranked random match exposes public cards only, rejects overlap, settles once and isolates old results',async t=>{
 const saves=[];
 const call=await api(t,{profiles:createProfiles(null,db=>saves.push(db))});
 const find=(profileKey,status)=>call('/queue',null,{profileKey,party:{ids:a},rating:2000},status);
 await find(keyA,404);
 await call('/profile',null,{profileKey:keyA,nickname:'花'});
 await call('/profile',null,{profileKey:keyB,nickname:'星'});
 const A=(await find(keyA)).token;
 await find(keyA,409);
 await call('/profile',null,{profileKey:keyA,nickname:'月'},409);
 const B=(await find(keyB)).token;
 await find(keyB,409);
 const opening=await call('/state',A);
 assert(opening.rated);
 assert.deepEqual(opening.players,[{nickname:'花',rank:ranks[0]},{nickname:'星',rank:ranks[0]}]);
 assert(!JSON.stringify(opening).includes(keyB));
 assert(!JSON.stringify(opening).includes(Object.keys(saves[1].players)[1]));
 const loss=await call('/leave',B,{winner:1});
 assert.equal(loss.ratingChange,-16);assert.equal(loss.profile.losses,1);assert.equal(loss.profile.rating,984);
 const won=await call('/state',A);
 assert.equal(won.profile.rating,1022);assert.equal(won.ratingChange,22);assert.equal(won.profile.wins,1);
 await call('/leave',B,{},401);
 const next=(await find(keyA)).token;
 const second=(await find(keyB)).token;
 await call('/leave',next,{});
 assert.equal((await call('/state',second)).profile.wins,1);
 assert.deepEqual((await call('/state',A)).profile,won.profile);
 assert.equal(saves.length,4);
 assert.equal(createProfiles(saves[2]).get(keyA).rating,1022);
 assert.equal(createProfiles(saves[3]).get(keyB).losses,1);
});
test('coded and legacy guest matches do not update profiles, cutoff and draw processed exactly once',async t=>{
 let now=100;
 const call=await api(t,{disconnectMs:100,selectionMs:200,clock:()=>now});
 const find=async(profileKey,code)=>(await call('/queue',null,{profileKey,code,party:{ids:a}})).token;
 await call('/profile',null,{profileKey:keyA,nickname:'月'});
 await call('/profile',null,{profileKey:keyB,nickname:'星'});
 for(const [code,guest] of [['HELLO',false],['HELLO',true]]){
  const left=await find(keyA,code),right=await find(guest?undefined:keyB,code);
  assert.equal((await call('/state',left)).rated,false);
  await call('/leave',right,{});
  const result=await call('/state',left);
  assert.equal(result.ratingChange,null);assert.equal(result.profile.wins,0);
 }
 const A=await find(keyA),guest1=await find(),guest2=await find();
 assert.equal((await call('/state',A)).phase,'queue');
 const anonymous=await call('/state',guest1);
 assert.equal(anonymous.phase,'selection');
 assert.equal(anonymous.rated,false);
 assert.equal(anonymous.matchId,(await call('/state',guest2)).matchId);
 const B=await find(keyB);
 assert.equal((await call('/state',A)).rated,true);
 now+=101;
 for(const player of [A,B]){
  const result=await call('/state',player);
  assert.equal(result.profile.draws,1);assert.equal(result.ratingChange,0);
 }
 const C=await find(keyA),D=await find(keyB);
 now+=70;await call('/state',D);now+=40;
 const late=await call('/state',C);
 assert.equal(late.ratingChange,-16);
 const other=await call('/state',D);
 assert.equal(other.ratingChange,22);
 assert.equal(other.profile.wins,1);
 assert.equal(other.profile.draws,1);
});

test('champion and first division see each other in one ranked queue',async t=>{
 const profiles=createProfiles();
 const one=profiles.register(keyA,'初対戦'),two=profiles.register(keyB,'王者');
 two.rating=10000;
 const call=await api(t,{profiles});
 const find=async profileKey=>(await call('/queue',null,{profileKey,party:{ids:a}})).token;
 const A=await find(keyA),B=await find(keyB);
 for(const token of [A,B]){
  const data=await call('/state',token);
  assert.equal(data.phase,'selection');
  assert.equal(data.rated,true);
  assert.deepEqual(data.players,[{nickname:one.nickname,rank:ranks[0]},{nickname:two.nickname,rank:ranks.at(-1)}]);
 }
 await call('/leave',B,{});
 assert.equal((await call('/state',A)).ratingChange,42);
});

test('HTTP settlement enforces minimum wins and maximum losses on either side while preserving rank floors',async t=>{
 for(const scenario of [
  {name:'raw 31 above the floor',rating:3050,rawLoss:31,loss:20,win:41},
  {name:'raw 32 above the floor',rating:6900,rawLoss:32,loss:20,win:42},
  {name:'equal ratings',rating:1000,rawLoss:16,loss:16,win:22},
  {name:'protected rank floor',rating:3500,rawLoss:31,loss:0,win:42},
  {name:'favored winner receives at least fifteen',rating:1000,winnerRating:3050,rawLoss:1,loss:1,win:15},
  {name:'champion winner receives at least fifteen',rating:1000,winnerRating:10000,rawLoss:1,loss:1,win:15}
 ])for(const losingSide of [0,1])await t.test(scenario.name+' / losing side '+losingSide,async t=>{
  const profiles=createProfiles(),keys=[keyA,keyB];
  const players=keys.map((key,i)=>profiles.register(key,'減少上限'+i));
  const winnerRating=scenario.winnerRating??1000;
  players[losingSide].rating=scenario.rating;
  players[1-losingSide].rating=winnerRating;
  assert.equal(ratingDelta(scenario.rating,winnerRating,1),-scenario.rawLoss,'raw Elo is unchanged');
  const call=await api(t,{profiles}),tokens=[];
  for(const key of keys)tokens.push((await call('/queue',null,{profileKey:key,party:{ids:a}})).token);
  const lost=await call('/leave',tokens[losingSide],{});
  const won=await call('/state',tokens[1-losingSide]);
  const expectedChange=scenario.loss===0?0:-scenario.loss;
  assert.equal(lost.ratingChange,expectedChange);
  assert.equal(lost.profile.rating,scenario.rating-scenario.loss);
  assert.equal(lost.profile.losses,1,'a protected loss still counts as a loss');
  assert.equal(won.ratingChange,scenario.win,'the loss cap does not reduce the winner reward');
  assert.equal(won.profile.rating,winnerRating+scenario.win);
  const row=(await call('/history',null,{profileKey:keys[losingSide]})).records[0];
  assert.equal(row.outcome,'loss');assert.equal(row.ratingBefore,scenario.rating);
  assert.equal(row.ratingAfter,lost.profile.rating);assert.equal(row.ratingChange,expectedChange);
 });
});

test('both unfinished selections default to the first three in each saved party; action timeout still forfeits',async t=>{
 let now=1000;
 const call=await api(t,{clock:()=>now,selectionMs:100,turnMs:100,disconnectMs:1000});
 const A=(await call('/queue',null,{party:{ids:a}})).token;
 const B=(await call('/queue',null,{party:{ids:b}})).token;
 now+=100;
 const aa=await call('/state',A),bb=await call('/state',B);
 assert.equal(aa.phase,'battle');assert.equal(bb.phase,'battle');
 assert.deepEqual(aa.selection,a.slice(0,3));assert.deepEqual(bb.selection,b.slice(0,3));
 assert.deepEqual(aa.battle.own.map(c=>c.id),a.slice(0,3));
 assert.deepEqual(bb.battle.own.map(c=>c.id),b.slice(0,3));
 await call('/action',A,{revision:aa.revision,action:{kind:'move',index:0}});
 now+=100;
 assert.deepEqual((await call('/state',A)).result,{winner:0,reason:'時間切れ'});
});

test('PvP playback contains ordered public frames and never exposes an opponent build',async t=>{
 const call=await api(t);
 const A=(await call('/queue',null,{party:{ids:a}})).token;
 const B=(await call('/queue',null,{party:{ids:b}})).token;
 await call('/select',A,{revision:0,ids:a.slice(0,3)});
 const start=await call('/select',B,{revision:0,ids:b.slice(0,3)});
 assert(start.animation.frames.length>=1);
 const prior=await call('/state',A);
 await call('/action',A,{revision:prior.revision,action:{kind:'move',index:2}});
 const result=await call('/action',B,{revision:prior.revision,action:{kind:'move',index:0}});
 const again=await call('/state',B);
 assert.equal(result.animation.id,prior.animation.id+1);
 assert.deepEqual(result.animation,again.animation);
 assert(result.animation.frames.some(f=>f.sound));
 for(const f of result.animation.frames){
  assert.equal(f.battle.enemy.stats,undefined);
  assert.equal(f.battle.enemy.pp,undefined);
  assert.equal(f.battle.pendingSwitch,undefined);
  assert(f.battle.enemy.moves.every(m=>typeof m==='string'));
  assert(f.battle.enemySeen.every(c=>c.stats===undefined&&c.pp===undefined));
 }
 assert.equal(result.animation.frames.at(-1).battle.turn,result.battle.turn);
});

test('queue requires a current client but accepts retired moves after removing only those slots',async t=>{
 const call=await api(t);
 const health=await call('/health');assert(Number.isInteger(health.releaseId));
 const outdated=await call('/queue',null,{party:{ids:a},releaseId:health.releaseId-1},409);
 assert.equal(outdated.code,'UPDATE_REQUIRED');
 const party={ids:a,loadouts:{ema:{moves:['廃止された技','マジカルフレイム','ハイパーボイス','ムーンフォース']}}};
 const repaired=await call('/queue',null,{party,releaseId:health.releaseId});
 assert.equal(repaired.removedMoves.length,1);assert.equal(repaired.removedMoves[0].move,'廃止された技');
 const A=repaired.token,B=(await call('/queue',null,{party:{ids:b}})).token;
 await call('/select',A,{revision:0,ids:a.slice(0,3)});
 await call('/select',B,{revision:0,ids:b.slice(0,3)});
 const state=await call('/state',A);
 assert.deepEqual(state.battle.own[0].moves.map(m=>m.name),party.loadouts.ema.moves.slice(1));
 assert.equal(state.battle.own[0].pp.length,3);
});
