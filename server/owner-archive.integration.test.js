import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {createServer} from './index.js';
const names=['計画性のないナノカちゃん','挑戦者'];
const idsA=['ema','sherry','hanna','hiro','margo','nanoka'];
const idsB=['anan','miria','noa','reia','arisa','coco'];
const keys=['a'.repeat(64),'b'.repeat(64)];
test('owner match independently archives all builds, exact rule snapshots, actions and result',async t=>{
 const profiles=createProfiles(),saved=new Map(),adminPassword='long-enough-secret-123';
 keys.forEach((key,i)=>profiles.register(key,names[i]));
 for(const [key,name] of [['c','別の人1'],['d','別の人2'],['e','別の人3']]){const p=profiles.register(key.repeat(64),name);p.rating=4000;p.wins=1;}
 const server=createServer({profiles,adminPassword,matchmakingRandom:()=>0.5,archiveMatch:async()=>assert.fail('non-elite owner match should not be stored as top3'),
  archiveOwnerMatch:async a=>{saved.set(String(9999999999999-a.finishedAt)+'-'+a.id,structuredClone(a));return {digest:'mock'}},
  readOwnerArchive:async id=>saved.get(id)??null,
  listOwnerArchives:async()=>({archives:[...saved.keys()].map(id=>({id,size:123,uploadedAt:new Date().toISOString()})),cursor:null,hasMore:false})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,body,token=null)=>{
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
 };
 const x=await call('/queue',{profileKey:keys[0],party:{ids:idsA}});
 const y=await call('/queue',{profileKey:keys[1],party:{ids:idsB}});
 assert.equal(x.status,200);assert.equal(y.status,200);
 const tokenA=x.data.token,tokenB=y.data.token;
 await call('/select',{revision:0,ids:idsA.slice(0,3)},tokenA);
 await call('/select',{revision:0,ids:idsB.slice(0,3)},tokenB);
 const a=await call('/state',undefined,tokenA);
 assert.equal(a.data.phase,'battle');
 const move=a.data.allowed.find(x=>x.kind==='move');
 assert(move);
 const b=await call('/state',undefined,tokenB);
 const moveB=b.data.allowed.find(x=>x.kind==='move');
 assert(moveB);
 await call('/action',{revision:1,action:move},tokenA);
 await call('/action',{revision:1,action:moveB},tokenB);
 const after=await call('/state',undefined,tokenA);
 if(after.data.phase!=='finished'){const res=await call('/leave',{},tokenB);assert.equal(res.status,200,JSON.stringify(res.data));}
 assert.equal(saved.size,1);
 const entry=[...saved.values()][0];
 assert.equal(entry.players.length,2);assert(entry.players.every(p=>p.team.length===6));
 assert(entry.players.every(p=>p.builds.length===6));
 assert.equal(entry.ownerSide,0);assert.equal(entry.ownerOutcome,'win');assert(entry.releaseId);
 for(const player of entry.players)for(const build of player.builds){assert.equal(build.moves.length,4);assert.equal(build.moveDetails.length,4);assert.equal(build.points.length,6);assert.equal(build.nature.length,6);assert.equal(build.ivs.length,6);assert.equal(build.stats.length,6);assert.equal(build.base.length,6);assert(build.ability);assert(Object.hasOwn(build,'item'));}
 assert.deepEqual(entry.players[0].selection,idsA.slice(0,3));
 assert.deepEqual(entry.players[1].selection,idsB.slice(0,3));
 assert.equal(entry.rounds.length,1);
 assert(entry.rounds[0].choices.every(a=>a?.kind==='move'));
 assert(entry.rounds[0].logs.length>0);
 assert.equal(entry.rounds[0].before.teams.length,2);
 assert.equal(entry.rounds[0].after.teams.length,2);
 assert(!JSON.stringify(entry).includes(keys[0]));
 assert(!JSON.stringify(entry).includes(keys[1]));
 assert(!JSON.stringify(entry).includes(tokenA));
 assert(!JSON.stringify(entry).includes(tokenB));
 const unauthorized=await fetch(base+'/admin/owner-archives');
 assert.equal(unauthorized.status,401);
 const authorized=await fetch(base+'/admin/owner-archives',{headers:{Authorization:'Bearer '+adminPassword}});
 assert.equal(authorized.status,200);
 const listing=await authorized.json();
 assert.equal(listing.archives[0].id,[...saved.keys()][0]);
 const detail=await fetch(base+'/admin/owner-archives?id='+listing.archives[0].id,{headers:{Authorization:'Bearer '+adminPassword}});
 assert.equal(detail.status,200);
 assert.deepEqual((await detail.json()).archive,entry);
});


