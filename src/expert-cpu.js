// Compare all legal commands against plausible opponent builds and responses.
// Randomness is private to the search. Never pass it the live battle RNG.
import {publicPosition} from './public-position.js';
import {roster,items,struggle,effectiveness} from './data.js';
import {cpuVariants} from './cpu-core.js';
import {damage,hitLimit,expectedHits,rankedStat,canUseMove,makeTeam,resolveSequence,publicSpeedOrder} from './battle.js';
import {seededRandom,legalActions,rankActions,chooseReserve} from './ai.js';

const current=(s,i)=>s.teams[i][s.active[i]];
const sets=new Map();
function candidates(c){
 if(!sets.has(c.id))sets.set(c.id,[roster.find(x=>x.id===c.id),...cpuVariants(c.id)]);
 const seen=c.revealedMoves.map(i=>c.moves[i]);
 const ranked=sets.get(c.id).map(set=>({set,score:seen.filter(m=>set.moves.some(n=>n.name===m.name)).length+(c.revealedItem&&set.item===c.revealedItem?2:0)}));
 const best=Math.max(...ranked.map(x=>x.score));
 return ranked.filter(x=>x.score===best).map(x=>x.set);
}
function plausible(c,build){
 const used=c.revealedMoves.map(i=>c.moves[i]);
 const moves=[...used,...build.moves.filter(m=>!used.some(n=>n.name===m.name))].slice(0,4);
 const item=c.revealedItem?c.item:build.item;
 const template=makeTeam([c.id],{[c.id]:{...build,item,moves}})[0];
 return {...c,moves,item,pp:moves.map((m,i)=>i<used.length?c.pp[i]:m.pp),
  lockedMove:items[item]?.choice?c.lockedMove??c.lastMove:null,
  stats:template.stats,maxHp:template.maxHp,hp:Math.max(1,Math.round(template.maxHp*c.hp/c.maxHp))};
}
function scenarios(s,side){
 const foe=1-side,d=current(s,foe),ours=current(s,side);
 const speed=publicSpeedOrder(s,side);
 const builds=candidates(d).map(b=>plausible(d,b));
 const consistent=builds.filter(q=>{
  const diff=(rankedStat(ours,5)-rankedStat(q,5))*(s.trickRoom?-1:1);
  return speed==='faster'?diff>=0:speed==='slower'?diff<=0:true;
 });
 const pool=consistent.length?consistent:builds;
 const seen=s.teams[foe].filter(c=>c.seen);
 const unknown=(s.preview?.[foe]??[]).filter(id=>!seen.some(c=>c.id===id));
 const possible=makeTeam(unknown);
 return i=>{
  const team=s.teams[foe].slice();team[s.active[foe]]=i%4===0?d:pool[(i-1-Math.floor(i/4))%pool.length];
  if(possible.length)for(let k=seen.length;k<team.length;k++)team[k]=possible[(i+k)%possible.length];
  const teams=s.teams.slice();teams[foe]=team;
  return {...s,teams};
 };
}
function hit(s,a,d,m){
 if(!m||m.category==='status'||(m.soundMove&&a.silenced>0))return 0;
 if((m.priority??0)>0&&s.psychicTerrain&&(s.gravity||(!d.types.includes('flying')&&d.ability!=='ふゆう')))return 0;
 const late=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)<0;
 const hits=expectedHits(s,a,m);
 return damage(a,d,m,93,(a.critRank??0)+(m.critStage??0)>=3,late,s)*hits*(m.alwaysHit?1:m.accuracy/100)*(m.contact&&d.ability==='げんし'?.8:1)*(m.bounce&&a.airborneMove==null?(s.gravity?0:.5):1);
}
function strength(s,side){
 const a=current(s,side),d=current(s,1-side);
 let v=0;
 for(const c of s.teams[side]){
  if(!c.hp)continue;
  const active=c===a;
  v+=.47+1.18*c.hp/c.maxHp;
  if(c.ability==='しにもどり'&&!c.revivalUsed&&s.teams[side].some(x=>x!==c&&x.hp>0))v+=.23;
  if(c.item==='sash'&&c.hp===c.maxHp)v+=.25;
  if(c.item==='sitrus')v+=.18;
  if(c.status==='burn')v-=c.moves.some(m=>m.category==='physical')?.43:.14;
  if(c.status==='poison'||c.status==='toxic')v-=.24+.06*Math.min(5,c.toxicCounter||0);
  if(c.status==='sleep')v-=.22*Math.min(2,c.sleepTurns);
  if(c.status==='freeze')v-=.48;
  if(!active){if(s.stealthRock[side])v-=.085*effectiveness('rock',c.types);continue}
  if(c.perishCount)v-=c.perishCount===1?1.4:.21;
  if(c.drowsy&&!c.status)v-=.33;
  if(c.confusion>0)v-=.12;
  if(c.subHp&&!c.clairvoyant)v+=.40;
  if(c.reflect)v+=.13;if(c.lightScreen)v+=.13;
  const physical=c.moves.some(m=>m.category==='physical'),special=c.moves.some(m=>m.category==='special');
  v+=.16*Math.min(3,(physical?c.stages[1]:0)+(special?c.stages[3]:0));
  v+=.065*(c.stages[2]+c.stages[4])+.08*c.stages[5]+.09*c.critRank+.09*c.evasionStage;
 }
 if(!a.hp||!d.hp)return v;
 const first=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
 let threat=0;
 for(let k=0;k<a.moves.length;k++){
  if(!canUseMove(a,k))continue;
  const m=a.moves[k],power=hit(s,a,d,m);
  const ratio=Math.min(1,power/(d.hp+(d.subHp&&!m.soundMove?d.subHp:0)));
  threat=Math.max(threat,ratio*((first||m.priority>0)?.42:.19)+(ratio>=1&&(first||m.priority>0)?.15:0));
 }
 return v+threat*(a.status==='sleep'&&a.sleepTurns>0?0:1);
}
function value(s,side){
 if(s.winner!=null)return s.winner===side?1:s.winner===2?0:-1;
 return Math.tanh((strength(s,side)-strength(s,1-side))/2);
}
function advance(s,side,x,y,rng){
 const opts={fast:true,exactActions:true,chooseSwitch:chooseReserve,opponentAction:side===1?x:y};
 return resolveSequence(s,side===1?y:x,rng,opts).at(-1)?.state??s;
}
function predict(s,side){
 const ranked=rankActions(s,side),a=current(s,side),d=current(s,1-side);
 for(const row of ranked){
  const act=row.action;
  if(act.kind==='switch'){
   row.score=Math.min(row.score,.86);
   if(a.perishCount===1)row.score+=4;
  }else{
   const m=act.index<0?struggle:a.moves[act.index];
   if(m.category==='status')continue;
   const speed=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1);
   const ratio=hit(s,a,d,m)/Math.max(1,d.hp);
   row.score=Math.min(1.04,ratio)+(ratio>=1&&m.priority>0&&speed<=0?.53:0)+(ratio>=1&&m.accuracy===100?.1:0)+(m.drain&&a.hp<a.maxHp?.10:0);
  }
 }
 return ranked.sort((x,y)=>y.score-x.score);
}
export function expertReserve(state,side,list,context={}){
 if(list.length<=1)return list[0];
 const s=publicPosition(state,side);
 return chooseReserve(s,side,list,context);
}
export function expertAction(state,side=1,rng=Math.random,{samples=18,budget=150,masked=false}={}){
 const s=masked?state:publicPosition(state,side),actions=legalActions(s,side);
 if(actions.length<2)return actions[0];
 const deadline=performance.now()+budget;
 const totals=actions.map(()=>0),hypothesis=scenarios(s,side);
 let rounds=0;
 for(let j=0;j<samples;j++){
  if(j&&performance.now()>=deadline)break;
  const h=hypothesis(j),replies=predict(h,1-side);
  const roll=rng(),reply=replies[roll<.67?0:roll<.94?Math.min(1,replies.length-1):Math.min(2,replies.length-1)].action;
  const seed=Math.floor(rng()*4294967296);
  for(let i=0;i<actions.length;i++){
   const random=seededRandom(seed);
   const next=advance(h,side,actions[i],reply,random);
   const immediate=value(next,side);
   let score=immediate;
   if(next.winner===null){
    const x=predict(next,side)[0].action,y=predict(next,1-side)[0].action;
    const after=advance(next,side,x,y,random);
    score=.39*immediate+.61*value(after,side);
   }
   totals[i]+=score;
  }
  rounds++;
 }
 const results=actions.map((a,i)=>({a,score:totals[i]/rounds-(a.kind==='switch'?(s.turn>22?.10:.035):0)}));
 return results.sort((x,y)=>y.score-x.score)[0].a;
}
