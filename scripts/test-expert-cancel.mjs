import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startSequence} from '../src/battle.js';
import {legalActions} from '../src/ai.js';
import {chooseForBattle} from '../src/expert-request.js';

const position=()=>startSequence(['hiro','sherry','nanoka'],['noa','ema','coco']).at(-1).state;
function fakeWorker(){
 return {
  posted:null,terminated:0,
  postMessage(state){this.posted=state},
  terminate(){this.terminated++}
 };
}

test('an already cancelled CPU request does not create a worker or inspect the old battle',async()=>{
 const controller=new AbortController();controller.abort();
 let created=0;
 const result=await chooseForBattle(null,{signal:controller.signal,createWorker:()=>{created++;return fakeWorker()}});
 assert.equal(result,undefined);
 assert.equal(created,0);
});

test('cancelling CPU thinking terminates its worker and ignores late responses and the timeout',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const state=position(),worker=fakeWorker(),controller=new AbortController();
 const result=chooseForBattle(state,{signal:controller.signal,createWorker:()=>worker,timeoutMs:1100});
 assert(worker.posted);
 const legal=legalActions(worker.posted,1);assert(legal.length>1);
 let fallbackReads=0;
 Object.defineProperty(state,'teams',{get(){fallbackReads++;throw Error('Discarded CPU battle must not be searched')}});
 controller.abort();
 assert.equal(await result,undefined);
 assert.equal(worker.terminated,1);
 worker.onmessage({data:legal[0]});
 worker.onerror(new Error('late worker error'));
 t.mock.timers.tick(1500);
 assert.equal(worker.terminated,1);
 assert.equal(fallbackReads,0);
});

test('an uncancelled worker result still returns a legal action and cleans up once',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const worker=fakeWorker(),controller=new AbortController();
 const result=chooseForBattle(position(),{signal:controller.signal,createWorker:()=>worker,timeoutMs:1100});
 const action=legalActions(worker.posted,1).find(a=>a.kind==='move');
 assert(action);
 worker.onmessage({data:action});
 assert.deepEqual(await result,action);
 assert.equal(worker.terminated,1);
 controller.abort();
 t.mock.timers.tick(1500);
 assert.equal(worker.terminated,1);
});
