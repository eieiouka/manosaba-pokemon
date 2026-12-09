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
