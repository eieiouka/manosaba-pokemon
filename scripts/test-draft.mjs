// Isolate team selection: same six builds on each side, swap which side
// gets the new selector, replay the battle RNG and keep turn AI identical.
import assert from 'node:assert/strict';
import {cpuCoreParty,partyBuilds} from '../src/cpu-core.js';
import {resolveSequence,startSequence} from '../src/battle.js';
import {quickAction,chooseReserve,seededRandom,chooseRoleSelection} from '../src/ai.js';
import {draftTeam} from '../src/cpu-draft.js';

const count=Number(process.env.DRAFT_PAIRS??1300);
assert(Number.isSafeInteger(count)&&count>0);
const draw=seededRandom(0xe69d7af4);
const ids=a=>a.map(c=>c.id);
const results={wins:0,losses:0,unresolved:0,sweepWins:0,sweepLosses:0};
function play(a,b,seed){
 const rng=seededRandom(seed);
 let s=startSequence(ids(a),ids(b),null,{playerBuilds:partyBuilds(a),cpuBuilds:partyBuilds(b)}).at(-1).state;
 for(let turn=0;turn<120&&s.winner===null;turn++){
  const x=quickAction(s,0),y=quickAction(s,1);
  const steps=resolveSequence(s,x,rng,{opponentAction:y,chooseSwitch:chooseReserve,fast:true,exactActions:true});
  assert(steps.length);
  s=steps.at(-1).state;
 }
 return s.winner;
}
function pick(team,foe,selector){
 const chosen=selector(ids(foe),team);
 assert.equal(chosen.length,3);
 assert.equal(new Set(chosen).size,3);
 assert(chosen.every(id=>team.some(c=>c.id===id)));
 if(selector===draftTeam){
  const hidden=foe.map(c=>({id:c.id,get item(){throw Error('private item')},get moves(){throw Error('private moves')}}));
  assert.deepEqual(selector(hidden,team),chosen);
 }
 return chosen.map(id=>team.find(c=>c.id===id));
}
for(let i=0;i<count;i++){
 const left=cpuCoreParty(draw),right=cpuCoreParty(draw),seed=draw()*2**32;
 const w=play(pick(left,right,draftTeam),pick(right,left,chooseRoleSelection),seed);
 const v=play(pick(left,right,chooseRoleSelection),pick(right,left,draftTeam),seed);
 for(const [winner,side] of [[w,0],[v,1]]){
  if(winner!==0&&winner!==1)results.unresolved++;
  else if(side===winner)results.wins++;
  else results.losses++;
 }
 if(w===0&&v===1)results.sweepWins++;
 else if(w===1&&v===0)results.sweepLosses++;
}
console.log({pairs:count,...results});
if(count>=1300)assert(results.sweepWins>results.sweepLosses,'Draft failed paired comparison');
