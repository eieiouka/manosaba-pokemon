import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';

const ownerKey='a'.repeat(64),otherKey='b'.repeat(64),thirdKey='c'.repeat(64);
const teamA=['ema','sherry','hanna','hiro','margo','nanoka'];
const teamB=['anan','miria','noa','reia','arisa','coco'];

async function open(t){
 const profiles=createProfiles();
 profiles.register(ownerKey,'計画性のないナノカちゃん');
 profiles.register(otherKey,'テスト対戦相手');
 profiles.register(thirdKey,'一般プレイヤー');
 const server=createServer({profiles,matchmakingRandom:()=>0.5});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port;
 async function req(path,token,body,expected=200){
  const res=await fetch(url+path,{
   method:body===undefined?'GET':'POST',
   headers:{...(token?{authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'content-type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  assert.equal(res.status,expected,path+' ('+res.status+')');
  return res.json();
 }
 return {req,profiles};
}

test('only pilot can inspect six original builds after match ends, never during selection or battle',async t=>{
 const {req}=await open(t);
 const clientParty={ids:teamB,training:{coco:{points:[32,0,0,2,0,32],nature:[100,100,100,90,100,110]}},loadouts:{coco:{item:'leftovers'}}};
 const owner=(await req('/queue',null,{profileKey:ownerKey,party:{ids:teamA}})).token;
 const opponent=(await req('/queue',null,{profileKey:otherKey,party:clientParty})).token;
 const early=await req('/state',owner);
 assert.equal(early.phase,'selection');
 assert.equal(JSON.stringify(early).includes('opponentBuilds'),false);
 assert.equal(JSON.stringify(early).includes('leftovers'),false);
 await req('/opponent-builds',owner,undefined,403);
 await req('/opponent-builds',opponent,undefined,403);
 await req('/select',owner,{revision:0,ids:teamA.slice(0,3)});
 await req('/select',opponent,{revision:0,ids:teamB.slice(0,3)});
 const battle=await req('/state',owner);
 assert.equal(battle.phase,'battle');
 await req('/opponent-builds',owner,undefined,403);
 await req('/opponent-builds',opponent,undefined,403);
 await req('/leave',opponent,{});
 const final=await req('/state',owner);
 assert.equal(final.phase,'finished');
 assert.equal(Object.hasOwn(final,'builds'),false);
 assert.equal(Object.hasOwn(final,'opponentBuilds'),false);
 const revealed=await req('/opponent-builds',owner);
 assert.equal(revealed.builds.length,6);
 assert.deepEqual(revealed.builds.map(x=>x.id),teamB);
 const coco=revealed.builds.find(x=>x.id==='coco');
 assert.equal(coco.item,'leftovers');
 assert.deepEqual(coco.points,[32,0,0,2,0,32]);
 assert.deepEqual(coco.nature,[100,100,100,90,100,110]);
 assert.equal(coco.moves.length,4);
 assert.equal(coco.ivs.length,6);
 assert(!JSON.stringify(revealed).includes(otherKey));
 // The opponent's /leave has already invalidated that session token.
 await req('/opponent-builds',opponent,undefined,401);
 await req('/opponent-builds','unrecognized',undefined,401);
});

test('profile nickname alone is insufficient; only the actual finished-match session can request build data',async t=>{
 const {req}=await open(t);
 const owner=(await req('/queue',null,{profileKey:ownerKey,party:{ids:teamA}})).token;
 const other=(await req('/queue',null,{profileKey:otherKey,party:{ids:teamB}})).token;
 await req('/leave',other,{});
 const ownerState=await req('/state',owner);
 assert.equal(ownerState.phase,'finished');
 const third=(await req('/queue',null,{profileKey:thirdKey,party:{ids:teamA}})).token;
 await req('/opponent-builds',third,undefined,403);
 assert.equal((await req('/opponent-builds',owner)).builds.length,6);
});

