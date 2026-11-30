// Adaptive live search. Preview hypotheses never use unrevealed selections.
import {cpuView,legalActions,rankActions,quickAction,transition,seededRandom,policyActions} from './ai.js';
import {struggle,roster,items} from './data.js';
import {learnedValue,validateModel} from './learned-value.js';
import {guaranteedFinish,priorityFinisher} from './battle.js';
import {proveForcedWin} from './forced-win.js';
import {cocoSearch} from './coco-strategy.js';
import {noaSearch} from './noa-strategy.js';
import {ananSearch} from './anan-strategy.js';
import {corePlan,coreCocoActions,coreMirrorPlan,corePriorityPlan} from './core-strategy.js';
import {solveMixed,drawMixed} from './mixed-policy.js';
import checkpoint from './league-champion.json' with {type:'json'};
const model=validateModel(checkpoint);
const score=s=>-learnedValue(s,model);
const seedOf=rng=>Math.floor(rng()*4294967296);
// Small, simultaneous endgame search: never choose a move after seeing the
// opponent's current choice. Consider all of their legal replies (including
// setup against Sucker Punch), not just the two highest-damage moves.
const aliveCount=team=>team.filter(c=>c.hp>0).length;
const tacticalWeights=length=>Array.from({length},(_,i)=>length===1?1:length===2?(i===0?.65:.35):i===0?.6:i===1?.25:.15/(length-2));
// Do not treat a highly rated but unresolved stall position as a proven win.
// This short tactical search is about finding an actual knockout sequence.
const leafScore=s=>s.winner!==null?score(s):.1*score(s);
function endgameReply(s,seed,priorShare){
 if(s.winner!==null)return {value:score(s),action:null};
 const foes=rankActions(s,0).map(x=>x.action),ours=policyActions(s,1);
 if(!foes.length||!ours.length)return {value:leafScore(s),action:null};
 const weights=tacticalWeights(foes.length);
 const matrix=ours.map(a=>foes.map(f=>{
   let v=0;
   for(const x of [seed,(seed^0x9e3779b9)>>>0])v+=leafScore(transition(s,f,a,seededRandom(x)));
   return v/2;
  }));
 const solution=solveMixed([{matrix,prior:weights}],{priorShare});
 return {value:solution.value,action:ours[solution.probabilities.indexOf(Math.max(...solution.probabilities))]};
}
function needsEndgameSearch(s,actions,hypotheses){
 const a=s.teams[1][s.active[1]];
 const hasPriority=c=>c.moves.some(m=>m.category!=='status'&&(m.priority??0)>0);
 if(hypotheses.length!==1||aliveCount(hypotheses[0].teams[0])!==1||aliveCount(s.teams[1])>2)return false;
 return (items[a.item]?.choice&&a.lockedMove!=null&&actions.some(x=>x.kind==='switch'))||
  (aliveCount(s.teams[1])===1&&(hasPriority(a)||hasPriority(hypotheses[0].teams[0][hypotheses[0].active[0]])));
}
export function fastLearnedCpu(s,{budget=45,maxRounds=6,rng=Math.random,recommendations=false,onProgress,priorShare=0,chanceSamples=1,proofBudget}={}){
 let actions=legalActions(s,1);
 const legalCount=actions.length;
 const single=a=>recommendations?(a?[{...a,detail:{method:legalCount===1?'only':'quick'}}]:[]):a;
 const near=(order,depth=1)=>recommendations?order.filter(x=>x.p>0).map(x=>({...x.a,detail:{method:'learned',value:x.v,probability:x.p,gap:0,depth,samples:batch.length,...Object.fromEntries(Object.entries(outcomes[x.i]).map(([k,v])=>[k,v/batch.length])),prediction:topNames(opponentPredictions),opponentChoices:Object.entries(opponentPredictions).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([label,w])=>({label,weight:w/batch.length})),nextPlan:topNames(plans[x.i]),hypotheses:teamSummary(),branches:branchSummary(x.i).map(b=>({...b,alternative:(()=>{const other=order.find(y=>y.i!==x.i);const v=other&&scenarios[other.i].get(b.label);return v?{label:actionName(s,1,other.a),value:v.value/v.weight,ownHp:v.ownHp/v.weight,foeHp:v.foeHp/v.weight}:null})()})),alternatives:order.filter(y=>y.i!==x.i).map(y=>({label:actionName(s,1,y.a),value:y.v})),alternative:(()=>{const other=order.find(y=>y.i!==x.i);return other?{label:actionName(s,1,other.a),ownHp:outcomes[other.i].ownHp/batch.length,foeHp:outcomes[other.i].foeHp/batch.length,ownLoss:outcomes[other.i].ownLoss/batch.length}:null})()}})):order[drawMixed(order.map(x=>x.p),rng)].a;
 if(actions.length<=1)return single(actions[0]);
 const hypotheses=cpuView(s);
 if(!hypotheses.length)return single(undefined);
 const lastFoe=hypotheses.length===1&&hypotheses[0].teams[0].filter(c=>c.hp>0).length===1;
 // Coco must not mistake an unrevealed Focus Sash for a certain single-hit
 // finish at full HP. Keep the ordinary plan/search available instead.
 const foe=s.teams[0][s.active[0]],cocoSashRisk=s.teams[1][s.active[1]].id==='coco'&&foe.hp>=foe.maxHp;
 const finish=lastFoe&&!cocoSashRisk?guaranteedFinish(hypotheses[0],1):null;
 if(finish)return recommendations?[{...finish,detail:{method:'finish',depth:1,probability:1}}]:finish;
 const mirror=coreMirrorPlan(s,actions,recommendations);if(mirror)return mirror;
 // Certainties take precedence over all numerical / mixed evaluations.
 // No unknown opponent roster is read here; only the sole public hypothesis.
 if(!cocoSashRisk&&hypotheses.length===1&&hypotheses[0].teams[0].filter(c=>c.hp>0).length<=2){
  try{
   const proof=proveForcedWin(hypotheses[0],{maxDepth:4,budget:proofBudget??(budget<=20?budget*.45:recommendations?180:120)});
   if(proof.proven)return recommendations?[{...proof.action,detail:{method:'finish',depth:proof.depth,probability:1,replays:proof.replays}}]:{...proof.action,proofDepth:proof.depth,proofPlan:proof.plan};
  }catch{/* Optional proof failure must not disable the normal AI. */}
 }
 actions=policyActions(s,1,actions,hypotheses);
 const matchup=corePriorityPlan(s,hypotheses,actions,recommendations);if(matchup)return matchup;
 const priority=priorityFinisher(s,1);if(priority&&actions.some(x=>x.kind==='move'&&x.index===priority.index))return recommendations?[{...priority,detail:{method:'corePlan',reason:'priorityKO',probability:1}}]:priority;
 actions=coreCocoActions(s,hypotheses,actions);
 const planned=corePlan(s,hypotheses,actions,recommendations,rng);if(planned)return planned;
 if(actions.length<=1)return single(actions[0]);
 try{const coco=cocoSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score});if(coco)return coco;}catch{/* Retain the normal policy if the specialised search cannot complete. */}
 try{const noa=noaSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score});if(noa)return noa;}catch{/* Retain the normal policy if the specialised search cannot complete. */}
 try{const anan=ananSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score});if(anan)return anan;}catch{/* Retain the normal policy if the specialised search cannot complete. */}
 const deadline=performance.now()+budget;
 // Discount unresolved endgames, so a high learned value cannot compete
 // with an immediate actual win as if both had already ended the battle.
 const decisionScore=n=>score(n)*(lastFoe&&n.winner===null?.80:1);
 for(let i=hypotheses.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[hypotheses[i],hypotheses[j]]=[hypotheses[j],hypotheses[i]]}
 const batch=[],outcomes=actions.map(()=>({ownHp:0,foeHp:0,ownLoss:0,foeLoss:0,boost:0}));
 const opponentPredictions={},plans=actions.map(()=>({})),scenarios=actions.map(()=>new Map()),teamCounts=new Map();
 const known=s.teams[0].filter((c,i)=>c.seen||i===s.active[0]).map(c=>c.id);
 const teamSummary=()=>({known:known.map(id=>roster.find(c=>c.id===id)?.short??id),possible:hypotheses.length,sampled:new Set(batch.map(x=>x.h)).size,teams:[...teamCounts].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([team,count])=>({team,count}))});
 const branchSummary=i=>[...scenarios[i].values()].sort((a,b)=>b.weight-a.weight).slice(0,4).map(x=>({...x,ownHp:x.ownHp/x.weight,foeHp:x.foeHp/x.weight,ownLoss:x.ownLoss/x.weight,foeLoss:x.foeLoss/x.weight,value:x.value/x.weight,examples:[...x.examples.entries()].sort((a,b)=>b[1]-a[1]).slice(0,2).map(a=>a[0])}));
 function trace(i,h,next,foe,weight,nextScore,delta,reply){
  const label=actionName(h,0,foe,false),map=scenarios[i];let x=map.get(label);
  if(!x){x={label,weight:0,ownHp:0,foeHp:0,ownLoss:0,foeLoss:0,value:0,examples:new Map(),followup:null};map.set(label,x)}
  x.weight+=weight;for(const k of ['ownHp','foeHp','ownLoss','foeLoss'])x[k]+=weight*delta[k];x.value+=weight*nextScore;
  const notes=[];for(const side of [1,0])for(const before of h.teams[side]){const after=next.teams[side].find(c=>c.id===before.id);if(!after)continue;const name=(side===0?'相手の':'自分の')+before.short;
    if(before.hp>0&&!after.hp)notes.push(name+'が倒れる');else if(after.hp-before.hp>before.maxHp*.07)notes.push(name+'が回復');else if(before.hp-after.hp>before.maxHp*.12)notes.push(name+'のHPが減る');
    if(before.lockedMove!=null&&after.lockedMove==null&&after.hp>0)notes.push(name+'のこだわりが解除される');
    if(after.hp>0){const names=['HP','攻撃','防御','特攻','特防','素早さ'];after.stages.forEach((v,k)=>{if(k&&v!==before.stages[k])notes.push(name+'の'+names[k]+(v>before.stages[k]?'上昇':'低下'))});if((after.evasionStage??0)>(before.evasionStage??0))notes.push(name+'の回避率上昇');if((after.critRank??0)>(before.critRank??0))notes.push(name+'の急所ランク上昇');if(after.status&&after.status!==before.status)notes.push(name+'が状態異常になる');if((after.subHp??0)>0&&!before.subHp)notes.push(name+'が身代わりを出す');}
  }if(next.winner!==null)notes.push(next.winner===1?'このターンで勝利':'このターンで敗北');
  if(x.followup===null&&next.winner===null){const follow=reply??quickAction(next,1);if(follow)x.followup=next.teams[1][next.active[1]].short+'の次の行動候補：'+actionName(next,1,follow);}
  if(notes.length){const key=notes.slice(0,4).join('、');x.examples.set(key,(x.examples.get(key)??0)+weight)}
 }
 const actionName=(state,side,a,hideSwitch=false)=>a.kind==='switch'?(hideSwitch?'控えへの交代':'交代：'+state.teams[side][a.index]?.name):(a.index<0?struggle:state.teams[side][state.active[side]].moves[a.index])?.name??'技';
 const add=(map,label,weight)=>{map[label]=(map[label]??0)+weight};
 const topNames=map=>Object.entries(map).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]);
 const hp=team=>team.reduce((sum,c)=>sum+c.hp/c.maxHp,0);
 const alive=team=>team.filter(c=>c.hp>0).length;
 // Average chance samples within each possible enemy team BEFORE computing
 // its best response. The enemy cannot choose based on a hidden RNG seed.
 function mixedOrder(){
  const grouped=new Map();
  for(const sample of batch){
   let g=grouped.get(sample.h);
   if(!g){g={h:sample.h,foes:sample.foes,prior:sample.weights,weight:0,matrix:actions.map(()=>sample.foes.map(()=>0))};grouped.set(sample.h,g);}
   g.weight++;sample.matrix.forEach((row,i)=>row.forEach((v,j)=>g.matrix[i][j]+=v));
  }
  const groups=[...grouped.values()];for(const g of groups)g.matrix=g.matrix.map(row=>row.map(v=>v/g.weight));
  const solution=solveMixed(groups,{priorShare});
  if(recommendations){for(const key of Object.keys(opponentPredictions))delete opponentPredictions[key];groups.forEach((g,i)=>g.foes.forEach((f,j)=>add(opponentPredictions,actionName(g.h,0,f),g.weight*solution.responses[i][j])));}
  return actions.map((a,i)=>({a,i,p:solution.probabilities[i],v:solution.values[i]})).sort((a,b)=>b.p-a.p||b.v-a.v);
 }
 // Run the tactical continuation BEFORE the ordinary one-ply early exit.
 // A sacrifice may look terrible until the returning attacker gets its
 // unlocked priority move; the full follow-up matrix can see that win.
 if(needsEndgameSearch(s,actions,hypotheses)){
  const h=hypotheses[0],foes=rankActions(h,0).map(x=>x.action),weights=tacticalWeights(foes.length);
  for(let j=0;j<Math.min(6,maxRounds)&&foes.length;j++){
   if(j&&performance.now()>=deadline)break;
   const seed=seedOf(rng);
   const matrix=actions.map(()=>foes.map(()=>0));
   actions.forEach((a,i)=>foes.forEach((f,z)=>{
    const next=transition(h,f,a,seededRandom(seed)),reply=endgameReply(next,(seed^0x84291)>>>0,priorShare),weight=weights[z];
    matrix[i][z]=reply.value;
    if(recommendations){
     const delta={ownHp:hp(next.teams[1])-hp(h.teams[1]),foeHp:hp(next.teams[0])-hp(h.teams[0]),ownLoss:alive(h.teams[1])-alive(next.teams[1]),foeLoss:alive(h.teams[0])-alive(next.teams[0])};
     trace(i,h,next,f,weight,reply.value,delta,reply.action);
     for(const k of Object.keys(delta))outcomes[i][k]+=weight*delta[k];
     if(reply.action)add(plans[i],actionName(next,1,reply.action),weight);
    }
   }));
   if(recommendations){foes.forEach((f,z)=>add(opponentPredictions,actionName(h,0,f),weights[z]));teamCounts.set('未判明なし',j+1);}
   batch.push({h,foes,weights,seed,matrix});
   if(recommendations&&onProgress&&j===0)onProgress(near(mixedOrder(),2).map(a=>({...a,detail:{...a.detail,provisional:true}})));
  }
  if(batch.length)return near(mixedOrder(),2);
 }
 for(let j=0;j<maxRounds;j++){
  if(j&&performance.now()>=deadline)break;
  const h=hypotheses[Math.floor(j/Math.max(1,chanceSamples))%hypotheses.length],foes=rankActions(h,0).map(x=>x.action);
  if(!foes.length)break;
  const weights=tacticalWeights(foes.length),seed=seedOf(rng),matrix=actions.map(()=>foes.map(()=>0));

  if(recommendations){foes.forEach((f,z)=>add(opponentPredictions,actionName(h,0,f,false),weights[z]));const key=h.teams[0].filter(c=>!known.includes(c.id)).map(c=>c.short).sort().join('・')||'未判明なし';teamCounts.set(key,(teamCounts.get(key)??0)+1);}
  actions.forEach((a,i)=>{for(let z=0;z<foes.length;z++){
   const next=transition(h,foes[z],a,seededRandom(seed)),weight=weights[z],nextScore=decisionScore(next);matrix[i][z]=nextScore;
   if(recommendations){const delta={ownHp:hp(next.teams[1])-hp(h.teams[1]),foeHp:hp(h.teams[0])-hp(next.teams[0]),ownLoss:alive(h.teams[1])-alive(next.teams[1]),foeLoss:alive(h.teams[0])-alive(next.teams[0])};trace(i,h,next,foes[z],weight,nextScore,delta);const o=outcomes[i];for(const k of Object.keys(delta))o[k]+=weight*delta[k];const before=h.teams[1][h.active[1]],after=next.teams[1].find(c=>c.id===before.id);if(after)o.boost+=weight*after.stages.reduce((sum,v,k)=>sum+Math.max(0,v-before.stages[k]),0);}
  }});
  batch.push({h,foes,weights,seed,matrix});
  if(recommendations&&onProgress&&batch.length===1)onProgress(near(mixedOrder()).map(a=>({...a,detail:{...a.detail,provisional:true}})));
 }
 if(!batch.length)return single(quickAction(hypotheses[0],1));
 // Refine a complete action matrix at a time; never compare a deeper
 // search of one action against a shallower search of its alternatives.
 let rounds=0;
 for(const sample of batch){
  if(performance.now()>=deadline)break;
  const {h,foes,weights,seed,matrix}=sample;
  for(let i=0;i<actions.length;i++){
   for(let z=0;z<foes.length;z++){
    const rand=seededRandom(seed);let n=transition(h,foes[z],actions[i],rand);
    if(n.winner===null){const a=quickAction(n,0),b=quickAction(n,1);if(a&&b){if(recommendations)add(plans[i],actionName(n,1,b),weights[z]);n=transition(n,a,b,seededRandom((seed^0x785ab)>>>0))}}
    matrix[i][z]=.45*matrix[i][z]+.55*decisionScore(n);
   }
  }rounds++;
 }
 return near(mixedOrder(),rounds?2:1);
}
