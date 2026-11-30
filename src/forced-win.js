// Exact bounded AND/OR search over the current battle engine. Own choices
// are existential; opposing choices and every possible chance result are
// universal. A cutoff is UNKNOWN, never a proof of winning or losing.
import {guaranteedFinish,resolveSequence} from './battle.js';
import {chooseReserve,rankActions,cpuView,legalActions,policyActions} from './ai.js';
import {isWallCoreTeam} from './cpu-core.js';

const LIMIT=Symbol('forced-win limit'),BRANCH=Symbol('forced-win branch');
const key=s=>JSON.stringify({...s,logs:undefined,pendingSwitch:s.pendingSwitch??null});
const proofChoices=(s,side,actions)=>{const a=s.teams[side][s.active[side]];return a.id==='noa'&&a.item!=='chesto'&&isWallCoreTeam(s.teams[side])?policyActions(s,side,actions):actions;};

// The worker is recreated each turn. Carry a proven continuation back to
// the battle screen so the next turn does not have to rediscover its proof.
export function followForcedWin(s,plan){
 if(!plan?.length||s.pendingSwitch||s.winner!==null)return null;
 const hypotheses=cpuView(s);if(hypotheses.length!==1)return null;
 const entry=plan.find(x=>x.key===key(hypotheses[0]));
 if(!entry||!proofChoices(s,1,legalActions(s,1)).some(a=>a.kind===entry.action.kind&&a.index===entry.action.index))return null;
 return {...entry.action,proofDepth:entry.depth,proofPlan:plan};
}

export function proveForcedWin(s,{side=1,maxDepth=3,budget=20,maxReplays=2500}={}){
 const deadline=performance.now()+budget;
 let replays=0;
 const memo=new Map(),plan=new Map();
 const check=()=>{if(performance.now()>=deadline||replays>=maxReplays)throw LIMIT};
 const remember=(state,action,depth)=>{const k=key(state),old=plan.get(k);if(!old||depth<old.depth)plan.set(k,{key:k,action,depth});return action;};

 // Replay only the discrete outcomes that the real engine can distinguish,
 // never sample a seed and call it a proof. Switch choices of the enemy
 // are also universal; our forced replacement uses the live CPU policy.
 function allOutcomes(state,ours,theirs,accept){
  const seen=new Set(),pending=[[]];
  while(pending.length){
   check();replays++;
   const path=pending.pop();let cursor=0;
   const integer=n=>{if(!Number.isInteger(n)||n<1)throw Error('Invalid chance outcome');if(n===1)return 0;if(cursor>=path.length)throw {tag:BRANCH,n};return path[cursor++]};
   const oracle={integer,coin:p=>p<=0?false:p>=1?true:integer(2)===1};
   const a=side===0?ours:theirs,b=side===1?ours:theirs;
   try{
    const steps=resolveSequence(state,a,()=>{throw Error('Unenumerated RNG in forced-win search')},{opponentAction:b,fast:true,chanceOracle:oracle,chooseSwitch:(next,who,list,context)=>who===side?chooseReserve(next,who,list,context):list[integer(list.length)]});
    const next=steps.at(-1)?.state;
    if(!next||next.pendingSwitch)return false;
    const k=key(next);if(!seen.has(k)){seen.add(k);if(!accept(next))return false;}
   }catch(e){
    if(e?.tag!==BRANCH)throw e;
    // Try the low damage/failure branch first for fast refutation.
    for(let i=e.n-1;i>=0;i--)pending.push([...path,i]);
   }
  }
  return true;
 }
 function winningAction(state,remaining){
  if(state.winner!==null||remaining<=0)return null;
  check();const instant=guaranteedFinish(state,side);if(instant)return remember(state,instant,1);
  const own=proofChoices(state,side,rankActions(state,side).map(x=>x.action)),foes=rankActions(state,1-side).map(x=>x.action);
  if(!own.length||!foes.length)return null;
  for(const action of own){
   check();
   if(foes.every(foe=>allOutcomes(state,action,foe,next=>canWin(next,remaining-1))))return remember(state,action,remaining);
  }
  return null;
 }
 function canWin(state,remaining){
  if(state.winner!==null)return state.winner===side;
  if(remaining<=0)return false;
  const k=remaining+'|'+key(state);
  if(memo.has(k))return memo.get(k);
  const result=!!winningAction(state,remaining);memo.set(k,result);return result;
 }
 try{
  for(let depth=1;depth<=maxDepth;depth++){
   const action=winningAction(s,depth);
   if(action)return {action,depth,replays,proven:true,plan:[...plan.values()]};
  }
  return {proven:false,exhausted:true,replays};
 }catch(e){if(e===LIMIT)return {proven:false,exhausted:false,replays};throw e;}
}
