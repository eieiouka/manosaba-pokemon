import test from 'node:test';
import assert from 'node:assert/strict';
import {expertAction} from '../src/expert-cpu.js';
import {chooseForBattle} from '../src/expert-request.js';
import {startSequence} from '../src/battle.js';
import {legalActions,seededRandom} from '../src/ai.js';
import {publicPosition} from '../src/public-position.js';
import {strongParty} from '../src/strong-party.js';
import {draftTeam} from '../src/cpu-draft.js';

const teams=[['hiro','nanoka','sherry','ema','hanna','coco'],['noa','miria','reia','margo','anan','meruru']];
const open=()=>startSequence(...teams.map(t=>t.slice(0,3)),teams).at(-1).state;
test('masked worker input and the direct planner give the same legal choice',()=>{
 for(const side of [0,1]){
  const s=open(),before=structuredClone(s),view=publicPosition(s,side);
  const opts={samples:6,budget:Infinity};
  const move=expertAction(s,side,seededRandom(5),opts);
  assert.deepEqual(move,expertAction(view,side,seededRandom(5),{...opts,masked:true}));
  assert.deepEqual(s,before);
  assert(legalActions(s,side).some(a=>a.kind===move.kind&&a.index===move.index));
 }
});
test('worker never receives private team data and invalid replies fall back to a legal choice',async t=>{
 let posted,terminated=false;
 const original=globalThis.Worker;
 t.after(()=>{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original});
 globalThis.Worker=class{
  postMessage(data){posted=structuredClone(data);this.onmessage({data:{kind:'move',index:441}})}
  terminate(){terminated=true}
 };
 const s=open(),chosen=await chooseForBattle(s);
 assert.deepEqual(posted,publicPosition(s,1));
 assert(terminated);
 assert(legalActions(s,1).some(a=>a.kind===chosen.kind&&a.index===chosen.index));
});
test('weighted teams and learned drafts respect item and character uniqueness',()=>{
 for(let i=1;i<=100;i++){
  const six=strongParty(seededRandom(i)),three=draftTeam(teams[0],six);
  assert.equal(new Set(six.map(x=>x.item)).size,6);
  assert.equal(new Set(six.map(x=>x.id)).size,6);
  assert.equal(new Set(three).size,3);
  assert(three.every(id=>six.some(x=>x.id===id)));
 }
});
