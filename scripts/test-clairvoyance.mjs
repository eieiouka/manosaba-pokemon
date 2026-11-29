
import assert from 'node:assert/strict';
import {startSequence,resolveSequence} from '../src/battle.js';
const move=index=>({kind:'move',index}),sw=index=>({kind:'switch',index});
const start=()=>startSequence(['coco','sherry','ema'],['coco','hanna','ema']).at(-1).state;
const step=(s,a,b,rng=()=>0.99)=>resolveSequence(s,a,rng,{opponentAction:b,chooseSwitch:()=>1}).at(-1).state;
const clear=s=>assert(s.teams.flat().every(c=>!c.clairvoyant));
let s=step(start(),move(0),move(0));
assert(s.teams.every(t=>t[0].clairvoyant));
s=step(s,move(1),move(1));
for(const t of s.teams){assert(t[0].subHp>0);t[0].evasionStage=6;t[0].accuracyStage=-6;}
const before=s.teams[1][0],n=step(s,move(2),move(1));
assert(n.teams[1][0].hp<before.hp);assert.equal(n.teams[1][0].subHp,before.subHp);
assert(n.logs.includes('千里眼の効果で身代わりを貫通した！'));
clear(step(s,sw(1),move(2)));clear(step(s,move(2),sw(1)));
const afterSwitch=step(start(),move(0),sw(1));
assert(afterSwitch.teams[1][1].clairvoyant);assert(!afterSwitch.teams[1][0].clairvoyant);
const forced=step(start(),move(0),move(1));forced.teams[0][0].hp=0;clear(step(forced,sw(1),move(2)));
const guard=step(start(),move(0),move(2));assert.equal(guard.teams[0][0].hp,guard.teams[0][0].maxHp);
console.log('Clairvoyance mark tests passed');
