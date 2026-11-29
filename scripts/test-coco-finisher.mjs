import assert from 'node:assert/strict';
import {initialState,legalActions,seededRandom,transition} from '../src/ai.js';
import {guaranteedFinish} from '../src/battle.js';
import {fastLearnedCpu} from '../src/league-cpu.js';

function position(foe='ema'){
 const reserves=['sherry','hanna','hiro','margo'].filter(id=>id!==foe);
 const s=initialState([foe,reserves[0],reserves[1]],['coco','nanoka','noa']);
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 Object.assign(s.teams[1][0],{stages:[0,4,4,0,4,4],evasionStage:6});
 Object.assign(s.teams[0][0],{hp:1,item:null});
 s.turn=20;s.psychicTerrain=0;
 return s;
}
const attack={kind:'move',index:2};
const opts={budget:1000,maxRounds:6,rng:seededRandom(42),recommendations:true};
const s=position();
assert.deepEqual(guaranteedFinish(s,1),attack);
assert.equal(fastLearnedCpu(s,opts)[0].detail.method,'finish');
for(const f of legalActions(s,0))for(let i=0;i<64;i++)assert.equal(transition(s,f,attack,seededRandom(i)).winner,1);

// Do not declare a proof through Focus Sash, Substitute, Protect,
// opposing priority, a miss, confusion, or an unrevealed reserve.
const sash=position();Object.assign(sash.teams[0][0],{hp:sash.teams[0][0].maxHp,item:'sash'});assert.equal(guaranteedFinish(sash,1),null);
const sub=position();sub.teams[0][0].subHp=20;assert.equal(guaranteedFinish(sub,1),null);sub.teams[0][0].clairvoyant=true;assert.deepEqual(guaranteedFinish(sub,1),attack);
assert.equal(guaranteedFinish(position('anan'),1),null);
assert.equal(guaranteedFinish(position('sherry'),1),null);
const confused=position();confused.teams[1][0].confusion=2;assert.equal(guaranteedFinish(confused,1),null);
const unseen=position();Object.assign(unseen.teams[0][1],{hp:30,seen:false,fainted:false});assert.equal(guaranteedFinish(unseen,1),null);assert.notEqual(fastLearnedCpu(unseen,{...opts,rng:seededRandom(42)})[0].detail.method,'finish');

// The original policy preferred Substitute against this evasive 1-HP foe.
const evasive=position();Object.assign(evasive.teams[1][0],{stages:[0,2,2,0,2,2],subHp:0});evasive.teams[0][0].evasionStage=6;
assert.equal(guaranteedFinish(evasive,1),null);
assert.equal(fastLearnedCpu(evasive,{...opts,rng:seededRandom(42)})[0].index,2);
console.log('Coco finisher and safety conditions passed.');
