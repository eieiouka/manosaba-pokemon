import {expertAction,expertFallback} from './expert-cpu.js';
import {publicPosition} from './public-position.js';
import {legalActions} from './ai.js';

// Start before the player submits. Only a masked position crosses the worker
// boundary. Old browsers can take the same decision with fewer samples.
export function chooseForBattle(state,options={}){
 const {signal,createWorker=()=>new Worker(new URL('./expert.worker.js',import.meta.url),{type:'module'}),timeoutMs=1100}=options;
 if(signal?.aborted)return Promise.resolve(undefined);
 const safe=publicPosition(state,1),legal=legalActions(safe,1);
 if(legal.length<=1)return Promise.resolve(legal[0]);
 return new Promise(resolve=>{
  let done=false,worker,timer;
  const valid=a=>legal.some(x=>x.kind===a?.kind&&x.index===a?.index);
  const cleanup=()=>{clearTimeout(timer);worker?.terminate();signal?.removeEventListener('abort',abort)};
  const abort=()=>{
   if(done)return;
   done=true;cleanup();resolve(undefined);
  };
  function finish(a){
   if(done)return;
   if(signal?.aborted){abort();return}
   done=true;cleanup();
   if(!valid(a)){
    try{a=expertAction(state,1,Math.random,{samples:6,budget:65})}
    catch{a=expertFallback(safe,1)}
   }
   resolve(valid(a)?a:legal[0]);
  }
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return}
  timer=setTimeout(finish,timeoutMs);
  try{
   worker=createWorker();
   // The owner may have cancelled while the worker was being created.
   if(done){worker?.terminate();return}
   worker.onmessage=e=>finish(e.data);
   worker.onerror=worker.onmessageerror=()=>finish();
   worker.postMessage(safe);
  }catch{finish()}
 });
}

