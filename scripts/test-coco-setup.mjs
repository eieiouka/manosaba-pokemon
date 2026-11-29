import assert from 'node:assert/strict';
import {initialState,seededRandom,legalActions} from '../src/ai.js';
import {guaranteedKO} from '../src/battle.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

function position(foe){
 const s=initialState([foe,'margo','miria'],['coco','nanoka','noa']);
 s.teams[0].forEach(x=>x.seen=true);
 const c=s.teams[1][0];
 Object.assign(c,{evasionStage:3,stages:[0,1,1,0,1,1],subHp:Math.floor(c.maxHp/4),hp:c.maxHp-20,protectStreak:0});
 s.turn=8;return s;
}
function recommend(s){return fastLearnedCpu(s,{budget:2000,maxRounds:8,proofBudget:0,rng:seededRandom(42),recommendations:true});}
for(const foe of ['sherry','hanna','hiro','anan']){
 const s=position(foe),c=s.teams[1][0],d=s.teams[0][0];
 assert(!guaranteedKO(s,c,d,c.moves[2]));
 const q=recommend(s);assert.equal(q[0].detail.method,'cocoSetup');assert.equal(q[0].index,0,foe+' should use the free protection turn');
 assert(Math.abs(q.reduce((v,a)=>v+a.detail.probability,0)-1)<1e-8);
}
const s=position('sherry');s.teams[1][0].taunted=2;
const q=recommend(s);assert(q.every(a=>legalActions(s,1).some(x=>x.kind===a.kind&&x.index===a.index)));assert(q.every(a=>a.detail.method!=='cocoSetup'));
console.log('Coco setup, legal actions and mixing checks passed.');
