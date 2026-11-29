import assert from 'node:assert/strict';
import {solveMixed,drawMixed} from '../src/mixed-policy.js';
import {seededRandom,initialState,legalActions} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

const solve=(matrix,prior=matrix[0].map(()=>1/matrix[0].length))=>solveMixed([{matrix,prior}],{priorShare:0});
assert.deepEqual(solve([[1,-1],[-1,1]]).probabilities,[.5,.5]);
assert.deepEqual(solve([[1,2],[0,1]]).probabilities,[1,0]);
assert.ok(Math.abs(solve([[3,0],[0,1]]).probabilities[0]-.25)<1e-9);
assert.deepEqual(solve([[1,1],[.2,.4],[.3,.8]]).probabilities,[1,0,0]);
assert.deepEqual(solve([[1,1],[1,1]]).probabilities,[1,0]);
// Third action is strictly inferior to a mixture, not to either pure action.
const inferior=solve([[1,0],[0,1],[.4,.4]]);
assert.ok(inferior.probabilities[2]===0&&Math.abs(inferior.value-.5)<1e-9);
const triple=solve([[1,0,0],[0,1,0],[0,0,1]]).probabilities;
assert.ok(triple.every(p=>Math.abs(p-1/3)<.01));
const rng=seededRandom(777),counts=[0,0,0];
for(let i=0;i<10000;i++)counts[drawMixed(triple,rng)]++;
assert.ok(counts.every(n=>Math.abs(n/10000-1/3)<.025));
// One action distribution across possible hidden selections, not a separate
// clairvoyant decision for each possible enemy team.
const hidden=solveMixed([{matrix:[[1],[-1]],prior:[1]},{matrix:[[-1],[1]],prior:[1]}]);
assert.ok(Math.abs(hidden.value)<1e-9);
assert.deepEqual(hidden.probabilities,[1,0]);
// Strong candidate in the average sense does not imply it is immune to reads.
const unequal=solveMixed([{matrix:[[1,0],[.6,.6]],prior:[.99,.01]}]);
assert.deepEqual(unequal.probabilities,[0,1]);
// Check primal/dual bound and feasibility on diverse games.
let random=seededRandom(891);
for(let t=0;t<1000;t++){
 const m=1+Math.floor(random()*6),groups=Array.from({length:1+Math.floor(random()*12)},()=>{
  const k=1+Math.floor(random()*6);return {matrix:Array.from({length:m},()=>Array.from({length:k},()=>random()*2-1)),prior:Array(k).fill(1/k),weight:1+Math.floor(random()*6)};
 });
 for(const priorShare of [0,.5,1]){
  const r=solveMixed(groups,{priorShare});
  assert.ok(r.gap<1e-6);
  assert.ok(r.probabilities.every(p=>p>=0&&p<=1)&&Math.abs(r.probabilities.reduce((a,b)=>a+b,0)-1)<1e-8);
 }
}
const state=initialState(['ema','meruru','arisa'],['hiro','hanna','margo']);
const legal=legalActions(state,1);
const recommendation=fastLearnedCpu(state,{budget:500,maxRounds:6,rng:seededRandom(123),recommendations:true});
assert.ok(recommendation.every(a=>legal.some(b=>a.kind===b.kind&&a.index===b.index)));
assert.ok(Math.abs(recommendation.reduce((v,a)=>v+a.detail.probability,0)-1)<1e-8);
console.log({threeWayDraws:counts,live:recommendation.map(a=>({kind:a.kind,index:a.index,p:a.detail.probability}))});
