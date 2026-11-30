import assert from 'node:assert/strict';
import {thinkCpu,canPrepareCpu} from '../src/cpu-request.js';
import {startSequence,resolveSequence} from '../src/battle.js';
import {cpuCoreBuilds,chooseCoreTeam} from '../src/cpu-core.js';
import {legalActions} from '../src/ai.js';

const party=['hiro','ema','hanna','sherry','margo','noa'];
const opening=startSequence(party.slice(0,3),chooseCoreTeam(party),[party,chooseCoreTeam(party)],{cpuBuilds:cpuCoreBuilds}).at(-1).state;
let workerCalls=0;
const noWorker=()=>{workerCalls++;throw Error('Unexpected worker startup');};
assert.deepEqual(await thinkCpu(opening,false,undefined,{createWorker:noWorker}),{kind:'switch',index:2});
assert.equal((await thinkCpu(opening,true,undefined,{createWorker:noWorker}))[0].index,2);
assert.equal(workerCalls,0);
assert(canPrepareCpu(opening));
const pivotStart=structuredClone(opening);pivotStart.teams[0][0].stats[5]=300;pivotStart.teams[0][0].stats[1]=20;
const pivot=resolveSequence(pivotStart,{kind:'move',index:2},()=>.5,{opponentAction:{kind:'move',index:2}}).at(-1).state;
assert.equal(pivot.pendingSwitch.reason,'pivot');assert(!canPrepareCpu(pivot));
const resumed=resolveSequence(pivot,{kind:'switch',index:1},()=>.5).at(-1).state;assert(!resumed.pendingSwitch);assert(canPrepareCpu(resumed));
const faint=structuredClone(opening);faint.teams[0][0].hp=0;assert(!canPrepareCpu(faint));
// An endgame can need search. Worker errors, timeouts and invalid answers
// must fall back to the same local learned strategy, not undefined.
const end=structuredClone(opening);for(const c of end.teams[0].slice(1)){c.hp=0;c.seen=true;}
const expected=legalActions(end,1).find(x=>x.kind==='move'&&x.index===0);
for(const kind of ['error','timeout','invalid']){
 let calls=0,terminated=false;
 const fake={postMessage(){if(kind==='error')queueMicrotask(()=>this.onerror());if(kind==='invalid')queueMicrotask(()=>this.onmessage({data:{kind:'move',index:999}}));},terminate(){terminated=true;}};
 const action=await thinkCpu(end,false,undefined,{createWorker:()=>fake,timeoutMs:5,localSearch:(_s,opts)=>{calls++;assert.equal(opts.recommendations,undefined);return expected;}});
 assert.deepEqual(action,expected);assert.equal(calls,1);assert(terminated);
}
const controller=new AbortController();controller.abort();assert.equal(await thinkCpu(opening,false,undefined,{signal:controller.signal,createWorker:noWorker}),undefined);
console.log('Immediate tactical opening, worker error/timeout and invalid response fallback passed.');
