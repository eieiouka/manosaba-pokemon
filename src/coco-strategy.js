// Coco's Moody strategy is evaluated over a short protection cycle, not by
// immediate damage alone. Every root reply is legal in a public hypothesis.
import {legalActions,rankActions,quickAction,transition,seededRandom} from './ai.js';
import {canUseMove,damage,guaranteedFinish,guaranteedKO,rankedStat,hitLimit} from './battle.js';
import {struggle} from './data.js';
import {solveMixed,drawMixed} from './mixed-policy.js';
import {isCocoCoreTeam} from './cpu-core.js';
import {corePlan,coreCocoActions} from './core-strategy.js';

const active=(s,side)=>s.teams[side][s.active[side]];
const move=(s,side,a)=>a.index<0?struggle:active(s,side).moves[a.index];
const clamp=x=>Math.max(0,Math.min(1,x));
const moveAction=(c,key)=>{const index=c.moves.findIndex((m,i)=>m[key]&&canUseMove(c,i));return index<0?null:{kind:'move',index}};
const guardReady=(s,c)=>Math.max(c.protectTurn??0,c.clairvoyanceTurn??0)!==s.turn-1||!c.protectStreak;
const healthy=c=>!['toxic','poison','burn','sleep','freeze'].includes(c.status)&&!c.confusion&&!c.drowsy;
const damagingMoves=c=>c.moves.filter((m,i)=>m.category!=='status'&&canUseMove(c,i));
const positive=v=>Math.max(0,v??0);
function canBuild(s,c,d){
 const guard=moveAction(c,'clairvoyance'),sub=moveAction(c,'substitute');
 return c.ability==='きまぐれ'&&healthy(c)&&!!(guard||sub)&&
  (c.evasionStage<6&&d.ability!=='てんねん'||[1,2,4,5].some(i=>c.stages[i]<6));
}
function safeKo(s,c,d,a){
 if(!a||d.subHp&&!d.clairvoyant||!healthy(c))return false;
 const m=move(s,1,a),speed=(rankedStat(c,5)-rankedStat(d,5))*(s.trickRoom?-1:1);
 return guaranteedKO(s,c,d,m)&&d.moves.every((n,i)=>!canUseMove(d,i)||((m.priority??0)>(n.priority??0)||((m.priority??0)===(n.priority??0)&&speed>0)));
}
const faster=(s,c,d)=>(rankedStat(c,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
const possibleKo=(s,c,d,a)=>!!a&&(!d.subHp||d.clairvoyant)&&!(d.item==='sash'&&d.hp===d.maxHp)&&damage(c,d,move(s,1,a),100,false,false,s)>=d.hp;
function worstHit(s,attacker,defender,moves=damagingMoves(attacker)){
 return Math.max(0,...moves.map(m=>damage(attacker,defender,m,100,(attacker.critRank??0)+(m.critStage??0)>=3,false,s)*hitLimit(s,m)));
}
function safeReceivers(s,actions){
 const foe=active(s,0);
 return actions.filter(a=>a.kind==='switch'&&(()=>{const c=s.teams[1][a.index];if(!c?.hp)return false;
  const attacker=c.ability==='せんのう'?{...foe,stages:foe.stages.map((v,i)=>i===1||i===3?Math.max(-6,v-1):v)}:foe;
  return worstHit(s,attacker,c)<c.hp*.70;
 })());
}
// The opening rule is conditional on no immediate KO, a legal/usable
// substitute and the actual speed order (ranks, scarf, and Trick Room).
function speedPlan(s,actions){
 const c=active(s,1),d=active(s,0),attack=moveAction(c,'storedPower'),sub=actions.find(x=>x.kind==='move'&&c.moves[x.index]?.substitute),guard=actions.find(x=>x.kind==='move'&&c.moves[x.index]?.clairvoyance);
 // Lethal means ending the match, not just KO'ing the current opponent.
 const matchLethal=s.teams[0].filter(x=>x.hp>0).length===1&&possibleKo(s,c,d,attack);
 if(!canBuild(s,c,d)||matchLethal||c.subHp)return null;
 const cost=Math.floor(c.maxHp/4),bypass=c.clairvoyant||damagingMoves(d).some(m=>m.soundMove);
 if(faster(s,c,d)){
  const priorityHits=damagingMoves(d).filter(m=>(m.priority??0)>0);
  if(sub&&!bypass&&c.hp>cost+worstHit(s,d,c,priorityHits))return {plan:'substitute',actions:[sub]};
  return null;
 }
 const attempted=c.lastMove!=null&&c.moves[c.lastMove]?.clairvoyance;
 if(!attempted&&guard&&guardReady(s,c))return {plan:'probe',actions:[guard]};
 if(attempted){const receivers=safeReceivers(s,actions);if(receivers.length)return {plan:'retreat',actions:receivers};}
 return null;
}
// Fixed continuation policy for rollout only. The root still compares every
// legal action, including retreat and attacks, against every possible reply.
function continuation(s,rng){
 const c=active(s,1),d=active(s,0);
 if(c.id!=='coco'||!c.hp||!d.hp)return quickAction(s,1);
 const finish=guaranteedFinish(s,1);if(finish)return finish;
 if(isCocoCoreTeam(s.teams[1])){
  const allowed=coreCocoActions(s,[s],legalActions(s,1));
  return corePlan(s,[s],allowed,false,rng)??rankActions(s,1).map(x=>x.action).find(a=>allowed.some(b=>b.kind===a.kind&&b.index===a.index))??allowed[0];
 }
 const attack=moveAction(c,'storedPower'),guard=moveAction(c,'clairvoyance'),sub=moveAction(c,'substitute'),taunt=moveAction(c,'taunt');
 if(!canBuild(s,c,d))return safeKo(s,c,d,attack)?attack:quickAction(s,1);
 if(s.teams[0].filter(x=>x.hp>0).length===1&&possibleKo(s,c,d,attack))return quickAction(s,1);
 const opening=speedPlan(s,legalActions(s,1));if(opening)return rankActions(s,1).map(x=>x.action).find(a=>opening.actions.some(b=>a.kind===b.kind&&a.index===b.index))??opening.actions[0];
 const threaten=d.moves.some((m,i)=>m.category==='status'&&canUseMove(d,i)&&!m.protect&&!m.clairvoyance&&!m.substitute);
 if(taunt&&!d.taunted&&threaten&&rankedStat(c,5)>rankedStat(d,5)&&!s.trickRoom&&c.subHp&&!c.clairvoyant)return taunt;
 if(guard&&guardReady(s,c))return guard;
 if(sub&&!c.subHp&&!c.clairvoyant&&c.hp>Math.floor(c.maxHp/4)&&!damagingMoves(d).some(m=>m.soundMove)){
  const faster=(rankedStat(c,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
  if(faster||damagingMoves(d).every(m=>damage(d,c,m,100,true,false,s)<c.hp-Math.floor(c.maxHp/4)))return sub;
 }
 return safeKo(s,c,d,attack)?attack:quickAction(s,1);
}
function positionScore(s,base){
 const value=base(s);if(s.winner!==null)return value;
 const c=active(s,1),d=active(s,0);if(c.id!=='coco'||!c.hp||!healthy(c)||!moveAction(c,'storedPower'))return value;
 const sub=c.clairvoyant||damagingMoves(d).some(m=>m.soundMove)?0:clamp((c.subHp??0)/(c.maxHp/4));
 const evasion=d.ability==='てんねん'?0:positive(c.evasionStage)/6;
 const defense=d.ability==='てんねん'?0:(positive(c.stages[2])+positive(c.stages[4]))/12;
 const offense=positive(c.stages[1])/6,speed=positive(c.stages[5])/6;
 // Preserving a substitute and building reliable future turns has real
 // strategic value even before the first Power Trip knockout.
 const potential=.28*sub+.20*evasion+.12*defense+.10*offense+.06*speed+.12*c.hp/c.maxHp;
 return Math.max(-.99,Math.min(.99,value+.45*potential));
}
function exposureCost(s,next,action){
 const c=active(s,1),d=active(s,0),after=next.teams[1].find(x=>x.id===c.id),target=next.teams[0].find(x=>x.id===d.id);
 if(action.kind!=='move'||!target?.hp||!canBuild(s,c,d)||!moveAction(c,'clairvoyance')||!guardReady(s,c))return 0;
 // Any action that sacrifices the protection cycle without a KO is less valuable.
 // Do not penalize actual knockouts, stalled-out or unsafe setup positions.
 const body=clamp((c.hp-(after?.hp??0))/c.maxHp),sub=c.clairvoyant?0:clamp(((c.subHp??0)-(after?.subHp??0))/(c.maxHp/4));
 return .32*body+.16*sub;
}
export function cocoSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score}){
 const c=active(s,1);if(c.id!=='coco'||c.ability!=='きまぐれ'||!c.hp||!moveAction(c,'storedPower')||!canBuild(s,c,active(s,0)))return null;
 const d=active(s,0),attack=move(s,1,moveAction(c,'storedPower'));
 // Against the last opponent, already lethal damage on a successful hit is
 // not a reason to stall merely because the foe has raised its evasion.
 // The ordinary search/forced-win solver handles the remaining hit risk.
 if(hypotheses.length===1&&hypotheses[0].teams[0].filter(x=>x.hp>0).length===1&&(!d.subHp||d.clairvoyant)&&damage(c,d,attack,85,false,false,s)>=d.hp)return null;
 const opening=speedPlan(hypotheses[0],actions);
 if(opening?.actions.length===1){const action=opening.actions[0];return recommendations?[{...action,detail:{method:'cocoSpeed',plan:opening.plan,probability:1,ownSpeed:rankedStat(c,5),foeSpeed:rankedStat(d,5),trickRoom:!!s.trickRoom}}]:action;}
 if(opening)actions=opening.actions;
 const deadline=performance.now()+(budget<=20?budget:Math.max(90,budget)),groups=new Map();
 const order=[...hypotheses];for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 const horizon=budget<=20?2:3;
 let samples=0;
 const result=()=>{
  const matrices=[...groups.values()].map(g=>({...g,weight:g.count,matrix:g.matrix.map(row=>row.map(v=>v/g.count))}));
  const solution=solveMixed(matrices);
  const rows=actions.map((a,i)=>({...a,detail:{method:opening?'cocoSpeed':'cocoSetup',plan:opening?.plan,depth:horizon,samples,probability:solution.probabilities[i],value:solution.values[i],ownSpeed:rankedStat(c,5),foeSpeed:rankedStat(d,5),trickRoom:!!s.trickRoom}})).filter(a=>a.detail.probability>0).sort((a,b)=>b.detail.probability-a.detail.probability);
  if(recommendations)return rows;
  return actions[drawMixed(solution.probabilities,rng)];
 };
 for(let j=0;j<maxRounds;j++){
  if(j&&performance.now()>=deadline)break;
  // Repeat RNG samples for a hypothesis before changing hidden team.
  const h=order[Math.floor(j/2)%order.length],foes=rankActions(h,0).map(x=>x.action);if(!foes.length)break;
  let group=groups.get(h);if(!group){group={count:0,prior:foes.map(()=>1/foes.length),matrix:actions.map(()=>foes.map(()=>0))};groups.set(h,group)}
  const seed=Math.floor(rng()*4294967296);
  actions.forEach((a,i)=>foes.forEach((f,k)=>{
   let n=transition(h,f,a,seededRandom(seed));const first=positionScore(n,score),cost=exposureCost(h,n,a);
   for(let t=1;t<horizon&&n.winner===null;t++){
    const b=continuation(n,seededRandom((seed^Math.imul(t,0x85ebca6b))>>>0)),reply=quickAction(n,0);if(!b||!reply)break;
    n=transition(n,reply,b,seededRandom((seed^Math.imul(t,0x9e3779b9))>>>0));
   }
   const leaf=positionScore(n,score);
   group.matrix[i][k]+=n.winner!==null?leaf:Math.max(-.99,Math.min(.99,.35*first+.65*leaf-cost));
  }));group.count++;samples++;
  if(recommendations&&onProgress&&samples===1)onProgress(result().map(a=>({...a,detail:{...a.detail,provisional:true}})));
 }
 return groups.size?result():null;
}
