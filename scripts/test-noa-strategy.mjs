import assert from 'node:assert/strict';
import {initialState,seededRandom,chooseReserve} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
import {resolveSequence} from '../src/battle.js';

function duel(id){
 const s=initialState([id,'margo','miria'],['noa','nanoka','hiro']);
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 return s;
}
const recommend=s=>fastLearnedCpu(s,{budget:1000,maxRounds:8,proofBudget:0,rng:seededRandom(42),recommendations:true});
for(const id of ['sherry','nanoka']){
 const s=duel(id);assert.equal(recommend(s)[0].index,1,id+' unburned: Scald');
 s.teams[0][0].status='burn';assert.equal(recommend(s)[0].index,0,id+' burned: Liquid Control');
}
const scald={kind:'move',index:1},attack={kind:'move',index:0};
function simulate(s,result){return resolveSequence(s,attack,seededRandom(42),{opponentAction:scald,chooseSwitch:chooseReserve,fast:true,burnOverride:{side:1,result}}).at(-1).state;}
const s=duel('sherry');assert.equal(simulate(s,true).teams[0][0].status,'burn');assert.equal(simulate(s,false).teams[0][0].status,null);
const h=duel('hiro');assert.notEqual(simulate(h,true).teams[0][0].status,'burn');
const d=duel('nanoka');d.teams[0][0].status='poison';assert.equal(simulate(d,true).teams[0][0].status,'poison');
console.log('Noa Scald → Liquid Control, burn branching and immunity checks passed.');
