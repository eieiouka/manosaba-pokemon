import assert from 'node:assert/strict';
import {initialState,legalActions,policyActions,quickAction,chooseReserve,seededRandom,transition} from '../src/ai.js';
import {cocoEntrySafe,resolveSequence} from '../src/battle.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

const s=initialState(['sherry','nanoka','hanna'],['ema','coco','anan']);
s.teams[0].forEach(c=>c.seen=true);
const toCoco=a=>a.kind==='switch'&&a.index===1;
assert(legalActions(s,1).some(toCoco),'player remains free to switch');
assert(!cocoEntrySafe(s,1,1));assert(!policyActions(s,1).some(toCoco));
assert(!toCoco(quickAction(s,1)));assert.equal(chooseReserve(s,1,[1,2]),2);
for(let seed=0;seed<8;seed++)assert(!toCoco(fastLearnedCpu(s,{budget:1000,maxRounds:4,proofBudget:0,rng:seededRandom(seed)})));
// Guaranteed no-hit situations and actual free replacements are allowed.
const asleep=structuredClone(s);Object.assign(asleep.teams[0][0],{status:'sleep',sleepTurns:2});
assert(cocoEntrySafe(asleep,1,1));assert(policyActions(asleep,1).some(toCoco));
const faint=structuredClone(s);faint.teams[1][0].hp=0;faint.teams[1][2].hp=1;
assert(cocoEntrySafe(faint,1,1));assert(policyActions(faint,1).some(toCoco));assert.equal(chooseReserve(faint,1,[1,2]),1);
assert(cocoEntrySafe(s,1,1,{freeEntry:true}));
const immune=initialState(['miria','nanoka','hanna'],['ema','coco','anan']);
const foe=immune.teams[0][0],psychic=foe.moves.findIndex(m=>m.type==='psychic'&&m.category!=='status');assert(psychic>=0);foe.item='scarf';foe.lockedMove=psychic;
// 無個性 ignores type matchups; a real Psychic-type attack without that
// ability is the immunity case we want to check.
foe.ability=null;assert(cocoEntrySafe(immune,1,1));assert(policyActions(immune,1).some(toCoco));
const predicted=initialState(['miria','hiro','hanna'],['nanoka','coco','reia']);predicted.teams[0][0].hp=Math.floor(predicted.teams[0][0].maxHp*.2);
assert(!cocoEntrySafe(predicted,1,1));assert(policyActions(predicted,1).some(toCoco),'strong opposing switch prediction allows a free-entry candidate');
const forced=structuredClone(s);forced.teams[1][0].hp=1;forced.teams[1][2].hp=1;let context;
resolveSequence(forced,{kind:'move',index:3},seededRandom(42),{opponentAction:{kind:'move',index:0},fast:true,cpuChooseSwitch:(n,side,list,opts)=>{context=opts;return chooseReserve(n,side,list,opts)}});
assert.equal(context?.freeEntry,true,'actual faint replacement is free entry');
console.log('Coco entry: unsafe switches blocked, death/sleep/immunity allowed.');
