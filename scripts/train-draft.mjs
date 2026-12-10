// Offline only, Node 24. Run from the repository root:
//   node scripts/train-draft.mjs > draft-samples.txt
//   python scripts/train-draft.py draft-samples.txt
//   node scripts/test-draft.mjs
// The frozen model uses e4ec37c87ac14e544f3a33c882ba8341d6e0941a game
// logic. New rules or a new rollout policy can legitimately change the fit.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {cpuVariants} from '../src/cpu-core.js';
import {makeTeam,startSequence,resolveSequence} from '../src/battle.js';
import {quickAction,seededRandom,chooseReserve} from '../src/ai.js';

const variants=roster.flatMap(c=>cpuVariants(c.id));
assert.equal(variants.length,78);
const sets=Object.fromEntries(roster.map(c=>[c.id,cpuVariants(c.id).map(v=>v.item)]));
for(const items of Object.values(sets))assert.equal(new Set(items).size,6);

function simulate(shard){
 const roll=seededRandom(2147563*shard),count=shard<=3?12000:28000;
 const pool=variants.map((c,i)=>({...makeTeam([c.id],{[c.id]:c})[0],i}));
 function team(){
  const ids=new Set(),items=new Set(),out=[];
  while(out.length<3){
   const c=pool[Math.floor(roll()*pool.length)];
   if(ids.has(c.id)||items.has(c.item))continue;
   ids.add(c.id);items.add(c.item);out.push(c);
  }
  return out;
 }
 // Opening abilities affect the two leads only. Reuse their starting snapshots.
 const starts=new Map();
 function battle(a,b){
  const u=a[0],v=b[0],key=u.i*pool.length+v.i;
  if(!starts.has(key)){
   const opening=startSequence([u.id],[v.id],null,{playerBuilds:{[u.id]:u},cpuBuilds:{[v.id]:v}});
   starts.set(key,opening.at(-1).state);
  }
  const first=starts.get(key);
  let s={...first,teams:[[first.teams[0][0],a[1],a[2]],[first.teams[1][0],b[1],b[2]]]};
  for(let t=0;t<50&&s.winner===null;t++){
   const x=quickAction(s,0),y=quickAction(s,1);
   s=resolveSequence(s,x,roll,{opponentAction:y,chooseSwitch:chooseReserve,fast:true}).at(-1)?.state??s;
  }
  return s.winner;
 }
 const rows=[];
 for(let t=0;t<count;t++){
  const a=team(),b=team(),w=battle(a,b);
  // The first entry of each trio is the lead. Exclude unresolved games.
  if(w===0||w===1)rows.push([...a.map(c=>c.i),...b.map(c=>c.i),1-w].join(' '));
 }
 return rows.join('\n');
}
function run(shard){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:shard});
  worker.once('message',resolve);
  worker.once('error',reject);
  worker.once('exit',code=>{if(code!==0)reject(Error('Worker exited with code '+code))});
 });
}
if(isMainThread){
 console.log('#'+JSON.stringify(sets));
 for(const start of [1,4]){
  const parts=await Promise.all([start,start+1,start+2].map(run));
  for(const part of parts)console.log(part);
 }
}else parentPort.postMessage(simulate(workerData));
