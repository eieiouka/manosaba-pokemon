// Simultaneous-action search for offline analysis and live CPU battles.
import {roster,struggle,effectiveness,selfThawMoves} from './data.js';
import {cpuCoreBuilds,isCocoCoreTeam,isAntiCocoNanoka,isWallCoreTeam} from './cpu-core.js';
import {makeTeam,resolveSequence,canUseMove,isTrapped,damage,hitLimit,expectedHits,rankedStat,chooseCpu,startSequence,canSwapStatus,guaranteedKO,cocoEntrySafe,guaranteedFaster,needsPriority,negativeStages,accuracyChance} from './battle.js';
export function seededRandom(seed=1){let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}}
const active=(s,i)=>s.teams[i][s.active[i]];
const priority=m=>m?.priority??(m?.name==='かげうち'?1:0);
const ground=(c,s)=>!!s.gravity||(c.airborneMove==null&&!c.types.includes('flying')&&c.ability!=='ふゆう'&&(c.itemsSuppressed||c.item!=='balloon'));
export const sleepProtected=(s,c)=>!!(s.electricTerrain||s.mistyTerrain)&&ground(c,s);
const crit=(a,m)=>(a.critRank??0)+(m.critStage??(m.name==='サイコカッター'?1:0))>=3;
export function legalActions(s,side){
 const a=active(s,side),out=[];
 const forced=a.hp<=0||(side===0&&s.pendingSwitch);
 if(forced||!isTrapped(s,side))s.teams[side].forEach((c,i)=>{if(c.hp>0&&i!==s.active[side])out.push({kind:'switch',index:i})});
 if(!forced){a.moves.forEach((m,i)=>{if(canUseMove(a,i))out.push({kind:'move',index:i})});if(canUseMove(a,-1))out.push({kind:'move',index:-1})}
 return out;
}
function attackValue(s,a,d,m){
 if(!m||m.fakeOut&&a.firstTurn===false||m.category==='status'||m.soundMove&&a.silenced>0||s.psychicTerrain&&priority(m)>0&&ground(d,s))return 0;
 const hits=expectedHits(s,a,m);
 let value=damage(a,d,m,93,crit(a,m),(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)<0,s)*hits;
 const stage=Math.max(-6,Math.min(6,(a.accuracyStage??0)-(d.evasionStage??0)));value*=m.ohko?(a.types.includes('ice')?.3:.2):Math.min(1,m.accuracy/100*(stage>=0?(3+stage)/3:3/(3-stage))*(s.gravity?5/3:1));if(m.contact&&d.ability==='げんし')value*=.8;
 if(m.sucker)value*=.8;
 if(m.bounce&&a.airborneMove==null)value*=s.gravity?0:.5;
 return value;
}
function bestHit(s,a,d){
 return Math.max(0,...a.moves.map((m,i)=>canUseMove(a,i)?attackValue(s,a,d,m):0));
}
function ananSafe(s,d,c,freeEntry=false){if(!c||c.hp<=0)return false;const foe={...d,stages:d.stages.map((v,i)=>i===1?Math.max(-6,v-1):v)};const hit=Math.max(0,...foe.moves.map((m,i)=>canUseMove(foe,i)&&m.category!=='status'?damage(foe,c,m,100,crit(foe,m),false,s)*hitLimit(s,m):0));return hit*(freeEntry?1:2)<c.hp&&hit<c.maxHp*.5;}
function nanokaSetup(s,side,actions){const a=active(s,side),d=active(s,1-side);if(a.id!=='nanoka'||d.hp<=0)return null;const hit=Math.max(0,...d.moves.map((m,i)=>canUseMove(d,i)&&m.category!=='status'?damage(d,a,m,100,crit(d,m),false,s)*hitLimit(s,m):0));const berry=a.item==='sitrus'&&hit<a.hp&&a.hp-hit<=a.maxHp/2?Math.floor(a.maxHp/4):0;if(hit>=a.hp||hit*2>=a.hp+berry)return null;const rock=actions.find(x=>x.kind==='move'&&a.moves[x.index]?.stealthRock&&!s.stealthRock?.[1-side]&&s.teams[1-side].filter(c=>c.hp>0).length>1);return rock??(s.turn<=5&&d.item?actions.find(x=>x.kind==='move'&&a.moves[x.index]?.knockOff):null)??(d.id==='noa'?actions.find(x=>x.kind==='move'&&a.moves[x.index]?.pivot):null);}
function ananPressure(s,side,actions){const a=active(s,side),d=active(s,1-side);if(a.id!=='anan'||d.hp<=0||d.status||d.drowsy||a.taunted||s.mistyTerrain&&ground(d,s))return null;const hit=Math.max(0,...d.moves.map((m,i)=>canUseMove(d,i)&&m.category!=='status'?damage(d,a,m,100,crit(d,m),false,s)*hitLimit(s,m):0));if(hit*2>=a.hp||hit>a.maxHp*.5)return null;const immune=d.types.includes('poison')||d.types.includes('steel');if(immune&&sleepProtected(s,d))return null;return actions.find(x=>x.kind==='move'&&(immune?a.moves[x.index]?.yawn:a.moves[x.index]?.toxic));}
function preferredAnanEntry(s,side,actions,hypotheses=[s]){const own=active(s,side),d=active(s,1-side);if(own.id==='anan'||['reia','meruru','coco','miria'].includes(d.id))return null;return actions.find(a=>a.kind==='switch'&&s.teams[side][a.index].id==='anan'&&hypotheses.every(h=>ananSafe(h,active(h,1-side),h.teams[side][a.index])));}
function reserveValue(s,side,i,context={}){
 const a=s.teams[side][i],d=active(s,1-side);if(d.hp<=0)return a.hp/a.maxHp+(a.id==='ema'&&s.teams[side].filter(c=>c.hp>0).length>1?-.6:0);
 const sent={...a,lockedMove:null};const weakened=a.ability==='せんのう'?{...d,stages:d.stages.map((v,i)=>i===1?Math.max(-6,v-1):v)}:d;const attack=bestHit(s,sent,weakened)/d.maxHp,defense=bestHit(s,weakened,sent)/a.maxHp;
 const incomingCoco=a.id==='coco'&&i!==s.active[side],safeEntry=cocoEntrySafe(s,side,i,context);
 const cocoEntry=incomingCoco&&safeEntry&&a.ability==='きまぐれ'&&!a.status&&a.hp>a.maxHp/4&&a.moves.some((m,j)=>m.substitute&&canUseMove(a,j))&&(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0&&!d.moves.some((m,j)=>m.category!=='status'&&m.soundMove&&canUseMove(d,j));
 return Math.min(1,attack)-Math.min(1,defense)+.35*a.hp/a.maxHp+(rankedStat(a,5)>rankedStat(d,5)?.12:0)+(cocoEntry?.50:0)-(incomingCoco&&!safeEntry?1.2:0)+(a.id==='margo'&&!s.psychicTerrain?.22:0)-(a.id==='ema'&&s.teams[side].filter(c=>c.hp>0).length>1?.2:0);
}
export function chooseReserve(s,side,list,context={}){
 let safe=list.filter(i=>cocoEntrySafe(s,side,i,context));const a=active(s,side),d=active(s,1-side);
 if(d.id==='anan'&&!(d.status==='sleep'&&d.sleepTurns>0)){const alternatives=list.filter(i=>s.teams[side][i].id!=='noa');if(alternatives.length){list=alternatives;safe=safe.filter(i=>alternatives.includes(i));}}
 if(a.id==='noa'&&context.freeEntry&&isWallCoreTeam(s.teams[side])&&!['coco','meruru','reia'].includes(d.id)){const i=safe.find(i=>s.teams[side][i].id==='anan'&&ananSafe(s,d,s.teams[side][i],true));if(i!==undefined)return i;}
 if(d.hp>0&&isWallCoreTeam(s.teams[side])){const id=d.id==='meruru'?'nanoka':d.id==='hiro'?'anan':d.id==='coco'&&d.ability!=='せんりがん'?'noa':null;const i=safe.find(i=>s.teams[side][i].id===id&&(id==='anan'?ananSafe(s,d,s.teams[side][i]):s.teams[side][i].hp>bestHit(s,d,s.teams[side][i])));if(i!==undefined)return i;}
 if(d.id==='coco'&&d.hp>0&&isCocoCoreTeam(s.teams[side])){const nano=list.find(i=>isAntiCocoNanoka(s.teams[side][i])&&s.teams[side][i].hp>0);if(nano!==undefined)return nano;const i=list.find(i=>s.teams[side][i].id==='coco'&&s.teams[side][i].hp>0);if(i!==undefined)return i;}
 if(['noa','anan'].includes(a.id)&&d.hp>0&&isCocoCoreTeam(s.teams[side])){
  const i=safe.find(i=>{const c=s.teams[side][i];return c.id==='coco'&&!c.status&&c.hp>Math.floor(c.maxHp/4)&&c.moves.some((m,j)=>m.substitute&&canUseMove(c,j))});
  if(i!==undefined){const c=s.teams[side][i],free=context.freeEntry||!a.hp;
   if(d.id!=='meruru'&&(d.status==='sleep'&&d.sleepTurns>0||free&&((d.drowsy===1&&!d.status)||guaranteedFaster(s,c,d))))return i;
   // A successful quick turn against a faster switch-in is not the
   // desired Coco setup matchup. Keep Coco in reserve if another exists.
   if(free&&a.hp>0&&safe.some(j=>j!==i))safe=safe.filter(j=>j!==i);
  }
 }
 return (safe.length?safe:list).reduce((best,i)=>best==null||reserveValue(s,side,i,context)>reserveValue(s,side,best,context)?i:best,null)
}
export function initialState(a,b){
 return startSequence(a,b).at(-1).state;
}
export function transition(s,a,b,rng){
 const steps=resolveSequence(s,a,rng,{opponentAction:b,chooseSwitch:chooseReserve,fast:true});return steps.at(-1)?.state??s;
}
function material(s,side){
 return s.teams[side].reduce((v,c,i)=>{
 if(c.hp<=0)return v;
 const on=i===s.active[side],fraction=c.hp/c.maxHp+(on&&!c.clairvoyant?(c.subHp??0)/c.maxHp:0);
 return v+0.65+fraction+(c.item==='sash'&&c.hp===c.maxHp?.12:0)+(c.ability==='しにもどり'&&!c.revivalUsed?.24:0)-(c.status==='burn'?.10:0)-(c.status==='sleep'||c.status==='freeze'?.13:0)-(c.status==='poison'?.12:0)-(c.status==='toxic'?.13+.035*Math.min(5,c.toxicCounter??0):0)-(on&&c.drowsy>0&&!sleepProtected(s,c)?.16:0)-(on&&c.confusion>0?.18:0)-(on&&c.taunted>0&&c.moves.some(m=>m.dance||m.swordsDance||m.dragonDance||m.calmMind||m.bulkUp||m.confuse||m.gravity)?.09:0)+(on?.07*(c.evasionStage??0)+.035*(c.accuracyStage??0)+.085*(c.stages[1]+c.stages[3])+.035*(c.stages[2]+c.stages[4]+c.stages[5])+.045*(c.critRank??0)+(c.aquaRing?.07:0):0);
 },0);
}
export function evaluate(s){
 if(s.winner!==null)return s.winner===0?1:-1;
 const a=active(s,0),b=active(s,1);
 let v=material(s,0)-material(s,1);
 for(const side of [0,1])if(s.stealthRock?.[side])v+=(side===0?-1:1)*s.teams[side].reduce((sum,c,i)=>sum+(i!==s.active[side]&&c.hp>0?Math.min(1,effectiveness('rock',c.types)/8):0),0)*.6;
 for(const side of [0,1])if(s.stickyWeb?.[side]&&!s.trickRoom)v+=(side===0?-1:1)*s.teams[side].filter((c,i)=>i!==s.active[side]&&c.hp>0&&ground(c,s)).length*.08;
 if(a.hp>0&&b.hp>0){
  v+=.17*(Math.min(1,bestHit(s,a,b)/b.hp)-Math.min(1,bestHit(s,b,a)/a.hp));
  v+=.18*initiative(s,0);
  if(s.psychicTerrain)v+=terrainValue(s,0)-terrainValue(s,1);
 }
 return Math.tanh(v/2.5);
}
// Value the actual protection afforded by terrain against surviving priority users.
function terrainValue(s,side){
 const duration=Math.min(1,s.psychicTerrain/4),friends=s.teams[side].filter(c=>c.hp>0),foes=s.teams[1-side].filter(c=>c.hp>0);
 let benefit=0;
 for(const c of friends){
  if(!ground(c,s))continue;
  let threat=0;
  for(const d of foes)for(const m of d.moves){
   if(priority(m)<=0||m.category==='status')continue;
   const hit=attackValue({...s,psychicTerrain:0},d,c,m);
   threat=Math.max(threat,Math.min(1,hit/c.hp));
  }
  benefit+=threat*(c.moves.some(m=>m.dance||m.swordsDance||m.dragonDance||m.calmMind)?.10:.055);
 }
 return duration*benefit;
}
// New utility moves compete with attacking only when their effect helps this position.
function utilityScore(s,side,a,d,m,best,incoming){
 const friends=s.teams[side].filter(c=>c.hp>0),reserves=s.teams[1-side].filter((c,i)=>c.hp>0&&i!==s.active[1-side]);
 if(m.bulkUp)return d.ability!=='てんねん'&&best<d.hp&&incoming<a.hp*.6&&
  (a.stages[1]<6&&a.moves.some(t=>t.category==='physical'&&!t.foulPlay)||a.stages[2]<6&&d.moves.some(t=>t.category==='physical'))?.55+Math.min(.3,best/Math.max(1,d.hp)):-1;
 if(m.aquaRing)return !a.aquaRing&&a.status!=='toxic'&&a.hp>a.maxHp*.4&&incoming<a.hp*.4&&best<d.hp?.3+(incoming<a.maxHp*.2?.1:0)+(a.moves.some(t=>t.protect)?.1:0):-1;
 if(m.stickyWeb)return !s.stickyWeb?.[1-side]&&!s.trickRoom&&reserves.some(c=>ground(c,s))&&incoming<a.hp&&best<d.hp?.45+.1*reserves.filter(c=>ground(c,s)).length:-1;
 if(m.electricTerrain){
  if(s.electricTerrain||incoming>=a.hp||best>=d.hp)return -1;
  const field={...s,psychicTerrain:0,mistyTerrain:0,grassyTerrain:0,electricTerrain:5};
  const electric=c=>ground(c,field)&&c.moves.some(t=>t.type==='electric'&&t.category!=='status');
  const boost=(bestHit(field,a,d)-best)/Math.max(1,d.hp)-(bestHit(field,d,a)-incoming)/Math.max(1,a.hp);
  const safety=ground(a,s)&&!s.mistyTerrain&&(a.drowsy>0||d.moves.some(t=>t.sleep||t.yawn))?.35:0;
  const recovery=ground(d,s)&&d.moves.some(t=>t.rest)?.2:0;
  const gain=boost+safety+recovery+.08*(friends.filter(electric).length-s.teams[1-side].filter(c=>c.hp>0&&electric(c)).length)-(ground(a,s)&&a.moves.some(t=>t.rest)?.2:0);
  return gain>0?.3+Math.min(.65,gain):-1;
 }
 if(!(m.lowerDefense||m.lowerSpDefense||m.lowerAttack||m.forceSwitch||m.skillSwap||m.torment))return null;
 if(m.soundMove&&a.silenced>0||d.airborneMove!=null&&!s.gravity||s.psychicTerrain&&priority(m)>0&&ground(d,s))return -1;
 if(m.lowerDefense||m.lowerSpDefense||m.lowerAttack){
  const index=m.lowerDefense?2:m.lowerSpDefense?4:1,amount=m.lowerDefense||m.lowerSpDefense||m.lowerAttack;
  if(d.stages[index]<=-6||d.subHp&&!m.soundMove||incoming>=a.hp||best>=d.hp)return -1;
  const lowered={...d,stages:d.stages.map((v,i)=>i===index?Math.max(-6,v-amount):v)};
  const gain=m.lowerAttack?Math.max(0,...friends.map(c=>(bestHit(s,d,c)-bestHit(s,lowered,c))/Math.max(1,c.hp)*(c===a?1:.4))):
   Math.max(0,...friends.map(c=>(bestHit(s,c,lowered)-bestHit(s,c,d))/Math.max(1,d.hp)*(c===a?1:.4)));
  return gain>0?(.3+Math.min(.55,gain*1.5))*accuracyChance(m,a,d,s)/100:-1;
 }
 if(m.forceSwitch){
  if(!reserves.length||incoming>=a.hp)return -1;
  const boosts=d.stages.slice(1).reduce((sum,x)=>sum+Math.max(0,x),0)+Math.max(0,d.evasionStage??0);
  const hazards=Number(!!s.stealthRock?.[1-side])+(s.spikes?.[1-side]??0)+(s.toxicSpikes?.[1-side]??0)+Number(!!s.stickyWeb?.[1-side]);
  return boosts||d.subHp||hazards?.3+Math.min(1.2,.18*boosts)+(d.subHp?.3:0)+.1*hazards:-1;
 }
 if(m.skillSwap){
  if(a.ability===d.ability)return -1;
  const ours={...a,ability:d.ability},theirs={...d,ability:a.ability};
  const futureHit=bestHit(s,theirs,ours),first=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
  if((first?futureHit:incoming)>=a.hp)return -1;
  const passive=(c,ability,team)=>ability==='ちゆのまほう'?.25+(c.status?.15:0):ability==='しにもどり'&&!c.revivalUsed&&team.some(t=>t!==c&&t.hp>0)?.2:0;
  const gain=(bestHit(s,ours,theirs)-best)/Math.max(1,d.hp)+(incoming-futureHit)/Math.max(1,a.hp)+
   passive(a,d.ability,friends)-passive(a,a.ability,friends)+passive(d,d.ability,s.teams[1-side])-passive(d,a.ability,s.teams[1-side]);
  return gain>.03?.3+Math.min(.9,gain):-1;
 }
 if(m.torment){
  const last=d.lastMove>=0?d.moves[d.lastMove]:null;
  if(d.torment||!last||incoming>=a.hp)return -1;
  const locked=d.encoreTurns>0||!d.itemsSuppressed&&['band','specs','scarf'].includes(d.item)&&d.lockedMove!=null;
  const pressure=last.recover||last.rest||last.category!=='status'&&attackValue(s,d,a,last)>a.maxHp*.2;
  return locked||pressure?.35+(locked?.5:0):-1;
 }
 return null;
}
export function rankActions(s,side){
 const a=active(s,side),d=active(s,1-side),actions=legalActions(s,side);
 const best=bestHit(s,a,d),incoming=bestHit(s,d,a);
 const preferPriority=needsPriority(s,a,d),priorityFinishers=new Set(a.moves.map((m,i)=>({m,i})).filter(({m,i})=>preferPriority&&priority(m)>0&&canUseMove(a,i)&&!d.subHp&&guaranteedKO(s,a,d,m)).map(({i})=>i));
 const ranked=[];
 for(const x of actions){
  let v;
  if(x.kind==='switch'){v=reserveValue(s,side,x.index)-reserveValue(s,side,s.active[side])-.35;if(a.drowsy===1&&!sleepProtected(s,a))v+=.65;const target=s.teams[side][x.index];if(isWallCoreTeam(s.teams[side])){if(a.id==='anan'&&d.id==='reia'&&target.id==='noa')v+=1.2;else if(target.id==='nanoka'&&d.id==='meruru')v+=1.2;else if(target.id==='noa'&&d.id==='coco'&&d.ability!=='せんりがん')v+=1.2;else if(target.id==='anan'&&!['reia','meruru','coco'].includes(d.id)&&ananSafe(s,d,target))v+=d.id==='anan'?2.0:1.2;}if(best>=d.hp)v-=.8}
  else{
   const m=x.index<0?struggle:a.moves[x.index];
   if(m.category==='status'){
    v=-1;
    if((m.dance||m.swordsDance||m.dragonDance)&&a.stages[1]<4&&best<d.hp&&(incoming<a.hp*.55||(a.item==='sash'&&a.hp===a.maxHp)))v=.7+Math.min(best/d.hp,.4);
    if(m.calmMind&&(a.stages[3]<6||a.stages[4]<6)&&best<d.hp&&incoming<a.hp*.65)v=.58+Math.min(.35,best/d.hp);
    if(m.clairvoyance){const streak=Math.max(a.clairvoyanceTurn??0,a.protectTurn??0)===s.turn-1?a.protectStreak??0:0;const first=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;v=((a.evasionStage<6?.4:.06)+(first?.25+(incoming/a.hp)*.25:0))*Math.pow(1/3,streak);}
    if(m.visionTransfer&&!d.subHp){const choices=negativeStages(a);if(choices.length){const benefit=choices.reduce((sum,{key,index,value})=>{const old=index===null?(d[key]??0):d[key][index];return sum+(old>-6?(-value+Math.min(-value,old+6))*.19:0)},0)/choices.length;v=benefit>0?.15+benefit*Math.max(.2,1-incoming/Math.max(1,a.hp)*.5):-1;}}
    if(m.evasionBoost&&(a.evasionStage??0)<6&&incoming<a.hp*.8)v=.25+.2*Math.min(m.evasionBoost,6-(a.evasionStage??0));
    if(m.charm&&d.stages[1]>-6&&!d.subHp&&d.moves.some(t=>t.category==='physical'&&!t.foulPlay))v=.45*accuracyChance(m,a,d,s)/100;
    if(m.agility&&a.stages[5]<5&&incoming<a.hp*.55)v=.35+(a.stages[5]<2?.2:0);
    if(m.substitute&&!a.clairvoyant&&!a.subHp&&a.hp>a.maxHp/4&&incoming<a.hp*.6)v=.6;
    if(m.baton&&s.teams[side].some((c,i)=>i!==s.active[side]&&c.hp>0))v=.12+.16*(Math.max(0,a.stages[1])+Math.max(0,a.stages[3]))+.14*Math.max(0,a.stages[5])+(a.subHp?.2:0);
    
    if(m.protect&&a.ability==='かそく'&&a.stages[5]<6&&a.protectTurn!==s.turn-1)v=.55;
    if(m.protect&&d.status==='toxic'&&a.protectTurn!==s.turn-1&&incoming>0)v=.45+Math.min(.5,(d.toxicCounter??0)*.09);
    if(m.amnesia&&a.stages[4]<5&&d.moves.some(m=>m.category==='special')&&incoming<a.hp*.65)v=.5;
    if(m.rest&&!sleepProtected(s,a)){
     const first=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
     if(a.id==='noa'&&d.id==='coco'&&d.ability!=='せんりがん'){
      const threat=Math.max(0,...d.moves.map((t,i)=>canUseMove(d,i)&&t.category!=='status'?damage(d,a,t,100,crit(d,t),first,s)*hitLimit(s,t):0));
      if(a.hp>threat&&(a.hp<a.maxHp*.30||threat>0&&a.hp<=2*threat))v=2;
      else if(threat>=a.hp&&first&&a.hp<a.maxHp)v=2;
     }else if(a.hp<a.maxHp*.55)v=.55+(a.item==='chesto'?.5:0)+(a.status?.15:0);
    }
    if(m.recover&&a.hp<a.maxHp*.65)v=.4+Math.min(.5,1-a.hp/a.maxHp)-Math.min(.4,incoming/a.hp*.2);
    if(m.toxic&&!d.status&&!d.types.includes('poison')&&!d.types.includes('steel'))v=a.id==='anan'&&d.id==='hiro'?1.1:.55;
    if(m.recover&&a.id==='anan'&&d.id==='reia'&&isTrapped(s,side)&&a.hp<a.maxHp)v=2;
    if(m.recover&&a.id==='anan'&&d.id==='hiro'&&a.hp<a.maxHp*.65&&incoming<a.hp)v=1.2;
    if(m.stealthRock&&!s.stealthRock?.[1-side]&&s.teams[1-side].filter(c=>c.hp>0).length>1)v=.65;
    if(m.spikes&&(s.spikes?.[1-side]??0)<3&&s.teams[1-side].filter(c=>c.hp>0).length>1)v=.6;
    if(m.toxicSpikes&&(s.toxicSpikes?.[1-side]??0)<2&&s.teams[1-side].filter(c=>c.hp>0).length>1)v=.6;
    if(m.shellSmash&&a.stages[5]<4&&a.hp>a.maxHp*.6)v=.9;
    if(m.yawn&&!d.status&&!d.drowsy&&!sleepProtected(s,d))v=.45;
    if(m.paralyze&&!d.status&&!d.types.includes('electric')&&!d.types.includes('ground'))v=.55;
    if(m.disable&&!d.disableTurns&&d.lastMove>=0&&d.pp[d.lastMove]>0&&d.moves[d.lastMove]?.category!=='status'&&damage(d,a,d.moves[d.lastMove],100,false,false,s)>0)v=.85;
     if(m.encore&&d.lastMove!=null&&d.lastMove>=0&&!d.encoreTurns&&d.moves[d.lastMove]?.category==='status'&&d.pp[d.lastMove]>0)v=.9;
    if(m.sleep&&!d.status&&!sleepProtected(s,d)&&!(m.soundMove&&a.silenced>0))v=.75;
    if(m.freezeStatus&&!d.status&&!d.types.includes('ice')&&!d.subHp&&!d.moves.some((q,i)=>selfThawMoves.has(q.name)&&canUseMove(d,i)))v=.75*m.accuracy/100;
    if(m.trickRoom&&!s.trickRoom&&rankedStat(a,5)<rankedStat(d,5))v=.45;
    if(m.parting&&s.teams[side].some((c,i)=>i!==s.active[side]&&c.hp>0)&&!(m.soundMove&&a.silenced>0)&&(d.stages[1]>-6||d.stages[3]>-6))v=.5;
    if(m.gravity&&!s.gravity&&s.psychicTerrain>2&&s.teams[side].some(c=>c.id==='hanna'&&c.hp>0))v=.55;
    if(m.confuse&&!d.confusion&&!(m.soundMove&&a.silenced>0)&&s.teams[side].some((c,i)=>i!==s.active[side]&&c.hp>0))v=.55*Math.min(1,m.accuracy/100*(s.gravity?5/3:1));
    if(m.taunt&&!d.taunted&&a.id==='anan'&&d.id==='anan')v=1.1;
    else if(m.taunt&&!d.taunted&&d.moves.some(t=>t.dance||t.swordsDance||t.dragonDance||t.calmMind||t.bulkUp||t.evasionBoost||t.gravity))v=.35;
    const utility=utilityScore(s,side,a,d,m,best,incoming);if(utility!==null)v=utility;
   }else{const dmg=attackValue(s,a,d,m);v=dmg/Math.max(1,d.hp);if(a.id==='noa'&&['reia','coco'].includes(d.id)&&d.ability!=='せんりがん'&&m.name==='ねっとう')v+=.65;if(a.id==='noa'&&d.id!=='coco'&&m.pivot&&s.teams[side].some(c=>c.id==='anan'&&ananSafe(s,d,c,(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)<0)))v+=.65;if(a.id==='nanoka'&&m.knockOff&&d.item&&s.turn<=5)v+=.25;if(priorityFinishers.size)v=Math.min(1,v);if(priorityFinishers.has(x.index)||preferPriority&&dmg>=d.hp&&priority(m)>0)v+=.7;
    if(m.ignite&&dmg>0)v+=(!d.status&&!d.types.includes('fire')&&!d.subHp?.65:0)+(a.stages[1]<6?.3:0);
    if(m.swapStages){const weights=[0,.15,.1,.15,.1,.1];const gain=d.stages.reduce((sum,x,i)=>sum+Math.max(0,x-a.stages[i])*weights[i],0)+.08*['accuracyStage','evasionStage','critRank'].reduce((sum,key)=>sum+Math.max(0,(d[key]??0)-(a[key]??0)),0);const status=(canSwapStatus(a,d)?.35:0)+['confusion','drowsy','taunted','silenced'].reduce((sum,key)=>sum+.12*Math.max(0,(a[key]??0)-(d[key]??0)),0);if(gain+status>0)v+=.15+gain+status;}
   }
  }
  ranked.push({action:x,score:v});
 }
 // Rest timing chooses the stay-in move, not whether to switch.
 if(a.id==='noa'&&d.id==='coco'&&d.ability!=='せんりがん'){
  const rest=ranked.find(r=>r.action.kind==='move'&&a.moves[r.action.index]?.rest);
  if(rest&&rest.score===2){
   const other=ranked.filter(r=>r!==rest&&r.action.kind==='move');
   if(other.length)rest.score=Math.max(...other.map(r=>r.score))+1e-6;
  }
 }
 return ranked.sort((a,b)=>b.score-a.score);
}
// A highly preferred switch or harmless setup/recovery action can also
// create a predicted free entry. Keep all replies legal for the root matrix.
function predictedFreeEntry(s,side,index){
 if(cocoEntrySafe(s,side,index))return true;
 const d=active(s,1-side),ranked=rankActions(s,1-side),top=ranked[0];if(!top)return false;
 const harmless=x=>x.action.kind==='switch'||(()=>{const m=d.moves[x.action.index];return m?.category==='status'&&!m.toxic&&!m.yawn&&!m.sleep&&!m.freezeStatus&&!m.paralyze&&!m.confuse&&!m.taunt&&!m.encore&&!m.lowerAttack&&!m.lowerDefense&&!m.lowerSpDefense&&!m.forceSwitch&&!m.skillSwap&&!m.torment;})();
 if(!harmless(top))return false;
 const bestThreat=Math.max(-Infinity,...ranked.filter(x=>!harmless(x)).map(x=>x.score));
 return top.score>=bestThreat+.40;
}
export const isRoleTeam=team=>team.length===3&&team.every(c=>['sherry','hiro','noa','nanoka','meruru','reia'].includes(c.id));
function roleWorst(s,a,d){return Math.max(0,...a.moves.map((m,i)=>canUseMove(a,i)&&m.category!=='status'?damage(a,d,m,100,false,true,s)*hitLimit(s,m):0));}
export function rolePlan(s,side,actions=legalActions(s,side),hypotheses=[s]){
 const a=active(s,side),d=active(s,1-side),hs=hypotheses.length?hypotheses:[s];
 const moves=actions.filter(x=>x.kind==='move');
 const sucker=moves.find(x=>a.moves[x.index]?.sucker&&hs.every(h=>{const u=active(h,side),v=active(h,1-side),m=u.moves[x.index];return !v.subHp&&guaranteedKO(h,u,v,m)&&v.moves.some((z,i)=>canUseMove(v,i)&&z.category!=='status')&&!guaranteedFaster(h,u,v);}));if(sucker)return sucker;
 const priorityKO=moves.find(x=>a.moves[x.index]&&!a.moves[x.index].sucker&&priority(a.moves[x.index])>0&&hs.every(h=>guaranteedKO(h,active(h,side),active(h,1-side),active(h,side).moves[x.index])));const safeNormal=moves.find(x=>a.moves[x.index]&&priority(a.moves[x.index])===0&&hs.every(h=>{const u=active(h,side),v=active(h,1-side),m=u.moves[x.index];return !v.subHp&&roleWorst(h,v,u)<u.hp&&damage(u,v,m,85,false,guaranteedFaster(h,v,u),h)*hitLimit(h,m)>=v.hp&&m.accuracy===100;}));const silverKO=moves.find(x=>a.moves[x.index]?.multiHit==='silver'&&hs.every(h=>{const u=active(h,side),v=active(h,1-side),m=u.moves[x.index];return v.hp===v.maxHp&&!v.subHp&&roleWorst(h,v,u)<u.hp&&damage(u,v,m,85,false,false,h)*hitLimit(h,m)>=v.hp;}));if(silverKO)return silverKO;if(priorityKO)return priorityKO;if(safeNormal)return safeNormal;
 if(d.id==='coco'&&d.ability!=='せんりがん'&&a.id!=='noa'){const noaSwitch=actions.find(x=>x.kind==='switch'&&hs.every(h=>{const v=active(h,1-side),q=h.teams[side][x.index];if(q.id!=='noa'||q.hp<=0||q.status==='sleep'||q.status==='freeze')return false;const hit=Math.max(0,...v.moves.filter(m=>m.category!=='status').map(m=>damage(v,q,m,100,false,true,h)*hitLimit(h,m)));const rocks=h.stealthRock?.[side]?Math.ceil(q.maxHp/8):0;return q.hp>hit+rocks&&q.hp>hit*2+rocks;}));if(noaSwitch)return noaSwitch;}
 const lastHit=moves.find(x=>a.moves[x.index]&&!a.moves[x.index].sucker&&priority(a.moves[x.index])>0&&hs.every(h=>{const u=active(h,side),v=active(h,1-side),m=u.moves[x.index];const threats=v.moves.filter((z,i)=>canUseMove(v,i)&&z.category!=='status'&&(priority(z)>0||!guaranteedFaster(h,u,v)));return !v.subHp&&attackValue(h,u,v,m)>=v.maxHp*.5&&threats.some(z=>damage(v,u,z,85,false,false,h)*hitLimit(h,z)>=u.hp)&&!threats.some(z=>priority(z)>priority(m));}));if(lastHit)return lastHit;
 const matchup=(h,u,v,entry=false)=>{const incoming=roleWorst(h,v,u),out=bestHit(h,u,v);const first=(rankedStat(u,5)-rankedStat(v,5))*(h.trickRoom?-1:1)>0;const recovery=v.moves.some((m,i)=>m.recover&&canUseMove(v,i))?Math.floor(v.maxHp/2):0;const turns=out>0&&(out>recovery||out>=v.hp)?Math.ceil(v.hp/out):Infinity;const hits=turns-(first?1:0)+(entry?1:0);const remaining=u.hp-incoming*Math.max(0,hits);return {wins:out>0&&remaining>0,remaining,out,incoming};};
 const bad=hs.filter(h=>!matchup(h,active(h,side),active(h,1-side)).wins).length>=hs.length/2;
 const switches=actions.filter(x=>x.kind==='switch'&&hs.every(h=>{const v=active(h,1-side),q={...h.teams[side][x.index],lockedMove:null};const z=matchup(h,q,v,true);return z.wins&&z.incoming<q.hp&&z.out>0;}));
 const expendable=a.status==='sleep'||a.status==='freeze'||(a.hp<=Math.max(1,Math.floor(a.maxHp*.1))&&!moves.some(x=>priority(a.moves[x.index]??struggle)>0));
 const lastFoe=hs.every(h=>h.teams[1-side].filter(q=>q.hp>0).length===1);const stalled=hs.every(h=>{const u=active(h,side),v=active(h,1-side);const out=bestHit(h,u,v);return out<=0||v.moves.some((m,i)=>m.recover&&canUseMove(v,i))&&out<=v.maxHp/2&&out<v.hp;});
 if(bad&&!expendable&&(!lastFoe||stalled)&&switches.length)return switches.sort((x,y)=>{const val=z=>hs.reduce((n,h)=>{const q={...h.teams[side][z.index],lockedMove:null},v=active(h,1-side);return n+matchup(h,q,v,true).remaining/q.maxHp;},0);return val(y)-val(x);})[0];
 if(moves.length){const direct=x=>hs.reduce((n,h)=>{const u=active(h,side),v=active(h,1-side),m=x.index<0?struggle:u.moves[x.index];const late=!['anan','noa','margo'].includes(v.id)&&!h.trickRoom&&!u.stages[5]&&!v.stages[5]||guaranteedFaster(h,v,u);return n+(m?.latePower?damage(u,v,m,93,false,late,h)*m.accuracy/100:attackValue(h,u,v,m));},0)/hs.length;const peak=Math.max(...moves.map(direct));const close=moves.filter(x=>direct(x)>=peak*.85||hs.every(h=>{const u=active(h,side),v=active(h,1-side),m=u.moves[x.index];return m?.drain&&!v.subHp&&damage(u,v,m,85,false,guaranteedFaster(h,v,u),h)>=v.hp&&roleWorst(h,v,u)<u.hp;}));actions=close.length?close:moves;}
 const score=(h,x)=>{const u=active(h,side),v=active(h,1-side);
 if(x.kind==='switch'){const q={...h.teams[side][x.index],lockedMove:null};const hit=roleWorst(h,v,q),next=bestHit(h,q,v);if(hit>=q.hp||hit*2>=q.hp)return -10;if(next<=0)return -10;const current=bestHit(h,u,v);const bad=current<v.maxHp*.5&&roleWorst(h,v,u)>current;return Math.min(1.3,next/v.hp)-hit/q.hp-.25+(bad?.65:0)+(roleWorst(h,v,u)>=u.hp?.55:0);}
 const m=x.index<0?struggle:u.moves[x.index];if(!m||m.category==='status')return -5;
 const late=!['anan','noa','margo'].includes(v.id)&&!h.trickRoom&&!u.stages[5]&&!v.stages[5]||guaranteedFaster(h,v,u);const hit=m.latePower?damage(u,v,m,93,false,late,h)*hitLimit(h,m)*m.accuracy/100:attackValue(h,u,v,m),incoming=roleWorst(h,v,u),first=priority(m)>0||guaranteedFaster(h,u,v);
 const reserves=h.teams[1-side].filter((q,i)=>i!==h.active[1-side]&&q.hp>0);
 const pressure=reserves.length?Math.min(...reserves.map(q=>Math.min(1,attackValue(h,u,q,m)/q.hp))):Math.min(1,hit/v.hp);
 const mean=reserves.length?reserves.reduce((n,q)=>n+Math.min(1.25,attackValue(h,u,q,m)/q.hp),0)/reserves.length:Math.min(1.25,hit/v.hp);const favorable=bestHit(h,u,v)>=v.hp*.55&&incoming<u.hp;let value=(favorable?.55:.9)*Math.min(1.25,hit/v.hp)+(favorable?.65:.25)*mean+.2*pressure;
 if(first&&guaranteedKO(h,u,v,m))value+=1.1;
 if(priority(m)>0&&!guaranteedKO(h,u,v,m)&&incoming<u.hp)value-=.65;
 if(!first&&incoming>=u.hp)value-=.85;
 if(m.drain&&damage(u,v,m,85,false,guaranteedFaster(h,v,u),h)>=v.hp&&!v.subHp&&incoming<u.hp)value+=.9+Math.min(u.maxHp-u.hp,hit*m.drain)/u.maxHp*.6;
 if(m.pivot&&h.teams[side].some((q,i)=>i!==h.active[side]&&q.hp>0))value+=.12;
 if(['band','specs'].includes(u.item)&&!m.pivot)value-=.18*(1-pressure);
 if(m.liquidControl)value+=.18+.18*mean;
 return value;};
 const ranked=actions.map(x=>({x,value:hs.reduce((n,h)=>n+score(h,x),0)/hs.length})).sort((a,b)=>b.value-a.value);
 return ranked[0]?.x??moves[0];
}
export function policyActions(s,side,actions=legalActions(s,side),hypotheses=[s]){
 if(isRoleTeam(s.teams[side])){const x=rolePlan(s,side,actions,hypotheses);return x?[x]:actions;}
 const mirror=active(s,1-side).id==='coco'&&isCocoCoreTeam(s.teams[side]);
 const safe=actions.filter(a=>a.kind!=='switch'||s.teams[side][a.index]?.id!=='coco'||mirror||hypotheses.every(h=>predictedFreeEntry(h,side,a.index)));
 const own=active(s,side),team=s.teams[side],foe=active(s,1-side);
 const candidates=safe.length?safe:actions;
 const guarded=candidates.filter(a=>a.kind!=='switch'||team[a.index]?.id!=='noa'||foe.id!=='anan'||hypotheses.every(h=>active(h,1-side).status==='sleep'&&active(h,1-side).sleepTurns>0));
 const allowed=guarded.length?guarded:candidates;
 // Repeated double switches into Anan can create an endless mirror.
 // In a prolonged mirror, stay in and make progress if a move is legal.
 if(own.id==='anan'&&foe.id==='anan'&&s.turn>=12&&!own.drowsy&&!own.perishCount){
  const moves=allowed.filter(a=>a.kind==='move');
  if(moves.length)return moves;
 }
 if(team.some(c=>c.id==='hiro')&&team.some(c=>c.id==='anan')&&team.some(c=>c.id==='nanoka')){const viable=allowed.filter(a=>a.kind!=='switch'||hypotheses.every(h=>{const d=active(h,1-side),q=structuredClone(h.teams[side][a.index]),f=structuredClone(d);if(q.id==='anan')f.stages[1]=Math.max(-6,f.stages[1]-1);const hit=bestHit(h,f,q);return hit<q.maxHp/2&&q.hp>2*hit;}));return viable.length?viable:allowed.filter(a=>a.kind==='move');}
 if(own.id==='nanoka'&&foe.id==='hanna'){const pivot=allowed.find(a=>a.kind==='move'&&own.moves[a.index]?.pivot);const shot=allowed.find(a=>a.kind==='move'&&own.moves[a.index]?.multiHit==='silver');if(pivot)return [pivot];if(shot)return [shot];}
 if(foe.id==='reia'&&own.id!=='noa'&&!isTrapped(s,side)){const entry=allowed.find(x=>x.kind==='switch'&&team[x.index]?.id==='noa');if(entry)return [entry];}
 if(foe.id==='miria'){if(own.id==='nanoka'){const shot=allowed.find(x=>x.kind==='move'&&own.moves[x.index]?.multiHit==='silver');if(shot)return [shot];}else{const entry=allowed.find(x=>x.kind==='switch'&&team[x.index]?.id==='nanoka');if(entry)return [entry];}}
 if(foe.id==='margo'&&own.id==='nanoka'){const shot=allowed.find(x=>x.kind==='move'&&own.moves[x.index]?.multiHit==='silver'&&guaranteedKO(s,own,foe,own.moves[x.index]));if(shot)return [shot];const taunt=allowed.find(x=>x.kind==='move'&&own.moves[x.index]?.taunt);if(taunt&&!foe.taunted&&(rankedStat(own,5)-rankedStat(foe,5))*(s.trickRoom?-1:1)>0)return [taunt];}
 if(own.id==='noa'&&foe.id==='hanna'){const jet=allowed.find(x=>x.kind==='move'&&own.moves[x.index]?.name==='アクアジェット');if(jet&&guaranteedKO(s,own,foe,own.moves[jet.index]))return [jet];const liquid=allowed.find(x=>x.kind==='move'&&own.moves[x.index]?.liquidControl);if(liquid&&own.hp>bestHit(s,foe,own))return [liquid];}
 const pressure=ananPressure(s,side,allowed);if(pressure&&hypotheses.every(h=>ananPressure(h,side,allowed)?.index===pressure.index))return [pressure];
 const setup=nanokaSetup(s,side,allowed);if(setup&&hypotheses.every(h=>nanokaSetup(h,side,allowed)?.index===setup.index))return [setup];
 const entry=preferredAnanEntry(s,side,allowed,hypotheses);if(entry)return [entry];
 if(own.id==='noa'&&isWallCoreTeam(team)&&own.item!=='chesto'){const useful=allowed.filter(a=>a.kind!=='move'||!own.moves[a.index]?.rest);if(useful.length)return useful;}
 
 // The dedicated Yawn/Protect loop exists to create free Coco entries.
 // Once Coco has fainted, attack or make a useful switch instead.
 if(own.id==='noa'&&isCocoCoreTeam(team)&&team.some(c=>c.id==='coco'&&c.hp<=0)){
  const offense=allowed.filter(a=>a.kind==='switch'||a.index<0||own.moves[a.index]?.category!=='status');
  if(offense.length)return offense;
 }
 if(own.id==='anan'&&isCocoCoreTeam(team)&&team.some(c=>c.id==='coco'&&c.hp<=0)){
  const progress=allowed.filter(a=>a.kind!=='move'||!own.moves[a.index]?.yawn);
  if(progress.length)return progress;
 }
 return allowed;
}
export function quickAction(s,side){const ranked=rankActions(s,side),allowed=policyActions(s,side,ranked.map(x=>x.action));return ranked.find(x=>allowed.some(a=>a.kind===x.action.kind&&a.index===x.action.index))?.action}
function rollout(s,rng,turns,valueFn=evaluate){
 for(let i=0;i<turns&&s.winner===null;i++){
  const a=quickAction(s,0),b=quickAction(s,1);if(!a||!b)break;
  const next=transition(s,a,b,rng);if(next===s)break;s=next;
 }
 return valueFn(s);
}
// Fictitious play estimates mixed strategies of the simultaneous zero-sum game.
// No player gets to observe the other's selected action before committing.
function equilibrium(payoff,iterations=48){
 const rows=payoff.length,cols=payoff[0].length,r=Array(rows).fill(1),c=Array(cols).fill(1);
 for(let t=0;t<iterations;t++){
  const u=payoff.map(row=>row.reduce((sum,x,j)=>sum+x*c[j],0));
  const v=Array.from({length:cols},(_,j)=>payoff.reduce((sum,row,i)=>sum+row[j]*r[i],0));
  r[u.indexOf(Math.max(...u))]++;c[v.indexOf(Math.min(...v))]++;
 }
 const rn=r.reduce((x,y)=>x+y),cn=c.reduce((x,y)=>x+y),row=r.map(x=>x/rn),col=c.map(x=>x/cn);
 const value=payoff.reduce((sum,line,i)=>sum+row[i]*line.reduce((v,x,j)=>v+x*col[j],0),0);
 return {row,col,value};
}
// Offline search context. The chance samples are deterministic per position,
// allowing transpositions to share results without sharing actual battle RNG.
export function createSearchContext({seed=1,beam=3,cacheEntries=50000,valueFn=evaluate}={}){
 return {seed:seed>>>0,beam,cacheEntries,valueFn,cache:new Map(),nodes:0,hits:0};
}
const dynamicKeys=['id','firstTurn','hp','maxHp','item','ability','stats','stages','pp','lockedMove','lastMove','encoreTurns','encoreMove','critRank','accuracyStage','evasionStage','status','sleepTurns','freezeBlocks','toxicCounter','drowsy','protectStreak','protectTurn','clairvoyanceTurn','lastClairvoyanceBlockedTurn','clairvoyant','subHp','substituteAttempts','confusion','taunted','trappedBy','gazePending','gazeUntil','silenced','revivalUsed','uncleGuardUsed','fainted','faintCount','itemsSuppressed','reflect','lightScreen','perishCount','aquaRing','torment','tormentPending','originalAbility','previousMoveFailed','moveFailedThisTurn'];
function positionKey(s){
 return JSON.stringify([s.turn,s.active,s.switchStreak??[0,0],s.winner,s.psychicTerrain,s.mistyTerrain,s.grassyTerrain,s.electricTerrain,s.magicRoom,s.gravity,s.trickRoom,s.stealthRock,s.spikes,s.toxicSpikes,s.stickyWeb,s.speedObservation??null,s.speedObservations??null,s.pendingSwitch??null,s.teams.map(t=>t.map(c=>[c.moves.map(m=>m.name),...dynamicKeys.map(k=>c[k])]))]);
}
function positionSeed(key,seed){
 let h=(2166136261^seed)>>>0;for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);return h>>>0;
}
export function search(s,{depth=1,samples=2,rolloutTurns=1,iterations=48,rng=Math.random,deadline=Infinity,context=null,root=true}={}){
 if(Date.now()>deadline)throw new Error('search deadline');
 const valueFn=context?.valueFn??evaluate;
 const useBeam=context&&!root&&context.beam>0;
 const actions=useBeam?[0,1].map(side=>(()=>{const ranked=rankActions(s,side);const keep=ranked.slice(0,context.beam);if(active(s,side).id==='noa'&&active(s,1-side).id==='coco')for(const r of ranked)if(r.action.kind==='switch'&&!keep.includes(r))keep.push(r);return keep.map(x=>x.action)})()):[legalActions(s,0),legalActions(s,1)];
 if(s.winner!==null||!actions[0].length||!actions[1].length)return {actions,value:valueFn(s),row:[],col:[]};
 let key,localRng=rng;
 if(context){
  context.nodes++;
  const position=positionKey(s);
  key=JSON.stringify([depth,samples,rolloutTurns,iterations,root?0:context.beam,position]);
  if(context.cacheEntries>0&&context.cache.has(key)){context.hits++;return context.cache.get(key)}
  localRng=seededRandom(positionSeed(key,context.seed));
 }
 const seeds=Array.from({length:samples},()=>Math.floor(localRng()*4294967296));
 const payoff=actions[0].map(a=>actions[1].map(b=>seeds.reduce((sum,seed)=>{
  if(Date.now()>deadline)throw new Error('search deadline');
  const random=seededRandom(seed);const next=transition(s,a,b,random);
  const v=next.winner!==null?valueFn(next):depth>1?search(next,{depth:depth-1,samples,rolloutTurns,iterations,rng:random,deadline,context,root:false}).value:rollout(next,random,rolloutTurns,valueFn);
  return sum+v;
 },0)/samples));
 const result={actions,payoff,...equilibrium(payoff,iterations)};
 if(context&&context.cacheEntries>0){
  if(context.cache.size>=context.cacheEntries)context.cache.delete(context.cache.keys().next().value);
  context.cache.set(key,result);
 }
 return result;
}
function draw(p,rng){let x=rng();for(let i=0;i<p.length;i++){x-=p[i];if(x<=0)return i}return p.length-1}
export function simulate(a,b,{seed=1,depth=1,samples=2,rolloutTurns=1,iterations=48,maxTurns=80}={}){
 let s=initialState(a,b);const rng=seededRandom(seed);let turns=0;
 for(;turns<maxTurns&&s.winner===null;turns++){
  const q=search(s,{depth,samples,rolloutTurns,iterations,rng});if(!q.row.length||!q.col.length)break;
  const next=transition(s,q.actions[0][draw(q.row,rng)],q.actions[1][draw(q.col,rng)],rng);if(next===s)break;s=next;
 }
 return {winner:s.winner,turns,state:s};
}
export function allSelections(){const ids=roster.map(c=>c.id),out=[];for(const a of ids)for(const b of ids)for(const c of ids)if(a!==b&&a!==c&&b!==c)out.push([a,b,c]);return out}

export function simulateQuick(a,b,{seed=1,maxTurns=80}={}){
 let s=initialState(a,b);const rng=seededRandom(seed);let turns=0;
 for(;turns<maxTurns&&s.winner===null;turns++){
  const x=quickAction(s,0),y=quickAction(s,1);if(!x||!y)break;
  const next=transition(s,x,y,rng);if(next===s)break;s=next;
 }
 return {winner:s.winner,turns,state:s};
}
export function rankSelections({candidates=allSelections(),opponents=allSelections(),repeats=1,seed=1,quick=false,onProgress=()=>{},...options}={}){
 const run=quick?simulateQuick:simulate;
 const results=candidates.map((team,index)=>{
  let wins=0,draws=0,games=0;
  opponents.forEach((opponent,j)=>{for(let k=0;k<repeats;k++){
   const result=run(team,opponent,{...options,seed:(seed+Math.imul(index+1,100003)+Math.imul(j+1,1009)+Math.imul(k+1,10000019))>>>0});
   games++;if(result.winner===0)wins++;else if(result.winner===null)draws++;
  }});
  const row={team,wins,draws,games,rate:(wins+draws*.5)/games};onProgress(index+1,candidates.length,row);return row;
 });
 return results.sort((a,b)=>b.rate-a.rate);
}

// CPU selection is committed independently of the player's hidden selection.
// Diverse high-performing lineups from tactical self-play, weighted by results.
export function chooseCpuTeam(rng=Math.random,available=roster.map(c=>c.id)){
 const teams=[['sherry','nanoka','ema'],['sherry','hanna','ema'],['sherry','hiro','nanoka'],['sherry','nanoka','hanna'],['hanna','sherry','nanoka']];
 if(available.length===6&&teams.every(team=>team.every(id=>available.includes(id))))return teams[draw([.48,.16,.16,.12,.08],rng)].slice();
 const ids=[...available];
 for(let i=ids.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]]}
 return ids.slice(0,3);
}
// Replace never-seen reserves with hypotheses drawn from the public roster.
// Only characters that have entered the field are supplied to the search.
export function cpuView(s){
 const visible=s.teams[0].filter((c,i)=>c.seen||i===s.active[0]);
 const known=visible.map(c=>c.id);
 const pool=(s.preview?.[0]??roster.map(c=>c.id)).filter(id=>!known.includes(id));
 const need=3-visible.length, hypotheses=[];
 function add(ids,start){if(ids.length===need){
  const team=[...visible,...makeTeam(ids)];
  hypotheses.push({...s,teams:[team,s.teams[1]],active:[team.findIndex(c=>c.id===s.teams[0][s.active[0]].id),s.active[1]]});return;
 }for(let i=start;i<pool.length;i++)add([...ids,pool[i]],i+1)}
 add([],0);return hypotheses;
}

// Forecast likely opposing attacks, while retaining a chance of every legal
// switch, setup move and counter-read. The old damage policy is a useful prior.
function opposingDamageAction(s){
 return chooseCpu({...s,teams:[s.teams[1],s.teams[0]],active:[s.active[1],s.active[0]],stealthRock:[...(s.stealthRock??[false,false])].reverse(),spikes:[...(s.spikes??[0,0])].reverse(),toxicSpikes:[...(s.toxicSpikes??[0,0])].reverse(),stickyWeb:[...(s.stickyWeb??[false,false])].reverse()});
}

// Estimate the next-turn initiative, including the chance of acting before a KO.
// A switch that merely immunizes one hit but leaves a losing matchup has little value.
function initiative(s,side){
 const a=active(s,side),d=active(s,1-side);
 if(!a.hp||!d.hp)return 0;
 function options(att,def){
  return att.moves.map((m,i)=>({m,value:canUseMove(att,i)?attackValue(s,att,def,m):0})).filter(x=>x.value>0);
 }
 const ours=options(a,d),theirs=options(d,a);
 const speed=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1);
 const before=(m,n)=>priority(m)>priority(n)||priority(m)===priority(n)&&speed>0;
 const own=Math.max(0,...ours.map(({m,value})=>{
  const danger=Math.max(0,...theirs.filter(x=>!before(m,x.m)).map(x=>x.value))/a.hp;
  return Math.min(1,value/d.hp)*(danger>=1?.15:1-.35*danger);
 }));
 const enemy=Math.max(0,...theirs.map(({m,value})=>{
  const danger=Math.max(0,...ours.filter(x=>before(x.m,m)).map(x=>x.value))/d.hp;
  return Math.min(1,value/a.hp)*(danger>=1?.15:1-.35*danger);
 }));
 return own-enemy;
}
function switchCost(before,after,action){
 if(action.kind!=='switch'||after.winner!==null)return 0;
 const outgoing=active(before,1),incoming=active(after,1);
 if(incoming.id===outgoing.id||incoming.hp<=0)return .055;
 const old=initiative(before,1),next=initiative(after,1);
 // A modest tempo cost, larger when the replacement cannot threaten the opponent.
 // Good defensive pivots and escapes from a losing/locked matchup remain attractive.
 const improvement=next-old;
 return .025+.055*Math.max(0,.25-next)+.055*Math.max(0,.15-improvement);
}

export function liveCpuAction(s,{budget=850,rng=Math.random,maxRounds=60}={}){
 const states=cpuView(s),deadline=Date.now()+budget,actions=legalActions(s,1);
 if(!actions.length)return null;
 if(actions.length===1)return actions[0];
 let scores=actions.map(()=>0),rounds=0;
 const shuffled=states.map(state=>({state,key:rng()})).sort((a,b)=>a.key-b.key).map(x=>x.state);
 for(let j=0;j<maxRounds;j++){
  const h=shuffled[j%shuffled.length],opponents=legalActions(h,0),likely=opposingDamageAction(h),tactical=quickAction(h,0);
  if(!opponents.length)break;
  const same=(a,b)=>a.kind===b?.kind&&a.index===b?.index;
  const weights=opponents.map(a=>.20/opponents.length+(same(a,likely)?.55:0)+(same(a,tactical)?.25:0));
  const sum=weights.reduce((a,b)=>a+b,0),seed=Math.floor(rng()*4294967296);
  const batch=actions.map(()=>0);let complete=true;
  for(let i=0;i<actions.length;i++){
   for(let z=0;z<opponents.length;z++){
    if(Date.now()>deadline){complete=false;break}
    const r=seededRandom(seed);
    let n=transition(h,opponents[z],actions[i],r);
    const immediate=-evaluate(n),cost=switchCost(h,n,actions[i]);let futureCost=0;
    for(let t=0;t<2&&n.winner===null;t++){
     const prior=n,reply=t===0?quickAction(n,1):chooseCpu(n);
     n=transition(n,t===0?quickAction(n,0):opposingDamageAction(n),reply,r);
     if(reply.kind==='switch'&&n.winner===null)futureCost+=.5*switchCost(prior,n,reply);
    }
    batch[i]+=(.40*immediate-.60*evaluate(n)-cost-futureCost)*weights[z]/sum;
   }
   if(!complete)break;
  }
  if(!complete)break;
  batch.forEach((v,i)=>scores[i]+=v);rounds++;
 }
 if(!rounds)return chooseCpu(states[0]??s);
 return actions[scores.indexOf(Math.max(...scores))];
}

export function chooseRoleSelection(opponents,available){
 const ids=available.map(c=>typeof c==='string'?c:c.id), foes=opponents.map(c=>typeof c==='string'?c:c.id);
 const triples=a=>a.flatMap((x,i)=>a.slice(i+1).flatMap((y,j)=>a.slice(i+j+2).map(z=>[x,y,z])));
 const us=makeTeam(ids,Object.fromEntries(available.filter(c=>typeof c!=='string').map(c=>[c.id,c]).concat(ids.filter(id=>!available.some(c=>typeof c!=='string'&&c.id===id)).map(id=>[id,cpuCoreBuilds[id]??{}])))),them=makeTeam(foes),s={teams:[them,us],active:[0,0],turn:1,trickRoom:0};
 const pair=(u,v)=>{const out=bestHit(s,u,v),inc=roleWorst(s,v,u),first=rankedStat(u,5)>rankedStat(v,5),hits=Math.ceil(v.hp/Math.max(1,out)),recover=v.moves.some(m=>m.recover)&&out<=v.maxHp/2&&out<v.hp;
 const left=1-inc/u.hp*Math.max(0,hits-(first?1:0));return {duel:recover?-1:Math.max(-1,Math.min(1,left)),entry:recover?-1:Math.max(-1,Math.min(1,left-inc/u.hp)),pressure:out/v.hp};};
 const matrix=us.map(u=>them.map(v=>pair(u,v))), enemy=triples(foes.map((_,i)=>i));let best=null;
 for(const t of triples(ids.map((_,i)=>i)))for(const lead of t){
 const scores=enemy.map(e=>{let score=0;for(const j of e){const q=t.map(i=>matrix[i][j]);score+=Math.max(...q.map(z=>z.duel))+.65*Math.max(...q.map(z=>z.entry))+.15*Math.max(...q.map(z=>z.pressure));if(t.every(i=>matrix[i][j].duel<=0))score-=.8;}if(e.some(j=>them[j].moves.some(m=>m.toxic))&&!t.some(i=>us[i].types?.includes('steel')||us[i].types?.includes('poison')))score-=.8;return score/3+.25*e.reduce((n,j)=>n+matrix[lead][j].duel,0)/3;});
 const value=.65*scores.reduce((a,b)=>a+b,0)/scores.length+.35*Math.min(...scores);if(!best||value>best.value)best={value,ids:[lead,...t.filter(i=>i!==lead)].map(i=>ids[i])};
 }return best?.ids??ids.slice(0,3);
}


