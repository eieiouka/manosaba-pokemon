import assert from 'node:assert/strict';
import {initialState,legalActions,seededRandom,transition} from '../src/ai.js';
import {isPpDuel,ppResources,searchPpDuel} from '../src/pp-duel.js';
const s=initialState(['anan','hanna','ema'],['anan','coco','hiro']);
for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
s.turn=10;
assert.ok(isPpDuel(s));
assert.deepEqual(ppResources(s.teams[1][0]),{total:56,attack:16,heal:8,protect:16,wait:16});
const r=searchPpDuel(s,{budget:Infinity,samples:2,rng:seededRandom(42)});
assert.equal(r.games,96);assert.ok(r.meanTurns>50);assert.equal(r.unfinished,0);assert.ok(legalActions(s,1).some(a=>a.index===r.action.index));
assert.ok(Math.abs(r.hints.reduce((v,a)=>v+a.detail.probability,0)-1)<1e-8);
// Toxic has no effect on the opposing poison type, but still consumes PP.
const n=transition(s,{kind:'move',index:0},{kind:'move',index:0},seededRandom(777));
assert.equal(n.teams[0][0].status,null);assert.equal(n.teams[1][0].status,null);assert.equal(n.teams[1][0].pp[0],15);
s.teams[1][0].pp=[16,0,0,1];s.teams[0][0].pp=[0,0,0,1];
const reduced=searchPpDuel(s,{budget:Infinity,samples:2,rng:seededRandom(42)});
assert.equal(reduced.action.index,3);
assert.equal(searchPpDuel(s,{budget:0}),null);
console.log('PP resource accounting and terminal rollout checks passed.');
