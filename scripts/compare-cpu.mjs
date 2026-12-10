// node scripts/compare-cpu.mjs full 0 20
// Each offset is an independent pair of previews. Swap the parties, keeping
// legacy on side 1 to retain the production side-1 checks in battle.js.
// fixed: same trios and builds. draft: change only draft in addition to AI.
// full: also choose stronger sets from the same six species.
import assert from 'node:assert/strict';
import {seededRandom,chooseRoleSelection,legalActions,chooseReserve} from '../src/ai.js';
import {thinkCpu} from '../src/cpu-request.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
import {followForcedWin} from '../src/forced-win.js';
import {cpuCoreParty,partyBuilds} from '../src/cpu-core.js';
import {resolveSequence,startSequence} from '../src/battle.js';
import {draftTeam} from '../src/cpu-draft.js';
import {expertAction,expertReserve} from '../src/expert-cpu.js';

const mode=process.argv[2]??'full',offset=Number(process.argv[3]??0),pairs=Number(process.argv[4]??20);
assert(['fixed','draft','full'].includes(mode));
assert(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(pairs)&&pairs>0);
const strongParty=mode==='full'?(await import('../src/strong-party.js')).strongParty:cpuCoreParty;
const results={mode,offset,pairs,games:pairs*2,wins:0,losses:0,timeouts:0,sweepWins:0,sweepLosses:0,
 turns:0,expertMs:0,legacyMs:0};
const ids=team=>team.map(c=>c.id);
const active=(s,i)=>s.teams[i][s.active[i]];
// Execute the previous CPU's shortcuts and actual worker policy in Node.
// Wall-clock search cutoffs still permit some variation across hardware.
async function legacyAction(s,plan,rng){
 if(active(s,1).id==='nanoka'&&active(s,0).id==='hanna'){
  const moves=legalActions(s,1).filter(a=>a.kind==='move');
  const find=test=>moves.find(a=>test(active(s,1).moves[a.index]));
  const forced=find(m=>m?.pivot)??find(m=>m?.multiHit==='silver');
  if(forced)return forced;
 }
 const proof=followForcedWin(s,plan);
 if(proof)return proof;
 const createWorker=()=>({
  terminate(){},
  postMessage(state){
   let data;
   try{data=fastLearnedCpu(structuredClone(state),{budget:45,maxRounds:6,rng})}
   catch{/* The live worker falls back to the request handler on error. */}
   this.onmessage({data});
  }
 });
 // The old tactical shortcuts also sample Math.random directly.
 const prior=Math.random;
 try{Math.random=rng;return await thinkCpu(s,false,undefined,{createWorker})}
 finally{Math.random=prior}
}

function preview(seed){
 const old=cpuCoreParty(seededRandom(seed)),fresh=strongParty(seededRandom(seed));
 assert.deepEqual([...ids(fresh)].sort(),[...ids(old)].sort());
 return {old,fresh};
}
const valid=(s,side,a)=>legalActions(s,side).some(x=>x.kind===a?.kind&&x.index===a?.index);
async function battle(left,right,seed){
 const us=left.fresh,them=right.old,preview=[ids(us),ids(them)];
 const selection=(mode==='fixed'?chooseRoleSelection:draftTeam)(preview[1],us);
 const other=chooseRoleSelection(preview[0],them);
 let s=startSequence(selection,other,preview,{playerBuilds:partyBuilds(us),cpuBuilds:partyBuilds(them)}).at(-1).state;
 let plan=null;
 const expert=seededRandom(seed^0xb89c48cf),legacy=seededRandom(seed^0x2639165b);
 while(s.winner===null&&s.turn<=120){
  const t=performance.now(),x=expertAction(s,0,expert),mid=performance.now();
  const y=await legacyAction(s,plan,legacy);
  results.expertMs+=mid-t;
  results.legacyMs+=performance.now()-mid;
  assert(valid(s,0,x),'Illegal expert action');
  assert(valid(s,1,y),'Illegal legacy action');
  plan=y.proofPlan??null;
  const rng=seededRandom(seed^Math.imul(s.turn,0x61c88647));
  const steps=resolveSequence(s,{kind:x.kind,index:x.index},rng,{
   opponentAction:{kind:y.kind,index:y.index},fast:true,
   chooseSwitch:expertReserve,cpuChooseSwitch:chooseReserve
  });
  assert(steps.length,'Unresolved turn');
  s=steps.at(-1).state;
  results.turns++;
 }
 if(s.winner===0)results.wins++;
 else if(s.winner===1)results.losses++;
 else results.timeouts++;
 return s.winner;
}

for(let i=offset;i<offset+pairs;i++){
 const seed=(0x2480d31f+Math.imul(i,0x9e3779b9))>>>0;
 const a=preview(seed^0x410ac2ec),b=preview(seed^0xb8545619);
 const first=await battle(a,b,seed),second=await battle(b,a,seed);
 if(first===0&&second===0)results.sweepWins++;
 if(first===1&&second===1)results.sweepLosses++;
}
results.expertMs=Math.round(results.expertMs);
results.legacyMs=Math.round(results.legacyMs);
console.log(JSON.stringify(results));
