// Anan's Toxic/Protect/Slack Off cycle requires a longer horizon than
// ordinary direct damage. All root replies remain legal in public hypotheses.
import {rankActions,quickAction,transition,seededRandom} from './ai.js';
import {canUseMove,damage,hitLimit,rankedStat,guaranteedFinish,guaranteedKO} from './battle.js';
import {struggle} from './data.js';
import {solveMixed,drawMixed} from './mixed-policy.js';

const active=(s,i)=>s.teams[i][s.active[i]];
const clamp=x=>Math.max(0,Math.min(1,x));
const role=(c,key)=>{const i=c.moves.findIndex((m,j)=>m[key]&&canUseMove(c,j));return i<0?null:{kind:'move',index:i}};
const freshGuard=(s,c)=>Math.max(c.protectTurn??0,c.clairvoyanceTurn??0)!==s.turn-1||!c.protectStreak;
const poisonable=d=>d.hp>0&&!d.status&&!d.types.includes('poison')&&!d.types.includes('steel')&&d.ability!=='ちゆのまほう'&&(!d.subHp||d.clairvoyant);
const toxic=d=>d.hp>0&&d.status==='toxic'&&d.ability!=='ちゆのまほう';
const recoverable=d=>d.moves.some((m,i)=>(m.recover||m.rest)&&canUseMove(d,i));
const passive=c=>c.item==='leftovers'||c.item==='blackSludge'&&c.types.includes('poison')?Math.max(1,Math.floor(c.maxHp/16)):0;
const tick=(c,n=1)=>Math.max(1,Math.floor(c.maxHp*Math.min(15,(c.toxicCounter??0)+n)/16));
function incoming(s,a,d,beforePriority=null){
 const speed=(rankedStat(d,5)-rankedStat(a,5))*(s.trickRoom?-1:1);
 const moves=d.moves.filter((m,i)=>m.category!=='status'&&canUseMove(d,i));if(canUseMove(d,-1))moves.push(struggle);
 return Math.max(0,...moves.filter(m=>beforePriority===null||(m.priority??0)>beforePriority||(m.priority??0)===beforePriority&&speed>=0).map(m=>damage(d,a,m,100,false,false,s)*hitLimit(s,m)));
}
// A fixed continuation: poison early, take guaranteed KOs, otherwise use
// successful protection and heal before the next attack can knock us out.
function continuation(s){
 const a=active(s,1),d=active(s,0);if(a.id!=='anan'||!a.hp||!d.hp)return quickAction(s,1);
 const finish=guaranteedFinish(s,1);if(finish)return finish;
 const p=role(a,'toxic'),g=role(a,'protect'),h=role(a,'recover'),attack=role(a,'puppet');
 const threat=incoming(s,a,d),early=incoming(s,a,d,0),missing=a.maxHp-a.hp,canHeal=h&&a.hp>early&&(missing>=a.maxHp*.27||a.hp<=threat*1.4);
 if(attack&&a.hp>early&&(!d.subHp||d.clairvoyant)&&guaranteedKO(s,a,d,a.moves[attack.index]))return attack;
 if(toxic(d)){
  // If poison will finish the opponent this turn, do not expose ourselves
  // merely for additional damage. A healing opponent may need pressure.
  if(g&&freshGuard(s,a)&&d.hp+passive(d)<=tick(d)&&!recoverable(d))return g;
  if(canHeal&&a.hp<=threat*1.5)return h;
  if(g&&freshGuard(s,a)&&threat>0)return g;
  if(canHeal)return h;
  if(attack&&a.hp>early)return attack;
  return quickAction(s,1);
 }
 if(p&&poisonable(d)&&a.hp>early){if(canHeal&&a.hp<=threat*1.3)return h;return p;}
 if(canHeal&&a.hp<=threat*1.3)return h;
 return quickAction(s,1);
}
function positionScore(s,base){
 const value=base(s);if(s.winner!==null)return value;
 const living=s.teams[0].filter(d=>d.hp>0),current=active(s,0);let bonus=0;
 for(const d of living)if(toxic(d)){
  // Estimate up to three future residual ticks, not permanent full damage:
  // switching resets the counter, and recovery can buy additional turns.
  const projected=clamp((tick(d)+tick(d,2)+tick(d,3)-passive(d)*3)/d.maxHp);
  const reliability=(recoverable(d)?.55:1)*(d===current?(living.length>1?.7:1):.35);
  bonus+=.10+.26*projected*reliability;
 }
 return Math.max(-.99,Math.min(.99,value+Math.min(.32,bonus)));
}
function exposure(s,n,action){
 const a=active(s,1),d=active(s,0),after=n.teams[1].find(c=>c.id===a.id),target=n.teams[0].find(c=>c.id===d.id);
 if(action.kind!=='move'||action.index<0||!a.moves[action.index].puppet||!target?.hp)return 0;
 const available=toxic(d)?role(a,'protect')&&freshGuard(s,a)||role(a,'recover')&&a.hp>incoming(s,a,d,0)&&a.hp<a.maxHp*.80:role(a,'toxic')&&poisonable(d);
 if(!available)return 0;
 return .24*clamp((a.hp-(after?.hp??0))/a.maxHp);
}
export function ananSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score}){
 const a=active(s,1);if(a.id!=='anan'||!a.hp||!a.moves.some(m=>m.toxic)||!a.moves.some(m=>m.recover)||!a.moves.some(m=>m.protect))return null;
 // Do not use a toxic-stall score for the poison-immune PP mirror.
 if(!hypotheses.some(h=>h.teams[0].some(d=>toxic(d)||poisonable(d))))return null;
 // Toxic into an already poisoned or immune target cannot make progress,
 // unless a legal switch could expose a fresh susceptible target. Keep
 // compulsory actions and leave pure PP exhaustion to the ordinary policy.
 const canPoison=hypotheses.some(h=>poisonable(active(h,0))||rankActions(h,0).some(x=>x.action.kind==='switch'&&poisonable(h.teams[0][x.action.index])));
 const candidates=actions.filter(x=>x.kind!=='move'||x.index<0||!a.moves[x.index].toxic||canPoison);
 if(candidates.length)actions=candidates;
 // The mixing solver uses action order for exact ties. Prefer the sensible
 // continuation over burning PP on a futile status move or an extra hit.
 const preferred=continuation(hypotheses[0]);
 const first=x=>x.kind===preferred?.kind&&x.index===preferred.index?1:0;
 actions=[...actions].sort((x,y)=>first(y)-first(x));
 const horizon=budget<=20?2:5,deadline=performance.now()+(budget<=20?budget:Math.max(100,budget));
 const order=[...hypotheses];for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 const groups=new Map();let samples=0;
 function result(){
  const matrices=[...groups.values()].map(g=>({...g,weight:g.count,matrix:g.matrix.map(row=>row.map(v=>v/g.count))}));
  const solution=solveMixed(matrices);
  if(!recommendations)return actions[drawMixed(solution.probabilities,rng)];
  return actions.map((a,i)=>({...a,detail:{method:'ananToxic',depth:horizon,samples,probability:solution.probabilities[i],value:solution.values[i]}})).filter(a=>a.detail.probability>0).sort((a,b)=>b.detail.probability-a.detail.probability);
 }
 for(let j=0;j<maxRounds;j++){
  if(j&&performance.now()>=deadline)break;
  const h=order[Math.floor(j/2)%order.length],foes=rankActions(h,0).map(x=>x.action);if(!foes.length)break;
  let g=groups.get(h);if(!g){g={count:0,prior:foes.map(()=>1/foes.length),matrix:actions.map(()=>foes.map(()=>0))};groups.set(h,g)}
  const seed=Math.floor(rng()*4294967296);
  actions.forEach((a,i)=>foes.forEach((f,k)=>{
   let n=transition(h,f,a,seededRandom(seed));const first=positionScore(n,score),cost=exposure(h,n,a);
   for(let t=1;t<horizon&&n.winner===null;t++){
    const b=continuation(n),reply=quickAction(n,0);if(!b||!reply)break;
    n=transition(n,reply,b,seededRandom((seed^Math.imul(t,0x9e3779b9))>>>0));
   }
   const leaf=positionScore(n,score);g.matrix[i][k]+=n.winner!==null?leaf:Math.max(-.99,Math.min(.99,.30*first+.70*leaf-cost));
  }));g.count++;samples++;
  if(recommendations&&onProgress&&samples===1)onProgress(result().map(a=>({...a,detail:{...a.detail,provisional:true}})));
 }
 return groups.size?result():null;
}
