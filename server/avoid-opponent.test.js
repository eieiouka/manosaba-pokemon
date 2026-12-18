import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
const userKeys=[...'abcde'].map(c=>c.repeat(64));
const nicknames=['計画性のないナノカちゃん','遅延する人','別の人','違う名前','追加の対戦相手'];
const party=['ema','sherry','hanna','hiro','margo','nanoka'];
const storage=()=>({version:1,players:Object.fromEntries(userKeys.map((key,i)=>[hash(key),{
 nickname:nicknames[i],rating:1000,wins:0,losses:0,draws:0,history:[],recentRankedResults:[],analysisRecent50:[]
}]))});
async function start(t,data=storage()){
 let last;
 const profiles=createProfiles(data,db=>{last=db});
 const server=createServer({profiles,matchmakingRandom:()=>0.5});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const req=async(path,token,body,status=200)=>{
  const res=await fetch(url+path,{method:body===undefined?'GET':'POST',headers:{
   ...(token?{authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'content-type':'application/json'})
  },...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal(res.status,status,path);
  return res.json();
 };
 const join=async i=>(await req('/queue',null,{party:{ids:party},profileKey:userKeys[i]})).token;
 return {req,join,profiles,getSnapshot:()=>last};
}
test('pilot owner can silently avoid a verified ranked opponent without changing rating',async t=>{
 const {req,join,profiles,getSnapshot}=await start(t);
 const a=await join(0),b=await join(1);
 const matchId=(await req('/state',a)).matchId;
 await req('/leave',b,{});
 const beforeRating=profiles.get(userKeys[0]).rating;
 const h=await req('/history',null,{profileKey:userKeys[0]});
 assert.equal(h.records[0].avoidEligible,true);
 assert.equal(h.records[0].avoided,false);
 const other=await req('/history',null,{profileKey:userKeys[1]});
 assert.equal(other.records[0].avoidEligible,undefined);
 await req('/avoid-opponent',null,{profileKey:userKeys[1],matchId,avoid:true},403);
 assert.equal((await req('/avoid-opponent',null,{profileKey:userKeys[0],matchId,avoid:true})).avoided,true);
 assert.equal(getSnapshot().players[hash(userKeys[0])].avoidedOpponents[0],hash(userKeys[1]));
 assert.equal(profiles.get(userKeys[0]).rating,beforeRating);
 assert(!JSON.stringify(await req('/profile',null,{profileKey:userKeys[1]})).includes('avoided'));
 const a2=await join(0),b2=await join(1);
 assert.equal((await req('/state',a2)).phase,'queue');
 assert.equal((await req('/state',b2)).phase,'queue');
 const c2=await join(2);
 assert.equal((await req('/state',a2)).phase,'selection');
 assert.equal((await req('/state',c2)).phase,'selection');
 assert.equal((await req('/state',b2)).phase,'queue');
 assert.equal((await req('/avoid-opponent',null,{profileKey:userKeys[0],matchId,avoid:false})).avoided,false);
 assert.equal(profiles.get(userKeys[0]).rating,beforeRating);
});
test('avoidance pilot gets priority over older blocked waiter when neutral player arrives',async t=>{
 const data=storage();data.players[hash(userKeys[0])].avoidedOpponents=[hash(userKeys[1])];
 const {req,join}=await start(t,data);
 const first=await join(1);
 const second=await join(0);
 assert.equal((await req('/state',first)).phase,'queue');
 assert.equal((await req('/state',second)).phase,'queue');
 const third=await join(2);
 assert.equal((await req('/state',first)).phase,'queue');
 assert.equal((await req('/state',third)).phase,'selection');
 assert.equal((await req('/state',second)).phase,'selection');
});
test('unknown match and non-pilot profiles cannot modify private avoidance list',async t=>{
 const {req}=await start(t);
 await req('/avoid-opponent',null,{profileKey:userKeys[0],matchId:'no-history',avoid:true},404);
 await req('/avoid-opponent',null,{profileKey:userKeys[1],matchId:'no-history',avoid:true},403);
 await req('/avoid-opponent',null,{profileKey:userKeys[0],matchId:'no-history',avoid:'yes'},400);
});

