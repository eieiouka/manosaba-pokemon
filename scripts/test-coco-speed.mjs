import assert from 'node:assert/strict';
import {initialState,seededRandom,transition,legalActions} from '../src/ai.js';
import {rankedStat} from '../src/battle.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

function position(foe){
 const s=initialState([foe,'margo','miria'],['coco','anan','hiro']);
 s.teams[0].forEach(c=>c.seen=true);return s;
}
const recommend=s=>fastLearnedCpu(s,{budget:1000,maxRounds:6,proofBudget:0,rng:seededRandom(42),recommendations:true})[0];
const slow=position('sherry'),c=slow.teams[1][0];
assert.deepEqual(c.points,[32,0,2,0,0,32]);assert.equal(c.nature[5],110);assert.equal(c.stats[5],157);
assert.equal(recommend(slow).detail.plan,'substitute');assert.equal(recommend(slow).index,1);
const fast=position('hanna');assert.equal(recommend(fast).detail.plan,'probe');assert.equal(recommend(fast).index,0);
// Observe both genuine outcomes of the first Clairvoyance turn.
const branches={};for(let seed=1;seed<=100&&(!branches.up||!branches.other);seed++){
 const next=transition(fast,{kind:'move',index:0},{kind:'move',index:0},seededRandom(Math.imul(seed,0x9e3779b9)>>>0));
 if(next.winner!==null)continue;
 const ours=next.teams[1][next.active[1]],foe=next.teams[0][next.active[0]];
 if(rankedStat(ours,5)>rankedStat(foe,5))branches.up=next;else branches.other=next;
}
assert(branches.up&&branches.other);assert.equal(recommend(branches.up).detail.plan,'substitute');
const retreat=recommend(branches.other);assert.equal(retreat.detail.plan,'retreat');assert.equal(retreat.kind,'switch');
assert(legalActions(branches.other,1).some(a=>a.kind==='switch'&&a.index===retreat.index));
// The speed script must not override a lethal attack or attempt an illegal switch.
const oneKO=position('sherry');oneKO.teams[0][0].hp=1;assert.equal(recommend(oneKO).detail.plan,'substitute','a single KO is not match lethal');
const lethal=position('sherry');for(const c of lethal.teams[0].slice(1))Object.assign(c,{hp:0,seen:true,fainted:true});lethal.teams[0][0].hp=1;lethal.teams[0][0].pp[3]=0;assert.equal(recommend(lethal).index,2);
const trapped=position('reia');Object.assign(trapped.teams[1][0],{lastMove:0,clairvoyanceTurn:1,protectStreak:1});trapped.teams[1][0].stages[5]=-2;trapped.turn=2;assert.notEqual(recommend(trapped).kind,'switch');
console.log('Coco HS speed, opening, Moody branches, retreat and lethal checks passed.');
