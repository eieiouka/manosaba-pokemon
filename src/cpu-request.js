import {fastLearnedCpu} from './league-cpu.js';
import {cpuView,legalActions,policyActions,quickAction,isRoleTeam,rolePlan} from './ai.js';
import {corePlan,coreCocoActions} from './core-strategy.js';

// A mid-turn pivot or pending replacement is not a new decision point.
export const canPrepareCpu=state=>!!state&&state.winner===null&&!state.pendingSwitch&&state.teams.every((t,i)=>t[state.active[i]]?.hp>0);

function tacticalAction(state,recommendations){
 const hypotheses=cpuView(state);if(!hypotheses.length)return null;
 const actions=coreCocoActions(state,hypotheses,policyActions(state,1,legalActions(state,1),hypotheses));
 return corePlan(state,hypotheses,actions,recommendations);
}

// Never leave the UI waiting for a worker that has failed to start or timed out.
// The tiny local search uses the same rules, hidden-team hypotheses and evaluator.
export function thinkCpu(state,recommendations=false,onProgress,options={}){
 const {signal,createWorker=()=>new Worker(new URL('./cpu.worker.js',import.meta.url),{type:'module'}),localSearch=fastLearnedCpu,firstMs=250,timeoutMs=recommendations?2500:700}=options;
 if(signal?.aborted)return Promise.resolve(undefined);
 if(isRoleTeam(state.teams[1])){const action=rolePlan(state,1,legalActions(state,1),cpuView(state));if(action){const result=recommendations?[{...action,detail:{method:'corePlan',reason:'rolePressure'}}]:action;if(recommendations)onProgress?.(result);return Promise.resolve(result);}}
 // In the opening, fixed tactical decisions need no Worker startup or
 // numerical search. Leave forced-win checks in the endgame search.
 try{const hypotheses=cpuView(state);if(hypotheses.length>1||hypotheses[0]?.teams[0].filter(c=>c.hp>0).length>2){const plan=tacticalAction(state,recommendations);if(plan){if(recommendations)onProgress?.(plan);return Promise.resolve(plan);}}}catch{/* Use the normal search. */}
 return new Promise(resolve=>{
  let worker,timer,firstTimer,latest,done=false,localTried=false;
  const legal=legalActions(state,1),validAction=a=>!!a&&legal.some(x=>x.kind===a.kind&&x.index===a.index);
  const valid=actions=>Array.isArray(actions)&&actions.length>0&&actions.every(validAction);
  const tag=(actions,provisional,limited=false)=>actions.map(a=>({...a,detail:{...a.detail,provisional,limited}}));
  const local=()=>{
   if(done||latest||localTried||!recommendations)return;
   localTried=true;
   try{
    const result=localSearch(state,{budget:20,maxRounds:1,recommendations:true});
    if(valid(result)){latest=tag(result,true);onProgress?.(latest)}
   }catch{/* The UI still has its tactical fallback. */}
  };
  const cleanup=()=>{clearTimeout(timer);clearTimeout(firstTimer);worker?.terminate();signal?.removeEventListener('abort',abort)};
  const abort=()=>{if(done)return;done=true;cleanup();resolve(undefined)};
  const finish=action=>{
   if(done)return;
   if(recommendations&&!valid(action)){local();action=latest?tag(latest,false,true):undefined}
   if(!recommendations&&!validAction(action)){
    try{action=localSearch(state,{budget:20,maxRounds:1,proofBudget:0});}catch{/* Preserve a tactical fallback. */}
    if(!validAction(action)){try{action=tacticalAction(state,false);}catch{} }
    if(!validAction(action))action=quickAction(state,1)??legal[0];
   }
   done=true;cleanup();resolve(action);
  };
  if(signal?.aborted){abort();return}
  signal?.addEventListener('abort',abort,{once:true});
  try{
   worker=createWorker();
   worker.onmessage=e=>{
    if(done)return;
    if(recommendations&&e.data?.partial===true){
     if(valid(e.data.actions)){latest=e.data.actions;clearTimeout(firstTimer);onProgress?.(latest)}
     return;
    }
    finish(e.data);
   };
   worker.onerror=()=>finish(undefined);
   worker.onmessageerror=()=>finish(undefined);
   if(recommendations)firstTimer=setTimeout(local,firstMs);
   timer=setTimeout(()=>finish(undefined),timeoutMs);
   worker.postMessage(recommendations?{state,recommendations:true}:state);
  }catch{finish(undefined)}
 });
}
