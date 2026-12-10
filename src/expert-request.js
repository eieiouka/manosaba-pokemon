import {expertAction} from './expert-cpu.js';
import {publicPosition} from './public-position.js';
import {legalActions,rankActions} from './ai.js';

// Start before the player submits. Only a masked position crosses the worker
// boundary. Old browsers can take the same decision with fewer samples.
export function chooseForBattle(state){
 const safe=publicPosition(state,1),legal=legalActions(safe,1);
 if(legal.length<=1)return Promise.resolve(legal[0]);
 return new Promise(resolve=>{
  let done=false,worker;
  const valid=a=>legal.some(x=>x.kind===a?.kind&&x.index===a?.index);
  function finish(a){
   if(done)return;
   done=true;clearTimeout(timer);worker?.terminate();
   if(!valid(a)){
    try{a=expertAction(state,1,Math.random,{samples:3,budget:24})}
    catch{a=rankActions(safe,1)[0]?.action}
   }
   resolve(valid(a)?a:legal[0]);
  }
  const timer=setTimeout(finish,700);
  try{
   worker=new Worker(new URL('./expert.worker.js',import.meta.url),{type:'module'});
   worker.onmessage=e=>finish(e.data);
   worker.onerror=worker.onmessageerror=()=>finish();
   worker.postMessage(safe);
  }catch{finish()}
 });
}
