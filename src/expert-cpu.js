// Compare all legal commands against plausible opponent builds and responses.
// Randomness is private to the search. Never pass it the live battle RNG.
import {publicPosition} from './public-position.js';
import {roster,items,struggle,effectiveness,selfThawMoves} from './data.js';
import {cpuVariants} from './cpu-core.js';
import {damage,hitLimit,expectedHits,rankedStat,canUseMove,makeTeam,resolveSequence,publicSpeedOrder,accuracyChance} from './battle.js';
import {seededRandom,legalActions,rankActions,chooseReserve,sleepProtected} from './ai.js';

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
 const hits=expectedHits(s,a,m,d);
 return damage(a,d,m,93,(a.critRank??0)+(m.critStage??0)>=3,late,s)*hits*(accuracyChance(m,a,d,s)/100)*(m.contact&&d.ability==='げんし'?.8:1)*(m.bounce&&a.airborneMove==null?(s.gravity?0:.5):1);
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
  if(!active){if(s.stealthRock[side])v-=.085*effectiveness('rock',c.types);if(s.stickyWeb?.[side]&&!s.trickRoom&&(s.gravity||!c.types.includes('flying')&&c.ability!=='ふゆう'&&(c.itemsSuppressed||c.item!=='balloon')))v-=.08;continue}
  if(c.perishCount)v-=c.perishCount===1?1.4:.21;
  if(c.drowsy&&!c.status&&!sleepProtected(s,c))v-=.33;
  if(c.confusion>0)v-=.12;
  if(c.subHp)v+=.40;
  if(c.reflect)v+=.13;if(c.lightScreen)v+=.13;
  if(c.aquaRing)v+=.1;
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
   row.score=Math.min(row.score,.62)-.20*(s.switchStreak?.[side]??0);
   if(a.perishCount===1)row.score+=4;
  }else{
   const m=act.index<0?struggle:a.moves[act.index];
   if(m.category==='status')continue;
   const speed=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1);
   const ratio=hit(s,a,d,m)/Math.max(1,d.hp);
   row.score=(a.status==='freeze'&&selfThawMoves.has(m.name)?0.9:0)+Math.min(1.04,ratio)+(ratio>=1&&m.priority>0&&speed<=0?.53:0)+(ratio>=1&&m.accuracy===100?.1:0)+(m.drain&&a.hp<a.maxHp?.10:0);
  }
 }
 return ranked.sort((x,y)=>y.score-x.score);
}
export function expertReserve(state,side,list,context={}){
 if(list.length<=1)return list[0];
 const s=publicPosition(state,side);
 return chooseReserve(s,side,list,context);
}
// Switches cost a turn. Prefer attacking unless the predicted gain is substantial,
// particularly when the team has already spent turns switching.
function pressure(s,side,actions){
 const a=current(s,side),d=current(s,1-side);
 const attacks=actions.filter(x=>x.kind==='move'&&(x.index<0||a.moves[x.index]?.category!=='status'));
 const ratio=attacks.reduce((best,x)=>Math.max(best,hit(s,a,d,x.index<0?struggle:a.moves[x.index])/Math.max(1,d.hp)),0);
 const incoming=d.moves.reduce((best,m,i)=>canUseMove(d,i)?Math.max(best,hit(s,d,a,m)):best,0);
 const emergency=a.perishCount===1||a.status==='sleep'&&a.sleepTurns>0||a.status==='freeze'||a.drowsy===1&&!sleepProtected(s,a);
 const streak=s.switchStreak?.[side]??0;
 const canFight=ratio>=.18&&!emergency;
 const dangerous=incoming>=a.hp&&rankedStat(a,5)<=rankedStat(d,5)&&ratio<1;
 return {canFight,streak,emergency,dangerous,ratio};
}
function attackPreferredActions(s,side,actions){
 const p=pressure(s,side,actions);
 // Break unproductive voluntary switch loops. A genuinely helpless combatant
 // (immunity, sleep, imminent perish, etc.) may still escape.
 if(p.canFight&&p.streak>=2&&!p.dangerous)return actions.filter(a=>a.kind==='move');
 return actions;
}
export function expertFallback(s,side=1){
 const actions=attackPreferredActions(s,side,legalActions(s,side));
 const ranked=predict(s,side).filter(r=>actions.some(a=>a.kind===r.action.kind&&a.index===r.action.index));
 const p=pressure(s,side,actions);
 const bestMove=ranked.find(r=>r.action.kind==='move');
 const best=ranked[0];
 if(bestMove&&best?.action.kind==='switch'&&!p.emergency&&p.canFight&&best.score<bestMove.score+.25+.15*p.streak)return bestMove.action;
 return best?.action??actions[0];
}
export function expertAction(state,side=1,rng=Math.random,{samples=28,budget=300,masked=false}={}){
 const s=masked?state:publicPosition(state,side),actions=attackPreferredActions(s,side,legalActions(s,side));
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
    const x=expertFallback(next,side),y=expertFallback(next,1-side);
    if(x&&y){const after=advance(next,side,x,y,random);
    score=.60*immediate+.40*value(after,side);}
   }
   totals[i]+=score;
  }
  rounds++;
 }
 const p=pressure(s,side,actions),own=current(s,side);
 const results=actions.map((a,i)=>{
  const m=a.kind==='move'?(a.index<0?struggle:own.moves[a.index]):null;
  // A direct hit is useful progress, but a setup/recovery move may still win
  // the simulated comparison. Do not reward raw damage that never lands.
  const bonus=m&&m.category!=='status'?.07*Math.min(1,hit(s,own,current(s,1-side),m)/Math.max(1,current(s,1-side).hp)):0;
  const cost=a.kind==='switch'&&!p.emergency?(p.dangerous?.045:.09)+(p.canFight?.06:0)+Math.min(.36,.12*p.streak):0;
  const blockedSleep=m&&(m.rest&&sleepProtected(s,own)||(m.sleep||m.yawn)&&sleepProtected(s,current(s,1-side)));
  return {a,score:totals[i]/Math.max(1,rounds)+bonus-cost-(blockedSleep?.15:0)};
 });
 return results.sort((x,y)=>y.score-x.score)[0].a;
}

