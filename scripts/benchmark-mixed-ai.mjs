import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {roster} from '../src/data.js';
import {startSequence} from '../src/battle.js';
import {legalActions,seededRandom,transition} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
import {fastLearnedCpu as publicCpu} from '../src/benchmark-public-cpu.js';

const ids=roster.map(c=>c.id),defenseIds=new Set(['anan','miria','noa','coco']);
const conditions=['ordinary','defensive-team','coco-lead'];
const pairs=[['minimax','public'],['prior50','public'],['minimax','prior50']];
const chancePairs=[['paired-minimax','public'],['paired-prior50','public'],['paired-minimax','paired-prior50']];
const mirror=s=>({...s,teams:[s.teams[1],s.teams[0]],active:[s.active[1],s.active[0]],preview:[s.preview[1],s.preview[0]]});
function shuffle(xs,rng){const list=xs.slice();for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list}
function lineups(condition,seed){
 const rng=seededRandom(seed),a=shuffle(ids,rng).slice(0,3);
 let b=shuffle(ids,rng).slice(0,3);
 if(condition==='defensive-team')while(b.filter(x=>defenseIds.has(x)).length<2)b=shuffle(ids,rng).slice(0,3);
 if(condition==='coco-lead')b=['coco',...shuffle(ids.filter(x=>x!=='coco'),rng).slice(0,2)];
 return {teams:[a,b],preview:[a,b].map(t=>shuffle([...t,...shuffle(ids.filter(x=>!t.includes(x)),rng).slice(0,3)],rng))};
}
function policy(name,s,rng,rounds){
 const options={rng,budget:Infinity,maxRounds:rounds};
 return name==='public'?publicCpu(s,options):fastLearnedCpu(s,{...options,priorShare:name.endsWith('prior50')?.5:0,chanceSamples:name.startsWith('paired-')?2:1});
}
function game(condition,pair,seed,swap,rounds){
 const {teams,preview}=lineups(condition,seed),names=swap?[pair[1],pair[0]]:pair;
 let s=startSequence(...teams,preview).at(-1).state;
 const battleRng=seededRandom(seed^0x7ac984cf),rng=[seededRandom(seed^0xb3789181),seededRandom(seed^0x14a862fb)];
 let turns=0,decisions=[0,0],elapsed=[0,0];
 while(s.winner===null&&turns<100){
  const a=[0,1].map(side=>{const t=performance.now();const a=policy(names[side],side===1?s:mirror(s),rng[side],rounds);elapsed[side]+=performance.now()-t;decisions[side]++;if(!legalActions(s,side).some(b=>b.index===a?.index&&b.kind===a.kind))throw Error('Illegal action '+JSON.stringify({names,side,a,turn:s.turn}));return a});
  const next=transition(s,a[0],a[1],battleRng);if(next===s)throw Error('Transition stalled');s=next;turns++;
 }
 return {winner:s.winner===null?null:names[s.winner],turns,elapsed:swap?[elapsed[1],elapsed[0]]:elapsed,decisions:swap?[decisions[1],decisions[0]]:decisions};
}
function run({condition,pair,repeats,rounds,seedOffset}){
 let wins=0,losses=0,draws=0,turns=0,elapsed=[0,0],decisions=[0,0];
 for(let i=0;i<repeats;i++){
  const seed=(Math.imul(i+1+seedOffset,2654435761)^0x391db7cf)>>>0;
  for(const swap of [false,true]){
   const g=game(condition,pair,seed,swap,rounds);
   if(g.winner===pair[0])wins++;else if(g.winner===pair[1])losses++;else draws++;
   turns+=g.turns;for(let j=0;j<2;j++){elapsed[j]+=g.elapsed[j];decisions[j]+=g.decisions[j];}
  }
 }
 return {condition,pair,wins,losses,draws,games:2*repeats,rate:(wins+.5*draws)/(2*repeats),meanTurns:turns/(2*repeats),elapsedMs:elapsed,decisions};
}
if(!isMainThread){parentPort.postMessage(run(workerData))}
else{
 const repeats=Number(process.argv[2]??12),rounds=Number(process.argv[3]??2),workers=Number(process.argv[4]??4),seedOffset=Number(process.argv[5]??0);
 const selectedPairs=process.argv[6]==='paired'?chancePairs:pairs;
 const work=conditions.flatMap(condition=>selectedPairs.map(pair=>({condition,pair,repeats,rounds,seedOffset}))),results=[];let cursor=0;
 const start=performance.now();
 async function next(){while(cursor<work.length){const job=work[cursor++];const result=await new Promise((resolve,reject)=>{const worker=new Worker(new URL(import.meta.url),{workerData:job});worker.once('message',resolve);worker.once('error',reject);worker.once('exit',code=>{if(code!==0)reject(Error('Worker exit '+code))})});results.push(result);console.log(JSON.stringify(result));}}
 await Promise.all(Array.from({length:Math.min(workers,work.length)},next));
 console.log(JSON.stringify({schema:'manosaba-mixed-js-screen-v1',repeats,rounds,workers,seedOffset,slots:6,turnLimit:100,wallMs:performance.now()-start,results}));
}
