import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {initialState,legalActions,seededRandom,transition} from '../src/ai.js';
import {guaranteedFinish} from '../src/battle.js';
import {searchPpDuel,ppPolicy} from '../src/pp-duel.js';
import {fastLearnedCpu as old} from '../src/pp-baseline.js';
const swap=s=>({...s,teams:[s.teams[1],s.teams[0]],active:[s.active[1],s.active[0]]});
function position(seed,kind){
 const r=seededRandom(seed),s=initialState(['anan','hanna','ema'],['anan','coco','hiro']);
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 if(kind!=='full')for(const t of s.teams){const c=t[0];c.hp=Math.floor(c.maxHp*(.35+.65*r()));c.pp=c.pp.map(x=>Math.floor(r()*(Math.min(kind==='late'?4:x,x)+1)));}
 s.turn=10;return s;
}
function game(seed,kind,side){
 let s=position(seed,kind),turns=0,cpuMs=0,baselineMs=0;
 const rng=seededRandom(seed^0x3c6ef372),policies=[seededRandom(seed^0x945ab),seededRandom(seed^0x89142)];
 while(s.winner===null&&turns<128){
  const acts=[0,1].map(i=>{const v=i===1?s:swap(s),a=legalActions(v,1);if(a.length===1)return a[0];const start=performance.now();const x=guaranteedFinish(v,1)??(i===side?searchPpDuel(v,{budget:Infinity,samples:1,rng:policies[i]})?.action:old(v,{budget:Infinity,maxRounds:6,proofBudget:0,rng:policies[i]}));if(i===side)cpuMs+=performance.now()-start;else baselineMs+=performance.now()-start;if(!x||!a.some(y=>x.kind===y.kind&&x.index===y.index))throw Error('illegal PP duel action');return x});
  s=transition(s,acts[0],acts[1],rng);turns++;
 }
 return {win:s.winner===side,loss:s.winner===1-side,draw:s.winner===null,turns,cpuMs,baselineMs};
}
if(!isMainThread){const {kind,start,count}=workerData,res=[];for(let i=start;i<start+count;i++)for(const side of [0,1])res.push(game(Math.imul(i+1,2654435761)>>>0,kind,side));parentPort.postMessage({kind,res});}
else if(process.argv[3]==='continuations'){
 for(const mode of ['pressure','economy','balanced'])for(const kind of ['full','reduced']){
  let wins=0,losses=0,draws=0,turns=0;
  for(let i=0;i<24;i++)for(const side of [0,1]){
   const seed=Math.imul(i+23,2654435761)>>>0;let s=position(seed,kind),rng=seededRandom(seed),q=seededRandom(seed^0x82a91),n=0;
   while(s.winner===null&&n<128){const a=side===0?ppPolicy(s,0,mode):old(swap(s),{budget:Infinity,maxRounds:6,proofBudget:0,rng:q}),b=side===1?ppPolicy(s,1,mode):old(s,{budget:Infinity,maxRounds:6,proofBudget:0,rng:q});s=transition(s,a,b,rng);n++;}
   if(s.winner===side)wins++;else if(s.winner===null)draws++;else losses++;turns+=n;
  }
  console.log(JSON.stringify({mode,kind,wins,losses,draws,meanTurns:turns/48}));
 }
}
else{
 const count=Number(process.argv[2]??6),jobs=['full','reduced','late'].flatMap(kind=>[0,1].map(i=>({kind,start:i*count,count})));
 const out=await Promise.all(jobs.map(job=>new Promise((resolve,reject)=>{const w=new Worker(new URL(import.meta.url),{workerData:job});w.once('message',resolve);w.once('error',reject);w.once('exit',c=>{if(c!==0)reject(Error('Worker exit '+c))})})));
 for(const kind of ['full','reduced','late']){const rows=out.filter(x=>x.kind===kind).flatMap(x=>x.res);const sum=k=>rows.reduce((v,r)=>v+Number(r[k]),0);console.log(JSON.stringify({kind,games:rows.length,wins:sum('win'),losses:sum('loss'),draws:sum('draw'),meanTurns:sum('turns')/rows.length,cpuMs:sum('cpuMs'),baselineMs:sum('baselineMs')}));}
}
