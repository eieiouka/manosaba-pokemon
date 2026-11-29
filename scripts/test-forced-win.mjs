import assert from 'node:assert/strict';
import {initialState,seededRandom,transition} from '../src/ai.js';
import {damage,resolveSequence} from '../src/battle.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
import {proveForcedWin,followForcedWin} from '../src/forced-win.js';

const move=index=>({kind:'move',index});
function position(own,foe='hanna',reserve=false){
 const s=initialState([foe,'sherry','ema'],[own,'coco',own==='hiro'?'noa':'hiro']);
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(reserve?2:1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 s.teams[0][0].item=null;s.turn=10;return s;
}
const opts={budget:1000,maxReplays:100000,maxDepth:4};
const s=position('hiro','hanna',true);
Object.assign(s.teams[0][0],{hp:1,pp:[24,0,0,0]});
Object.assign(s.teams[1][0],{hp:1,lockedMove:0,lastMove:0,revivalUsed:true});s.teams[1][1].hp=1;
assert.equal(proveForcedWin(s,{...opts,maxDepth:1}).proven,false);
const p=proveForcedWin(s,opts);assert.equal(p.depth,2);assert.deepEqual(p.action,{kind:'switch',index:1});
for(let i=0;i<64;i++){
 const state=resolveSequence(s,move(0),seededRandom(i),{opponentAction:p.action}).at(-1).state;
 const continuation=followForcedWin(state,p.plan);
 assert.equal(continuation?.index,3);assert.equal(continuation?.proofDepth,1);
 assert.equal(transition(state,move(0),continuation,seededRandom(i+100)).winner,1);
}
const live=fastLearnedCpu(s,{budget:100,maxRounds:6,rng:seededRandom(42)});
assert.equal(live.kind,'switch');assert.equal(live.proofDepth,2);assert.ok(live.proofPlan.length);
// If the opposing setup move is available, Sucker Punch isn't a proof.
s.teams[0][0].pp[3]=32;assert.equal(proveForcedWin(s,{...opts,maxReplays:10000}).proven,false);

// Slower Noa can still win in exactly three turns against harmless setup.
const t=position('noa');const a=t.teams[1][0],d=t.teams[0][0];d.pp=[0,0,0,32];a.pp=[0,24,0,0];
d.hp=2*damage(a,d,a.moves[1],85,false,false,t)+1;
assert.equal(proveForcedWin(t,{...opts,maxDepth:2}).proven,false);
assert.equal(proveForcedWin(t,{...opts,maxDepth:3}).depth,3);

// An inaccurate attack can miss on every turn. No sampled wins are proof.
const miss=position('hanna','hanna');miss.teams[1][0].pp=[0,0,8,0];miss.teams[0][0].hp=1;miss.teams[0][0].pp=[0,0,0,32];miss.teams[0][0].item=null;
assert.equal(proveForcedWin(miss,{...opts,maxDepth:2}).proven,false);
assert.equal(proveForcedWin(s,{budget:1000,maxReplays:1}).exhausted,false);
console.log('Forced-win shortest 2- and 3-turn proofs, continuation, chance and cutoff verified.');
