// Noa's main plan is to burn physical attackers, then exploit the status
// with Liquid Control. Compare all legal replies without reading hidden slots.
import {rankActions,quickAction,transition,seededRandom,chooseReserve} from './ai.js';
import {canUseMove,damage,hitLimit,guaranteedKO,guaranteedFinish,resolveSequence} from './battle.js';
import {solveMixed,drawMixed} from './mixed-policy.js';

const active=(s,i)=>s.teams[i][s.active[i]];
const clamp=x=>Math.max(0,Math.min(1,x));
const burnable=(d,m)=>d.hp>0&&!d.status&&!d.types.includes('fire')&&d.ability!=='ちゆのまほう'&&(!d.subHp||d.clairvoyant||m.soundMove);
const usable=(c,key)=>c.moves.findIndex((m,i)=>m[key]&&canUseMove(c,i));

// Measure the reduction in physical damage against surviving teammates, not
// simply whether the opposing Pokemon has any physical move at all.
function physicalThreat(s,d){
 const attacker={...d,status:null};
 const moves=d.moves.filter((m,i)=>m.category==='physical'&&canUseMove(d,i));
 const friends=s.teams[1].filter(c=>c.hp>0);
 if(!moves.length||!friends.length)return 0;
 return friends.reduce((v,c)=>v+Math.max(0,...moves.map(m=>clamp(damage(attacker,c,m,93,false,false,s)*hitLimit(s,m)/c.maxHp))),0)/friends.length;
}
function liquidGain(s,c,d){
 const i=usable(c,'liquidControl');if(i<0||!d.hp)return 0;
 const m=c.moves[i],clean={...d,status:null},burned={...clean,status:'burn'};
 return clamp((damage(c,burned,m,93,false,false,s)-damage(c,clean,m,93,false,false,s))/d.maxHp);
}
function positionScore(s,base){
 const value=base(s);if(s.winner!==null)return value;
 const noa=s.teams[1].find(c=>c.id==='noa'&&c.hp>0);let bonus=0;
 for(const d of s.teams[0])if(d.hp>0&&d.status==='burn'&&d.ability!=='ちゆのまほう'){
  bonus+=.035+.32*physicalThreat(s,d)+(noa?.hp? .13*liquidGain(s,noa,d):0);
 }
 return Math.max(-.99,Math.min(.99,value+Math.min(.30,bonus)));
}
function continuation(s){
 const c=active(s,1),d=active(s,0);if(c.id!=='noa'||!c.hp||!d.hp)return quickAction(s,1);
 const finish=guaranteedFinish(s,1);if(finish)return finish;
 const order=rankActions(s,1),i=usable(c,'burnChance');if(i<0)return order[0]?.action;
 const m=c.moves[i];if(!burnable(d,m))return order[0]?.action;
 // If a clean knockout is already available, no status setup is necessary.
 if(!d.subHp&&c.moves.some((n,j)=>canUseMove(c,j)&&guaranteedKO(s,c,d,n)))return order[0]?.action;
 const probability=m.burnChance/100;
 const gain=probability*(.20+.85*physicalThreat(s,d)+.65*liquidGain(s,c,d));
 return order.map(x=>({...x,score:x.score+(x.action.kind==='move'&&x.action.index===i?gain:0)})).sort((a,b)=>b.score-a.score)[0]?.action;
}
function simulate(s,foe,ours,seed,burn){
 return resolveSequence(s,foe,seededRandom(seed),{opponentAction:ours,chooseSwitch:chooseReserve,fast:true,burnOverride:{side:1,result:burn}}).at(-1)?.state??s;
}
export function noaSearch(s,hypotheses,actions,{budget,maxRounds,rng,recommendations,onProgress,score}){
 const c=active(s,1);if(c.id!=='noa'||!c.hp||!c.moves.some(m=>m.liquidControl)||!c.moves.some(m=>m.burnChance))return null;
 const horizon=budget<=20?2:3,deadline=performance.now()+(budget<=20?budget:Math.max(90,budget));
 const order=[...hypotheses];for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 const groups=new Map();let samples=0;
 function result(){
  const matrices=[...groups.values()].map(g=>({...g,weight:g.count,matrix:g.matrix.map(row=>row.map(v=>v/g.count))}));
  const solution=solveMixed(matrices);
  if(!recommendations)return actions[drawMixed(solution.probabilities,rng)];
  return actions.map((a,i)=>({...a,detail:{method:'noaBurn',depth:horizon,samples,probability:solution.probabilities[i],value:solution.values[i]}})).filter(a=>a.detail.probability>0).sort((a,b)=>b.detail.probability-a.detail.probability);
 }
 function rollout(n,seed){
  const first=positionScore(n,score);
  for(let t=1;t<horizon&&n.winner===null;t++){
   const a=continuation(n),b=quickAction(n,0);if(!a||!b)break;
   n=transition(n,b,a,seededRandom((seed^Math.imul(t,0x9e3779b9))>>>0));
  }
  const leaf=positionScore(n,score);return n.winner!==null?leaf:.35*first+.65*leaf;
 }
 for(let j=0;j<maxRounds;j++){
  if(j&&performance.now()>=deadline)break;
  const h=order[Math.floor(j/2)%order.length],foes=rankActions(h,0).map(x=>x.action);if(!foes.length)break;
  let g=groups.get(h);if(!g){g={count:0,prior:foes.map(()=>1/foes.length),matrix:actions.map(()=>foes.map(()=>0))};groups.set(h,g)}
  const seed=Math.floor(rng()*4294967296);
  actions.forEach((a,i)=>foes.forEach((f,k)=>{
   const m=a.kind==='move'&&a.index>=0?c.moves[a.index]:null;
   if(m?.burnChance){const p=m.burnChance/100;g.matrix[i][k]+=p*rollout(simulate(h,f,a,seed,true),seed)+(1-p)*rollout(simulate(h,f,a,seed,false),seed)}
   else g.matrix[i][k]+=rollout(transition(h,f,a,seededRandom(seed)),seed);
  }));g.count++;samples++;
  if(recommendations&&onProgress&&samples===1)onProgress(result().map(a=>({...a,detail:{...a.detail,provisional:true}})));
 }
 return groups.size?result():null;
}
