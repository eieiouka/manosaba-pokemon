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
 assert.equal(info.codes,true);assert.equal(info.version,2);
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
 const state=await call('/select',A,{revision:0,ids:a.slice(0,3)});
 assert.equal(state.serverNow,now);assert.equal(state.deadline,now+50);
 now+=51;
 await call('/select',B,{revision:0,ids:a.slice(0,3)},409);
 assert.deepEqual((await call('/state',A)).result,{winner:0,reason:'時間切れ'});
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
