import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
const one='a'.repeat(64),two='b'.repeat(64);
const hash=s=>createHash('sha256').update(s).digest('hex');
const party=['ema','sherry','hanna','hiro','margo','nanoka'];
const other=['anan','miria','noa','reia','arisa','coco'];

test('planned Render update is a recorded draw with no rating movement; ordinary disconnect stays a loss',async t=>{
 let now=5000;
 let lastDb;
 const profiles=createProfiles({version:1,players:{
  [hash(one)]:{nickname:'更新確認A',rating:1460,wins:0,losses:0,draws:0,recentRankedResults:[],analysisRecent50:[],history:[]},
  [hash(two)]:{nickname:'更新確認B',rating:1000,wins:0,losses:0,draws:0,recentRankedResults:[],analysisRecent50:[],history:[]}
 }},db=>{lastDb=db});
 const server=createServer({clock:()=>now,disconnectMs:100,profiles});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 const request=async(path,token,body,status=200)=>{
  const r=await fetch(origin+path,{
   method:body===undefined?'GET':'POST',
   headers:{...(token?{authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'content-type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  assert.equal(r.status,status,path);
  return r.json();
 };
 const a=(await request('/queue',null,{profileKey:one,party:{ids:party}})).token;
 const b=(await request('/queue',null,{profileKey:two,party:{ids:other}})).token;
 await request('/select',a,{revision:0,ids:party.slice(0,3)});
 await request('/select',b,{revision:0,ids:other.slice(0,3)});
 const result=await server.finishForUpdate();
 assert.deepEqual(result,{attempted:1,failed:0});
 const first=await request('/state',a);
 const second=await request('/state',b);
 for(const state of [first,second]){
  assert.deepEqual(state.result,{winner:2,reason:'アップデート'});
  assert.equal(state.ratingChange,0);
 }
 assert.equal(first.profile.rating,1460);
 assert.equal(second.profile.rating,1000);
 assert.deepEqual([first.profile.draws,second.profile.draws],[1,1]);
 assert.equal(lastDb.players[hash(one)].history[0].reason,'アップデート');
 assert.equal(lastDb.players[hash(one)].history[0].outcome,'draw');
 assert.equal(lastDb.players[hash(one)].history[0].ratingBefore,1460);
 assert.equal(lastDb.players[hash(one)].history[0].ratingAfter,1460);
 assert.equal(lastDb.players[hash(two)].history[0].ratingBefore,1000);
 assert.equal(lastDb.players[hash(two)].history[0].ratingAfter,1000);
 assert.deepEqual(lastDb.players[hash(one)].recentRankedResults,['draw']);
 assert.equal(lastDb.usage?.matches??0,0);
 await request('/queue',null,{profileKey:one,party:{ids:party}},503);
 await server.finishForUpdate();
 assert.equal(lastDb.players[hash(one)].draws,1);
});

test('ordinary one-sided disconnect still forfeits after grace period',async t=>{
 let now=5000;
 const server=createServer({clock:()=>now,disconnectMs:100});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 const request=async(path,token,body)=>{
  const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',
   headers:token?{authorization:'Bearer '+token}:{},
   ...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
  assert.equal(r.status,200);return r.json();
 };
 const a=(await request('/queue',null,{party:{ids:party}})).token;
 const b=(await request('/queue',null,{party:{ids:other}})).token;
 now+=50;await request('/state',a);
 now+=51;const view=await request('/state',a);
 assert.deepEqual(view.result,{winner:0,reason:'切断'});
});
