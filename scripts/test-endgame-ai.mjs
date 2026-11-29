import assert from 'node:assert/strict';
import {initialState, legalActions, quickAction, seededRandom, transition} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

const move=index=>({kind:'move',index});
const switchToCoco={kind:'switch',index:1};
const makePosition=()=>{
 const s=initialState(['hanna','sherry','ema'],['hiro','coco','noa']);
 const [hanna,sherry,ema]=s.teams[0], [hiro,coco,noa]=s.teams[1];
 for(const c of [sherry,ema,noa])Object.assign(c,{hp:0,seen:true,fainted:true});
 Object.assign(hanna,{hp:1,item:null,revealedItem:'sash'});
 Object.assign(hiro,{hp:1,lockedMove:0,lastMove:0,revivalUsed:true});
 coco.hp=1;
 s.turn=10;
 return s;
};
const opts=i=>({budget:100,maxRounds:6,rng:seededRandom(Math.imul(i+1,2654435761))});
const state=makePosition();
assert.deepEqual(legalActions(state,1),[switchToCoco,move(0)]);
const next=transition(state,move(0),switchToCoco,seededRandom(123));
assert.equal(next.teams[1][1].hp,0);
assert.equal(next.active[1],0);
assert.equal(next.teams[1][0].lockedMove,null);
assert.deepEqual(quickAction(next,1),move(3));
assert.equal(transition(next,move(0),move(3),seededRandom(123)).winner,1);
// Sucker Punch is conditional: a setup move must still be considered.
const dance=transition(next,move(3),move(3),seededRandom(123));
assert.equal(dance.winner,null);
assert.equal(dance.teams[0][0].hp,1);
assert.equal(dance.teams[1][0].lockedMove,3);

let switches=0;
const times=[];
for(let i=0;i<100;i++){
 const start=performance.now();
 const action=fastLearnedCpu(makePosition(),{...opts(i),budget:45});
 times.push(performance.now()-start);
 if(action.kind==='switch'&&action.index===1)switches++;
}
// With the dance still legal, a mixed policy can also threaten to stay in.
// It must favor unlocking, but need not take that action every time.
assert.ok(switches>=60,`Only ${switches}/100 sacrifice switches`);
const recommendation=fastLearnedCpu(state,{...opts(42),recommendations:true});
assert.equal(recommendation[0].kind,'switch');
assert.equal(recommendation[0].detail.depth,2);
assert.ok(recommendation[0].detail.nextPlan.includes('ふいうち'));
assert.ok(recommendation[0].detail.branches.some(b=>b.label==='しっとのまい'));
assert.ok(Math.abs(recommendation.reduce((v,a)=>v+a.detail.probability,0)-1)<1e-8);
const noDance=makePosition();noDance.teams[0][0].pp[3]=0;
const forcedWin=fastLearnedCpu(noDance,{...opts(42),recommendations:true});
assert.equal(forcedWin[0].kind,'switch');
assert.equal(forcedWin[0].detail.probability,1);

for(const f of [0,1,2]){
 let wins=0,losses=0,unfinished=0;
 for(let i=0;i<100;i++){
  let s=makePosition();
  const rng=seededRandom(Math.imul(i+1,1597334677));
  for(let turn=0;turn<8&&s.winner===null;turn++){
   const a=fastLearnedCpu(s,{budget:45,maxRounds:6,rng});
   s=transition(s,move(f),a,rng);
  }
  if(s.winner===1)wins++;else if(s.winner===0)losses++;else unfinished++;
 }
 console.log(state.teams[0][0].moves[f].name,{wins,losses,unfinished});
}
times.sort((a,b)=>a-b);
console.log({switches,medianMs:times[50],p95Ms:times[95],maxMs:times.at(-1)});
console.log('Endgame AI regression checks passed.');
