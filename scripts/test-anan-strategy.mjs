import assert from 'node:assert/strict';
import {initialState,seededRandom,legalActions,transition} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

function duel(id){
 const s=initialState([id,'nanoka','miria'],['anan','hiro','ema']);
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 return s;
}
const recommend=s=>fastLearnedCpu(s,{budget:1000,maxRounds:8,proofBudget:0,rng:seededRandom(42),recommendations:true});
for(const id of ['sherry','ema','hiro','margo','noa']){
 const s=duel(id);assert.equal(recommend(s)[0].index,0,id+' first Toxic');
 const a=s.teams[1][0],d=s.teams[0][0];Object.assign(d,{status:'toxic',toxicCounter:2,hp:Math.floor(d.maxHp*.65)});a.hp=Math.floor(a.maxHp*.68);
 const q=recommend(s);assert.equal(q[0].index,1,id+' protect against poisoned foe');assert(q.every(a=>a.index!==0));
}
const s=duel('sherry'),a=s.teams[1][0],d=s.teams[0][0];Object.assign(d,{status:'toxic',toxicCounter:3,hp:Math.floor(d.maxHp*.8)});Object.assign(a,{hp:Math.floor(a.maxHp*.48),protectTurn:9,protectStreak:1});s.turn=10;
assert.equal(recommend(s)[0].index,2,'recover instead of wasting consecutive Protect');
const n=transition(s,{kind:'move',index:0},{kind:'move',index:2},seededRandom(42));assert.equal(n.teams[0][0].toxicCounter,4);assert(n.teams[1][0].hp>0);
for(const id of ['anan','nanoka','meruru'])assert(recommend(duel(id)).every(a=>a.detail.method!=='ananToxic'));
a.taunted=2;assert(recommend(s).every(x=>legalActions(s,1).some(y=>x.kind===y.kind&&x.index===y.index)));
console.log('Anan Toxic, Protect, recovery, immunity and legality checks passed.');
