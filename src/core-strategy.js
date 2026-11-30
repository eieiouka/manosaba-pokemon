import {isCocoCoreTeam,isAntiCocoNanoka,isWallCoreTeam} from './cpu-core.js';
import {learnableMoves} from './build-loadout.js';
import {roster} from './data.js';
import {legalActions} from './ai.js';
import {canUseMove,damage,rankedStat,hitLimit,guaranteedFaster,publicSpeedOrder,guaranteedKO,needsPriority,isTrapped} from './battle.js';

const active=(s,i)=>s.teams[i][s.active[i]];
const faster=(s,a,d)=>(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
const guardReady=(s,a)=>Math.max(a.protectTurn??0,a.clairvoyanceTurn??0)!==s.turn-1||!a.protectStreak;
const moves=c=>c.moves.filter((m,i)=>m.category!=='status'&&canUseMove(c,i));
const worst=(s,d,c,options=moves(d))=>Math.max(0,...options.filter(m=>!m.ohko).map(m=>damage(d,c,m,100,false,false,s)*hitLimit(s,m)));
const usable=(a,actions,key)=>actions.find(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index]?.[key]);
const healthy=a=>!a.status&&!a.confusion&&!a.drowsy;
const sleeping=d=>d.status==='sleep'&&d.sleepTurns>0;
const entryFoe=(d,c)=>c.ability==='せんのう'?{...d,stages:d.stages.map((v,i)=>i===1||i===3?Math.max(-6,v-1):v)}:d;
const receiver=(s,actions,id)=>actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id===id&&s.teams[1][x.index].hp>worst(s,entryFoe(active(s,0),s.teams[1][x.index]),s.teams[1][x.index]));
function bestBack(s,actions){
 const foe=active(s,0),choices=['anan','noa','nanoka'].map(id=>receiver(s,actions,id)).filter(Boolean);
 const risk=x=>{const c=s.teams[1][x.index];return worst(s,entryFoe(foe,c),c)/c.hp-(c.id==='noa'?.08:0);};
 return choices.sort((a,b)=>risk(a)-risk(b))[0];
}
function viableBack(s,x){
 const c=s.teams[1][x.index];if(!c?.hp||!['anan','noa','nanoka'].includes(c.id))return false;
 const d=entryFoe(active(s,0),c);
 if(sleeping(d))return true;
 const first=worst(s,d,c,moves(d).filter(m=>!m.sucker));let hp=c.hp-first;if(hp<=0)return false;
 if(c.item==='sitrus'&&hp<=c.maxHp/2)hp+=Math.floor(c.maxHp/4);
 // A receiver that survives entry but falls before acting next turn is not
 // an effective answer. Drowsy targets can instead be stalled with Protect.
 if(d.drowsy===1&&c.moves.some((m,i)=>m.protect&&canUseMove(c,i)))return true;
 const early=moves(d).filter(m=>(c.id!=='noa'||!m.sucker)&&((m.priority??0)>0||(m.priority??0)===0&&!faster(s,c,d)));
 const second=worst(s,d,c,early);return hp>second;
}
const poisonable=d=>!d.status&&!d.types.includes('poison')&&!d.types.includes('steel')&&d.ability!=='ちゆのまほう'&&(!d.subHp||d.clairvoyant);
const yawnable=d=>!d.status&&d.ability!=='ちゆのまほう'&&(!d.subHp||d.clairvoyant);
const earlyHit=(s,d,a)=>sleeping(d)?0:worst(s,d,a,moves(d).filter(m=>!m.sucker&&((m.priority??0)>0||(m.priority??0)===0&&!faster(s,a,d))));
// Rotate only into a receiver that can actually enter and act. Avoid
// abandoning a healthy wall merely because the other wall is slightly safer.
function wallSwitch(s,actions,id){
 const a=active(s,1),d=active(s,0),x=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id===id&&viableBack(s,x));
 if(!x)return null;
 const c=s.teams[1][x.index],own=worst(s,d,a),other=worst(s,entryFoe(d,c),c);
 return (own>=a.hp||own>a.maxHp*.50)&&other/c.hp<own/a.hp*.75?x:null;
}
// An AV attacker should stay only if its ordinary damage race is favorable.
// Count minimum-roll hits and maximum incoming normal hits, including sash,
// priority and Substitute; otherwise preserve it through the physical wall.
function winningAttack(s,a,d,attacks,maxHits=2){
 const threat=worst(s,d,a),wins=[];
 for(const x of attacks){const m=a.moves[x.index],hit=damage(a,d,m,85,false,false,s)*hitLimit(s,m);if(!hit||m.accuracy<100&&!(m.multiHit==='silver'&&a.item==='dice'&&m.accuracy>=95)||m.contact&&d.ability==='げんし'||(a.accuracyStage??0)<(d.evasionStage??0)||s.psychicTerrain&&(m.priority??0)>0&&(s.gravity||!d.types.includes('flying')&&d.ability!=='ふゆう'))continue;
  let hits=guaranteedKO(s,a,d,m)?1:Math.max(d.item==='sash'&&d.hp===d.maxHp?2:1,Math.ceil((d.hp+(d.item==='sitrus'?Math.floor(d.maxHp/4):0))/hit));
  if(d.subHp&&!d.clairvoyant&&!m.soundMove)hits+=Math.ceil(d.subHp/hit);
  if(hits>maxHits||hits>1&&d.moves.some((v,i)=>(v.recover||v.rest)&&canUseMove(d,i)))continue;
  const p=m.priority??0,early=sleeping(d)?0:worst(s,d,a,moves(d).filter(v=>!v.sucker&&((v.priority??0)>p||(v.priority??0)===p&&!faster(s,a,d))));
  let hp=a.hp,sitrus=a.item==='sitrus',survives=true;
  for(const incoming of [early,...Array(hits-1).fill(threat)]){hp-=incoming;if(hp<=0){survives=false;break;}if(sitrus&&hp<=a.maxHp/2){hp+=Math.floor(a.maxHp/4);sitrus=false;}}
  if(survives)wins.push({x,hits,hit});
 }
 return wins.sort((a,b)=>a.hits-b.hits||b.hit-a.hit)[0]?.x;
}
// A sleeping Anan can be broken by a reserve, but account for the turn
// spent switching in, the remaining sleep turns, and damage after waking.
function sleepingAnanBack(s,actions,d){
 if(!sleeping(d))return null;
 return actions.find(x=>{
  if(x.kind!=='switch')return false;const c=s.teams[1][x.index];if(!c?.hp||c.id==='coco'||!healthy(c))return false;
  return c.moves.some((m,i)=>{
   if(!canUseMove(c,i)||m.category==='status'||m.pivot||m.accuracy<95)return false;
   const hit=damage(c,d,m,85,false,false,s),shots=m.multiHit==='silver'&&c.item==='dice'?6:1;
   if(!hit)return false;const body=shots-Math.ceil((d.subHp&&!d.clairvoyant?d.subHp:0)/hit);if(body<=0)return false;
   const hp=d.hp+(d.item==='sitrus'?Math.floor(d.maxHp/4):0),turns=Math.ceil(hp/(hit*body));
   return turns<=Math.max(0,d.sleepTurns-1)+(faster(s,c,d)&&!m.liquidControl?1:0)&&!(d.item==='sash'&&d.hp===d.maxHp&&shots===1&&turns===1);
  });
 });
}
// Judge the species' public learnset rather than assuming that an unrevealed
// status move is absent. Secondary burns/freezes and status transfer count.
function survivesForSubstitute(s,a,d){
 const species=roster.find(c=>c.id===d.id);
 const pool=species?learnableMoves(species):d.moves;
 if(pool.some(m=>m.toxic||m.yawn||m.sleep||m.confuse||m.ignite||m.burnChance||m.freezeChance||m.poisonChance||m.paralysisChance||m.swapStages))return false;
 const attacks=pool.filter(m=>m.category!=='status'&&!m.sucker&&(!m.snore||d.status==='sleep'));
 const maxHit=Math.max(0,...attacks.map(m=>damage(d,a,m,100,(d.critRank??0)+(m.critStage??0)>=3,!!m.latePower&&!faster(s,d,a),s)*hitLimit(s,m)));
 return a.hp-maxHit>Math.floor(a.maxHp/4);
}
function cocoConditions(s,actions){
 const a=active(s,1),d=active(s,0),guard=usable(a,actions,'clairvoyance');
 const canAct=a.status!=='sleep'&&a.status!=='freeze'&&!a.confusion;
 const order=publicSpeedOrder(s,1),ready=!!guard&&canAct&&guardReady(s,a),fast=order==='faster',sub=!!a.subHp;
 const canSub=canAct&&!!usable(a,actions,'substitute')&&a.hp>Math.floor(a.maxHp/4)&&!a.clairvoyant;
 const sleepSetup=canSub&&sleeping(d);
 const tankSub=canSub&&survivesForSubstitute(s,a,d),evasion=(a.evasionStage??0)>=3;
 const mirrorTaunt=canAct&&d.id==='coco'&&!d.taunted&&!!usable(a,actions,'taunt')&&(fast||a.hp>worst(s,d,a));
 const backs=actions.filter(x=>x.kind==='switch'&&viableBack(s,x));
 return {ready,fast,order,sub,tankSub,sleepSetup,evasion,backs,stay:ready||fast||sub||!backs.length||tankSub||evasion||sleepSetup||mirrorTaunt};
}
function matchLethal(s,hypotheses,actions){
 const a=active(s,1),d=active(s,0);return (a.id!=='coco'||d.hp<d.maxHp)&&hypotheses.length===1&&hypotheses[0].teams[0].filter(c=>c.hp>0).length===1&&!d.subHp&&actions.some(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].category!=='status'&&damage(a,d,a.moves[x.index],85,false,false,s)>=d.hp);
}
// An unrevealed Anan in a public selection hypothesis is still a potential
// switch-in. Use maximum HP/Defense and apply the NEXT brainwashing drop
// before declaring that Power Trip breaks that switch-in at minimum roll.
function ananRisk(s,hypotheses,a){
 const possible=hypotheses.flatMap(h=>h.teams[0].filter(c=>c.id==='anan'&&c.hp>0).map(c=>({c,entering:c!==active(h,0)})));
 const attack=a.moves.find(m=>m.storedPower);
 if(!possible.length)return {present:false,breakable:true};
 return {present:true,breakable:!!attack&&possible.every(({c,entering})=>{
  const attacker=entering?{...a,stages:a.stages.map((v,i)=>i===1||i===3?Math.max(-6,v-1):v)}:a;
  const stats=[...c.stats];stats[0]=c.base[0]+107;stats[2]=Math.floor((c.base[2]+52)*1.1);
  const target={...c,stats,maxHp:stats[0],hp:stats[0],item:c.revealedItem==='vest'?'vest':null,stages:entering?[0,0,0,0,0,0]:c.stages};
  return damage(attacker,target,attack,85,false,false,s)>=target.maxHp;
 })};
}
const subCost=a=>Math.floor(a.maxHp/4);
const priorityDanger=(s,a,d)=>worst(s,d,a,moves(d).filter(m=>(m.priority??0)>0&&!m.sucker));
// The engine checks Substitute at execution, not at command selection. A
// faster attack may break the existing doll before Coco's action.
function canReplaceSub(s,a,d,order){
 if(!a.subHp)return true;
 // Normally an intact doll is not worth replacing when faster. Sherry is
 // the exception: Mach Punch may destroy it before our normal-priority move.
 if(sleeping(d)||a.clairvoyant)return false;
 if(order==='faster'&&d.id!=='sherry')return false;
 if(order==='unknown')return true; // Scout only while already protected.
 return moves(d).some(m=>!m.sucker&&!m.soundMove&&(order!=='faster'||(m.priority??0)>0)&&damage(d,a,m,100,true,false,s)*hitLimit(s,m)>=a.subHp);
}
function needsRecovery(s,a,d,sub){
 return !!sub&&!a.subHp&&a.item==='leftovers'&&a.hp<a.maxHp&&a.hp<=subCost(a)+priorityDanger(s,a,d);
}
// The second, third, fourth ... replacement attempts increasingly use
// Clairvoyance, while avoiding a consecutive protection failure whenever
// a safe substitute is available. The first attempt is always Substitute.
const guardShare=attempts=>[0,.4,.6,.75,.85][Math.min(4,Math.max(0,attempts??0))];
// A boosted Coco can spend a free Clairvoyance turn without a doll if
// even a switch cannot bring in a faster opponent. Check every public
// selection hypothesis, not the actual unrevealed three.
function coversSwitchSpeed(a,hypotheses){
 return a.stages[5]>0&&hypotheses.every(h=>legalActions(h,0).filter(x=>x.kind==='switch').every(x=>guaranteedFaster(h,a,h.teams[0][x.index])));
}
// A mirror should end before the rival finishes stacking Moody. Mark first,
// stop further setup with Taunt if we cannot one-shot, then press while the
// rival is taunted. The earlier 70% threshold is a fallback if Taunt is gone.
const defensiveFoe=d=>['noa','anan','coco'].includes(d.id);
const bodyDamage=(s,a,d,attack)=>attack&&(!d.subHp||d.clairvoyant)?damage(a,d,a.moves[attack.index],85,false,false,s):0;
const sherryReady=(s,a,d,attack)=>!!attack&&(!d.subHp||d.clairvoyant)&&(damage(a,d,a.moves[attack.index],92,false,false,s)+damage(a,d,a.moves[attack.index],93,false,false,s))/2>=d.maxHp*.7;
const worthwhilePressure=(s,a,d,attack)=>{const hit=bodyDamage(s,a,d,attack);return !defensiveFoe(d)&&hit>0&&(d.id==='reia'||(d.id==='sherry'?sherryReady(s,a,d,attack):hit>=Math.ceil(d.maxHp*.3))||d.hp<d.maxHp&&hit>=d.hp);};
function mirrorKO(s,a,d,attack){return d.hp<d.maxHp&&!!attack&&bodyDamage(s,a,d,attack)>=d.hp;}
function mirrorPressure(s,a,d,attack,fast,taunt){
 if(d.id!=='coco'||!d.clairvoyant||!attack||!fast||['sleep','freeze'].includes(a.status)||a.confusion)return false;
 return mirrorKO(s,a,d,attack)||d.taunted>0||!taunt&&damage(a,d,a.moves[attack.index],85,false,false,s)>=Math.ceil(d.maxHp*.7);
}
// A reliable knockout of the current foe is useful even if other opponents
// remain. The Anan-switch PP trap must never veto a reliable knockout
// of the active foe. Still check hits that could prevent Coco from acting.
function cocoImmediateKO(s,hypotheses,actions){
 const a=active(s,1),d=active(s,0),attack=usable(a,actions,'storedPower');
 if(a.id!=='coco'||!attack||d.hp>=d.maxHp||['sleep','freeze'].includes(a.status)||a.confusion||d.subHp&&!d.clairvoyant||!guaranteedKO(s,a,d,a.moves[attack.index]))return null;
 if(sleeping(d))return attack;
 const fast=publicSpeedOrder(s,1)==='faster';
 const early=moves(d).filter(m=>(m.priority??0)>0||!fast&&(m.priority??0)===0);
 for(const m of early){
  if(a.subHp&&!a.clairvoyant&&!m.soundMove&&hitLimit(s,m)<=1)continue;
  if(m.ohko||damage(d,a,m,100,(d.critRank??0)+(m.critStage??0)>=3,false,s)*hitLimit(s,m)>=a.hp)return null;
 }
 return attack;
}
// Dedicated mirror policy: enter directly even when the opponent could
// attack, then alternate a fresh Clairvoyance with Taunt or Power Trip.
// A confirmed KO still takes precedence over additional setup.
export function coreMirrorPlan(s,actions,recommendations=false){
 if(!isCocoCoreTeam(s.teams[1]))return null;
 const a=active(s,1),d=active(s,0);if(d.id!=='coco'||!d.hp)return null;
 const pick=(x,reason)=>x?(recommendations?[{...x,detail:{method:'corePlan',reason,probability:1}}]:x):null;
 if(a.id==='anan'&&sleeping(d)){
  const entry=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='coco'&&s.teams[1][x.index].hp>subCost(s.teams[1][x.index])&&healthy(s.teams[1][x.index])&&s.teams[1][x.index].moves.some((m,i)=>m.substitute&&canUseMove(s.teams[1][x.index],i)));
  if(entry)return pick(entry,'ananSleep');
 }
 if(isAntiCocoNanoka(a)){
  const silver=actions.find(x=>x.kind==='move'&&a.moves[x.index]?.multiHit==='silver'),dance=usable(a,actions,'swordsDance');
  if(!silver)return null;
  if(!dance||a.stages[1]>=6)return pick(silver,'nanokaSilver');
  const foeGuard=d.moves.some((m,i)=>m.clairvoyance&&canUseMove(d,i))&&guardReady(s,d)&&!['sleep','freeze'].includes(d.status)&&!d.confusion;
  if(foeGuard)return pick(dance,'nanokaDanceGuard');
  // Max ordinary roll per shot, no overflow from the broken doll. Count
  // every remaining bullet, rather than treating six hits as one hit.
  const hit=damage(a,d,a.moves[silver.index],100,false,false,s),blocked=d.subHp&&!d.clairvoyant?Math.ceil(d.subHp/Math.max(1,hit)):0;
  let hp=d.hp,berry=d.item==='sitrus';for(let i=blocked;i<6&&hp>0;i++){hp-=hit;if(hp>0&&berry&&hp<=d.maxHp/2){hp+=Math.floor(d.maxHp/4);berry=false;}}
  return hp<=0?pick(silver,'nanokaSilver'):pick(dance,'nanokaDance');
 }
 if(a.id!=='coco'){
  const nano=actions.find(x=>x.kind==='switch'&&isAntiCocoNanoka(s.teams[1][x.index])&&s.teams[1][x.index].hp>0);if(nano)return pick(nano,'nanokaCocoBack');
  return pick(actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='coco'&&s.teams[1][x.index].hp>0),'mirrorSwitch');
 }
 const finish=cocoImmediateKO(s,[],actions);if(finish)return pick(finish,'cocoKO');
 const guard=usable(a,actions,'clairvoyance'),attack=usable(a,actions,'storedPower');
 const canAct=!['sleep','freeze'].includes(a.status)&&!a.confusion;
 if(attack&&a.lastClairvoyanceBlockedTurn===s.turn-1&&a.moves[a.lastMove]?.storedPower)return pick(attack,'mirrorRetry');
 if(canAct&&guard&&guardReady(s,a)&&!a.moves[a.lastMove]?.clairvoyance)return pick(guard,d.clairvoyant?'mirrorGuard':'mirrorMark');
 if(attack)return pick(attack,'mirrorPress');
 if(guard&&guardReady(s,a))return pick(guard,'mirrorGuard');
 return null;
}
export function corePriorityPlan(s,hypotheses,actions,recommendations=false){
 const a=active(s,1),d=active(s,0);if(a.id!=='coco'||!a.hp||!d.hp||!isCocoCoreTeam(s.teams[1]))return null;
 const pick=(x,reason)=>x?(recommendations?[{...x,detail:{method:'corePlan',reason,probability:1}}]:x):null;
 const attack=usable(a,actions,'storedPower');
 const canAct=!['sleep','freeze'].includes(a.status)&&!a.confusion,fast=publicSpeedOrder(s,1)==='faster';
 if(d.id==='sherry'&&!cocoImmediateKO(s,hypotheses,actions)){
  const back=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='anan'&&viableBack(s,x));if(back)return pick(back,'sherryBack');
 }
 if(!canAct||!attack)return null;
 const hit=bodyDamage(s,a,d,attack);
 if(d.id==='nanoka'){
  const boosts=a.stages.slice(1).reduce((sum,v)=>sum+Math.max(0,v),0)+Math.max(0,a.evasionStage??0)+Math.max(0,a.accuracyStage??0);
  if((hit>=d.maxHp*.25||boosts>=4&&hit>=d.maxHp*.15)&&(fast||a.hp>earlyHit(s,d,a)))return pick(attack,'nanokaPressure');
 }

 return null;
}
export function coreCocoActions(s,hypotheses,actions){
 if(active(s,1).id!=='coco'||!active(s,1).hp||!isCocoCoreTeam(s.teams[1]))return actions;
 const mirrorChoice=coreMirrorPlan(s,actions);if(mirrorChoice)return [mirrorChoice];
 const priorityChoice=corePriorityPlan(s,hypotheses,actions);if(priorityChoice)return [priorityChoice];
 const finish=cocoImmediateKO(s,hypotheses,actions);if(finish)return [finish];
 const a=active(s,1),d=active(s,0),c=cocoConditions(s,actions),allowed=c.stay?actions.filter(x=>x.kind==='move'):c.backs;
 if(!allowed.length||!c.stay)return allowed.length?allowed:actions;
 const guard=usable(a,allowed,'clairvoyance'),sub=usable(a,allowed,'substitute'),attack=usable(a,allowed,'storedPower'),taunt=usable(a,allowed,'taunt'),risk=ananRisk(s,hypotheses,a);
 const mirror=d.id==='coco',needsMark=mirror&&!d.clairvoyant,press=mirrorPressure(s,a,d,attack,c.fast,taunt);
 // Prefer useful direct pressure over Taunt against attackers, but keep
 // Taunt available to deny recovery/setup and during the Anan PP trap.
 const preferAttack=worthwhilePressure(s,a,d,attack),sherry=d.id==='sherry';
 const sherryWait=sherry&&(!sherryReady(s,a,d,attack)||!risk.breakable)&&a.subHp>0&&!a.clairvoyant;
 const sherryHeal=sherry&&(!sub||a.hp<=subCost(a)||a.clairvoyant)&&guardReady(s,a);
 let filtered=allowed.filter(x=>!(x===guard&&a.evasionStage>=6&&!needsMark&&!needsRecovery(s,a,d,sub)&&!sherryHeal)&&!(x===sub&&(!sherryWait&&!canReplaceSub(s,a,d,c.order)||a.hp<=subCost(a)||mirror))&&!(x===taunt&&(sherry||d.taunted>0||preferAttack||!mirror&&!a.subHp)));
 // Never use Taunt as a waiting move against Sherry. Even if the doll is
 // still intact, choose Substitute to cover a possible Mach Punch.
 if(d.id==='sherry'&&!sherryReady(s,a,d,attack)&&filtered.some(x=>x!==attack))filtered=filtered.filter(x=>x!==attack);
 // Never spend Power Trip on an Anan-switch loop when we can instead
 // accumulate boosts. Actual match lethal and exhausted alternatives are
 // exceptions, so the policy cannot deadlock at zero useful PP.
 const waitingMirror=mirror&&!press&&(needsMark&&guard||d.clairvoyant&&!d.taunted&&taunt&&!mirrorKO(s,a,d,attack)||c.fast&&d.clairvoyant);
 if(!press&&!preferAttack&&(waitingMirror||risk.present&&!risk.breakable)&&!matchLethal(s,hypotheses,allowed)&&filtered.some(x=>x!==attack))filtered=filtered.filter(x=>x!==attack);
 if(filtered.length)return filtered;
 if(d.id==='sherry'){const alternatives=actions.filter(x=>x.kind!=='move'||!a.moves[x.index]?.taunt);if(alternatives.length)return alternatives;}
 return allowed;
}
// High-level plan only. Uncertain or unsafe cases fall back to the normal
// mixed search, and proven wins are checked by the caller before this rule.
export function corePlan(s,hypotheses,actions,recommendations=false,rng=Math.random){
 if(isWallCoreTeam(s.teams[1]))return wallCorePlan(s,hypotheses,actions,recommendations,rng);
 if(!isCocoCoreTeam(s.teams[1])||!hypotheses.length)return null;
 const a=active(s,1),d=active(s,0);if(!a.hp||!d.hp)return null;
 const mirrorChoice=coreMirrorPlan(s,actions,recommendations);if(mirrorChoice)return mirrorChoice;
 const priorityChoice=corePriorityPlan(s,hypotheses,actions,recommendations);if(priorityChoice)return priorityChoice;
 const vestNoa=a.id==='noa'&&a.moves.some(m=>m.burnChance)&&a.moves.some(m=>m.liquidControl)&&!a.moves.some(m=>m.yawn);
 const coco=s.teams[1].find(c=>c.id==='coco'),canCoco=coco?.hp>Math.floor(coco?.maxHp/4)&&coco.moves.some((m,i)=>m.substitute&&canUseMove(coco,i))&&healthy(coco);
 // Match lethal is not the same as taking one opposing Pokemon down.
 if(matchLethal(s,hypotheses,actions)&&!vestNoa&&!(a.id==='coco'&&d.id==='coco')&&!(a.id==='anan'&&d.id==='meruru'&&receiver(s,actions,'nanoka')))return null;
 const pick=(action,reason)=>action?(recommendations?[{...action,detail:{method:'corePlan',reason,probability:1}}]:action):null;
 const mix=(a,b,p,reasonA,reasonB)=>recommendations?[{...a,detail:{method:'corePlan',reason:reasonA,probability:1-p}},{...b,detail:{method:'corePlan',reason:reasonB,probability:p}}].sort((a,b)=>b.detail.probability-a.detail.probability):rng()<p?b:a;
 if(a.id==='coco'){
  const finish=cocoImmediateKO(s,hypotheses,actions);if(finish)return pick(finish,'cocoKO');
  const guard=usable(a,actions,'clairvoyance'),sub=usable(a,actions,'substitute'),attack=usable(a,actions,'storedPower'),taunt=usable(a,actions,'taunt');
  const conditions=cocoConditions(s,legalActions(s,1)),{fast,order,ready,backs,stay,tankSub,sleepSetup}=conditions,cost=Math.floor(a.maxHp/4),bypass=a.clairvoyant||moves(d).some(m=>m.soundMove);
  const capped=a.evasionStage>=6,risk=ananRisk(s,hypotheses,a),canAct=!['sleep','freeze'].includes(a.status)&&!a.confusion;
  if(!stay){const allowed=backs.filter(x=>actions.some(y=>y.kind===x.kind&&y.index===x.index));const back=(d.id==='meruru'?allowed.find(x=>s.teams[1][x.index].id==='nanoka'):null)??bestBack(s,allowed)??allowed[0];return pick(back,d.id==='meruru'?'meruruBack':'back');}
  if(d.id==='coco'&&!d.clairvoyant&&guard&&ready)return pick(guard,'mirrorMark');
  if(mirrorPressure(s,a,d,attack,fast,taunt))return pick(attack,'mirrorPress');
  if(d.id==='coco'&&canAct&&taunt&&!d.taunted&&(!d.clairvoyant||!mirrorKO(s,a,d,usable(a,legalActions(s,1),'storedPower'))))return pick(taunt,'mirrorTaunt');
  if(d.id==='sherry'&&canAct&&fast){
   const enough=!!attack&&sherryReady(s,a,d,attack)&&risk.breakable;
   const safeSub=sub&&!bypass&&a.hp>cost+(a.subHp?0:priorityDanger(s,a,d));
   if(a.subHp&&enough&&!a.clairvoyant)return pick(attack,risk.present?'ananBreak':'sherryAttack');
   if(!capped&&guard&&ready&&!d.clairvoyant){
    if(!a.subHp&&safeSub&&!a.substituteAttempts&&a.hp>=a.maxHp*.8&&!coversSwitchSpeed(a,hypotheses))return mix(sub,guard,.5,'mixedSub','sherryGuard');
    return pick(guard,'sherryGuard');
   }
   if(!capped&&!a.subHp&&a.hp<a.maxHp*.8&&guard&&ready)return pick(guard,'sherryGuard');
   if(a.subHp&&!capped&&guard&&ready)return pick(guard,'subGuard');
   if(safeSub&&(!enough||canReplaceSub(s,a,d,order)))return pick(sub,a.subHp?'sherryReplace':'fastSub');
   if(!enough&&guard&&ready)return pick(guard,'healGuard');
  }
  // Outside the mirror, secure a Substitute before spending a turn on Taunt.
  if(d.id!=='coco'&&defensiveFoe(d)&&a.subHp&&canAct&&taunt&&!d.taunted&&!sleeping(d)&&(fast||a.hp>worst(s,d,a)||!bypass))return pick(taunt,'cocoTaunt');
  if(canAct&&capped&&a.subHp&&attack&&(risk.breakable||worthwhilePressure(s,a,d,attack)))return pick(attack,risk.present&&risk.breakable?'ananBreak':'sweep');
  if(canAct&&capped&&guard&&ready&&needsRecovery(s,a,d,usable(a,legalActions(s,1),'substitute')))return pick(guard,'healGuard');
  if(canAct&&a.subHp&&!capped&&guard&&ready)return pick(guard,'subGuard');
  if(!a.subHp&&sleepSetup&&sub)return pick(sub,'sleepSub');
  if(canAct&&a.subHp&&sub&&a.hp>cost&&!bypass&&canReplaceSub(s,a,d,order))return pick(sub,order==='unknown'?'scoutSub':'replaceSub');
  // When no reserve can take the matchup, alternate Clairvoyance with
  // Substitute and hope the opponent misses. Avoid consecutive protection.
  if(canAct&&!fast&&!a.subHp&&!backs.length&&sub&&!bypass&&a.hp>cost&&a.moves[a.lastMove]?.clairvoyance)return pick(sub,'lastResortSub');
  if(d.id==='sherry'&&a.hp<a.maxHp*.8&&guard&&ready&&a.evasionStage<6)return pick(guard,'sherryGuard');
  if(!capped&&!a.subHp&&!fast&&ready&&guard)return pick(guard,'speedProbe');
  if(!capped&&!a.subHp&&fast&&ready&&guard&&coversSwitchSpeed(a,hypotheses))return pick(guard,'boostedGuard');
  // Known faster: use the normal mixed replacement policy when exposed.
  if(!a.subHp&&fast&&sub&&!bypass&&!['sleep','freeze'].includes(a.status)&&!a.confusion){
   const priority=moves(d).filter(m=>(m.priority??0)>0&&!m.sucker),danger=worst(s,d,a,priority);
   if(a.hp>cost+danger){const p=!capped&&ready&&guard?guardShare(a.substituteAttempts):0;return p>0?mix(sub,guard,p,'mixedSub','mixedGuard'):pick(sub,'fastSub');}
   if(!capped&&ready&&guard)return pick(guard,'speedProbe');
  }
  if(!a.subHp&&tankSub&&sub&&!bypass)return pick(sub,'tankSub');
  if(d.id!=='sherry'&&canAct&&capped&&a.subHp&&risk.present&&!risk.breakable&&taunt)return pick(taunt,'ananWait');
  if(!capped&&!fast&&!a.subHp&&!backs.length&&guard&&canAct)return pick(guard,'lastResort');
  // The established protection/substitute plan still takes precedence.
  // If the remaining decision is pressure versus Taunt, prefer damage.
  if(canAct&&attack&&!defensiveFoe(d)&&(risk.breakable||worthwhilePressure(s,a,d,attack))&&bodyDamage(s,a,d,attack)>0&&(fast||a.hp>earlyHit(s,d,a)||a.subHp&&!bypass))return pick(attack,'cocoPressure');
  return null;
 }
 if(a.id==='anan'&&a.moves.some(m=>m.yawn)){
  const toxic=usable(a,actions,'toxic'),yawn=usable(a,actions,'yawn'),heal=usable(a,actions,'recover'),puppet=usable(a,actions,'puppet');
  const threat=Math.max(worst(s,d,a),...moves(d).filter(m=>m.latePower&&!faster(s,d,a)).map(m=>damage(d,a,m,100,false,true,s)*hitLimit(s,m))),early=earlyHit(s,d,a),canAct=!['sleep','freeze'].includes(a.status)&&!a.confusion,canHeal=canAct&&heal&&a.hp>early;
  const healWorth=canHeal&&(a.hp<a.maxHp||early>0)&&(a.maxHp-a.hp+early>=Math.floor(a.maxHp/2)||a.hp<=2*threat);
  const hasNanoka=s.teams[1].some(c=>c.id==='nanoka');
  const iceBack=hasNanoka&&d.id==='meruru'&&receiver(s,actions,'nanoka');
  const back=wallSwitch(s,actions,hasNanoka?'nanoka':'noa');
  if(iceBack)return pick(iceBack,'meruruBack');
  if(canCoco&&sleeping(d)){const entry=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='coco');if(entry)return pick(entry,'ananSleep');}
  if(canAct&&puppet&&a.hp>early&&(!d.subHp||d.clairvoyant)&&guaranteedKO(s,a,d,a.moves[puppet.index]))return pick(puppet,'ananKO');
  if(d.id==='anan'&&sleeping(d)){const entry=sleepingAnanBack(s,actions,d);if(entry)return pick(entry,'wallBack');}
  if(back&&(!canHeal||threat>a.maxHp*.5||a.hp<=early))return pick(back,'wallBack');
  if(!canAct)return null;
  if(d.status==='toxic'&&d.ability!=='ちゆのまほう'){
   const tick=Math.floor(d.maxHp*Math.min(15,(d.toxicCounter??0)+1)/16);
   if(healWorth&&threat<a.maxHp/2)return pick(heal,'ananHeal');
   if(canCoco&&puppet&&a.hp>a.maxHp*.8&&threat<a.maxHp*.25&&a.hp>early&&d.hp>tick)return pick(puppet,'ananPuppet');
   if(healWorth)return pick(heal,'ananHeal');
   if(puppet&&a.hp>early)return pick(puppet,'ananPuppet');
   return null;
  }
  if(coco?.hp>0&&yawn&&yawnable(d)&&!d.drowsy&&a.hp>early&&threat>=a.maxHp/2)return pick(yawn,'ananYawn');
  if(healWorth&&a.hp<a.maxHp&&a.hp<=Math.max(early+1,threat*1.45))return pick(heal,'ananHeal');
  if(toxic&&poisonable(d)&&a.hp>early)return pick(toxic,'ananToxic');
  if(d.subHp&&!d.clairvoyant)return pick(puppet,'ananPuppet');
  if(d.id==='anan'&&a.hp>early){
   const switches=hypotheses.flatMap(h=>legalActions(h,0).filter(x=>x.kind==='switch').map(x=>h.teams[0][x.index]));
   const poisonSwitch=toxic&&switches.some(poisonable);
   if(coco?.hp>0&&yawn&&yawnable(d)&&!d.drowsy&&canCoco)return pick(yawn,'ananYawn');
   if(poisonSwitch)return pick(toxic,'ananPoisonSwitch');
  }
  if(coco?.hp<=0){
   // With the setup ace gone, win through poison, recovery and direct damage.
   if(healWorth)return pick(heal,'ananHeal');
   if(puppet&&a.hp>early)return pick(puppet,'ananPuppet');
   if(back)return pick(back,'wallBack');
  }
  if(coco?.hp>0&&yawn&&yawnable(d)&&a.hp>early){
   if(!d.drowsy)return pick(yawn,'ananYawn');
   const switches=hypotheses.flatMap(h=>legalActions(h,0).filter(x=>x.kind==='switch').map(x=>h.teams[0][x.index]));
   if(switches.length){if(toxic&&switches.some(c=>poisonable(c)))return mix(yawn,toxic,1/3,'ananYawn','ananPoisonSwitch');return pick(yawn,'ananYawn');}
   if(healWorth)return pick(heal,'ananHeal');
  }
  if(healWorth)return pick(heal,'ananHeal');
  if(puppet&&a.hp>early)return pick(puppet,'ananPuppet');
  return back?pick(back,'wallBack'):null;
 }
 if(a.id==='nanoka'&&s.teams[1].some(c=>['anan','noa'].includes(c.id))){
  if(['sleep','freeze'].includes(a.status)||a.confusion)return null;
  const attacks=actions.filter(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].category!=='status');
  const priorityKO=needsPriority(s,a,d)&&attacks.find(x=>(a.moves[x.index].priority??0)>0&&(!d.subHp||d.clairvoyant)&&guaranteedKO(s,a,d,a.moves[x.index]));
  if(priorityKO)return pick(priorityKO,'nanokaKO');
  if(d.id==='meruru'){const iron=attacks.find(x=>a.moves[x.index].name==='アイアンヘッド'),silver=attacks.find(x=>a.moves[x.index].multiHit==='silver'&&a.item==='dice');if(silver||iron)return pick(silver??iron,'nanokaIce');}
  if(canCoco&&sleeping(d)){const entry=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='coco');if(entry)return pick(entry,'ananSleep');}
  const win=winningAttack(s,a,d,attacks);if(win)return pick(win,'nanokaWin');
  const anan=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='anan'&&viableBack(s,x));
  if(anan){const c=s.teams[1][anan.index];if(worst(s,entryFoe(d,c),c)<=c.maxHp*.5)return pick(anan,'nanokaSave');}
  const back=wallSwitch(s,actions,'anan');if(back)return pick(back,'wallBack');
  // When Meruru is in the preview the selected trio has Noa, not Anan.
  // Preserve the anti-Meruru attacker through the remaining safe receiver.
  const noa=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id==='noa'&&viableBack(s,x));
  if(noa){const c=s.teams[1][noa.index];if(worst(s,d,c)<=c.maxHp*.5)return pick(noa,'nanokaSaveNoa');}
  const waterBack=wallSwitch(s,actions,'noa');if(waterBack)return pick(waterBack,'wallBack');
  // If staying is fatal, a receiver surviving the entry hit is still better
  // than losing Nanoka, even if two consecutive maximum rolls are unsafe.
  if(worst(s,d,a)>=a.hp){const emergency=receiver(s,actions,'anan')??receiver(s,actions,'noa');if(emergency)return pick(emergency,s.teams[1][emergency.index].id==='anan'?'nanokaSave':'nanokaSaveNoa');}
 }
 if(a.id!=='noa'||a.status==='sleep'||a.status==='freeze'||a.confusion>0)return null;
 const yawn=usable(a,actions,'yawn'),pivot=usable(a,actions,'pivot'),protect=usable(a,actions,'protect'),liquid=usable(a,actions,'liquidControl');
 const scald=usable(a,actions,'burnChance');
 // Assault Vest Noa: spread burns first, exploit any existing major status,
 // and avoid resisted Scald against Water/Grass. Switch to a true receiver
 // if the damage race is dangerous; save Nanoka for Meruru.
 if(vestNoa){
  const waterGrass=d.types.some(t=>t==='water'||t==='grass'),water=(d.status||waterGrass?liquid??scald:scald??liquid),fairy=actions.find(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].type==='fairy'&&a.moves[x.index].category!=='status');
  const hit=x=>x?damage(a,d,a.moves[x.index],85,false,false,s):0;
  const preferred=hit(fairy)>hit(water)?fairy:water??fairy;
  const attacks=actions.filter(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].category!=='status'&&x!==pivot);
  const kills=attacks.filter(x=>a.hp>earlyHit(s,d,a)&&(!d.subHp||d.clairvoyant||a.moves[x.index].soundMove)&&guaranteedKO(s,a,d,a.moves[x.index]));
  const finish=kills.find(x=>x===preferred)??kills.sort((x,y)=>hit(y)-hit(x))[0];
  if(d.id==='meruru'){const ice=receiver(s,actions,'nanoka');if(ice)return pick(ice,'meruruBack');}
  if(finish)return pick(finish,'noaAttack');
  // Flip Turn is an escape from Reia's trapping ability, not a routine
  // pivot. If ordinary attacks win the matchup, stay even while trapped.
  if(d.id==='reia'&&d.ability==='しせんゆうどう'&&pivot&&s.teams[1].some(c=>c!==a&&c.hp>0)&&!winningAttack(s,a,d,attacks,4))return pick(pivot,'noaEscape');
  const back=wallSwitch(s,actions,'anan')??wallSwitch(s,actions,'nanoka');if(back)return pick(back,'wallBack');
  if(preferred&&hit(preferred)>0)return pick(preferred,preferred===fairy?'noaFairy':d.status?'noaStatus':waterGrass?'noaWaterGrass':'noaScald');
  const fallback=attacks.sort((x,y)=>hit(y)-hit(x))[0];
  return pick(fallback??pivot,'noaAttack');
 }
 const anan=s.teams[1].some(c=>c.id==='anan');
 if(anan){
  if(canCoco&&sleeping(d)&&pivot)return pick(pivot,'sleepPivot');
  const back=wallSwitch(s,actions,'anan');if(back)return pick(back,'wallBack');
  if(liquid&&a.hp>earlyHit(s,d,a)&&(!d.subHp||d.clairvoyant)&&guaranteedKO(s,a,d,a.moves[liquid.index]))return pick(liquid,'noaAttack');
  if(!canCoco||d.status||d.ability==='ちゆのまほう')return pick(liquid,'noaAttack');
 }
 if(!canCoco)return null;
 if(d.id==='meruru'||d.ability==='ちゆのまほう')return pick(receiver(s,actions,'nanoka'),'meruruBack');
 // Prevent futile Yawn into a substitute or an existing major status.
 if(sleeping(d)&&pivot)return pick(pivot,'sleepPivot');
 if(d.subHp)return pick(liquid,'breakSub');
 if(d.status)return null;
 if(d.drowsy>0){
  // Until all three selections are public, keep pressuring every switch
  // with Yawn. Do not read the actual unshown reserves to choose a pivot.
  const switches=hypotheses.flatMap(h=>legalActions(h,0).filter(x=>x.kind==='switch').map(x=>h.teams[0][x.index]));
  const allSeen=s.teams[0].filter((c,i)=>c.seen||i===s.active[0]).length===3;
  if(switches.length){
   const slowSwitch=allSeen&&switches.some(c=>c.id!=='meruru'&&guaranteedFaster(s,coco,c));
   if(yawn&&pivot&&slowSwitch)return mix(yawn,pivot,1/3,'yawnSwitch','lurePivot');
   if(yawn)return pick(yawn,'yawnSwitch');
   // If Yawn is out of PP, a slow pivot may still create useful entry.
   if(pivot&&slowSwitch)return pick(pivot,'lurePivot');
   return null;
  }
  // With no switch available, Protect guarantees the sleep countdown
  // without wasting a second Yawn on the already-drowsy target.
  if(protect&&guardReady(s,a))return pick(protect,'waitSleep');
  if(pivot&&a.hp>worst(s,d,a))return pick(pivot,'drowsyPivot');
  return null;
 }
 if(!yawn)return null;
 const early=moves(d).filter(m=>!m.sucker&&((m.priority??0)>0||(m.priority??0)===0&&!faster(s,a,d)));
 if(a.hp<=worst(s,d,a,early)){const back=receiver(s,actions,anan?'anan':'nanoka');return pick(back,'back');}
 return pick(yawn,'yawn');
}
// Unrevealed Scarf is a possibility, not knowledge of the actual item.
function scarfPivotDanger(s,a,d){
 if(d.revealedItem||s.trickRoom)return 0;
 const stats=[...d.stats];stats[5]=Math.floor((d.base[5]+52)*1.1);
 if(rankedStat({...d,stats,item:'scarf'},5)<rankedStat(a,5))return 0;
 const pool=learnableMoves(roster.find(c=>c.id===d.id)??d).filter(m=>m.category!=='status'&&!m.sucker);
 return Math.max(0,...pool.map(m=>{const i=m.category==='physical'?1:3,attackStats=[...stats];attackStats[i]=Math.floor((d.base[i]+52)*1.1);return damage({...d,stats:attackStats,item:'scarf'},a,m,100,(d.critRank??0)+(m.critStage??0)>=3,!!m.latePower,s)*hitLimit(s,m)}));
}
function wallCorePlan(s,hypotheses,actions,recommendations,rng){
 const a=active(s,1),d=active(s,0);if(!a.hp||!d.hp||['sleep','freeze'].includes(a.status)||a.confusion)return null;
 const pick=(x,reason)=>x?(recommendations?[{...x,detail:{method:'corePlan',reason,probability:1}}]:x):null;
 const mix=(x,y,p,rx,ry)=>recommendations?[{...x,detail:{method:'corePlan',reason:rx,probability:1-p}},{...y,detail:{method:'corePlan',reason:ry,probability:p}}].sort((a,b)=>b.detail.probability-a.detail.probability):rng()<p?y:x;
 const attacks=actions.filter(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].category!=='status');
 const hit=x=>damage(a,d,a.moves[x.index],93,false,false,s);
 const best=attacks.filter(x=>!a.moves[x.index].pivot).sort((x,y)=>hit(y)-hit(x))[0];
 const threat=Math.max(worst(s,d,a),...moves(d).map(m=>damage(d,a,m,100,(d.critRank??0)+(m.critStage??0)>=3,!!m.latePower&&!faster(s,d,a),s)*hitLimit(s,m))),early=earlyHit(s,d,a);
 const scarfDanger=a.id==='nanoka'?scarfPivotDanger(s,a,d):0;
 const pivotEarly=Math.max(early,worst(s,d,a,moves(d).filter(m=>m.sucker)));
 const pivotSafe=a.hp>Math.max(pivotEarly,scarfDanger)&&(!d.subHp||d.clairvoyant)&&(d.evasionStage??0)<=(a.accuracyStage??0)&&d.ability!=='げんし';
 if(a.id==='nanoka'&&d.id==='hanna'){const bullet=attacks.find(x=>a.moves[x.index].name==='しんそく');if(bullet&&(d.hp===d.maxHp&&d.item==='sash'||guaranteedKO(s,a,d,a.moves[bullet.index])))return pick(bullet,'wallAttack');const pivot=usable(a,actions,'pivot');if(pivot&&a.hp>early)return pick(pivot,'wallPivot');}
 if(d.id==='reia'&&a.id!=='noa'&&!isTrapped(s,1)){const entry=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index]?.id==='noa');if(entry)return pick(entry,'wallBack');}
 if(d.id==='miria'){if(a.id==='nanoka'){const shot=attacks.find(x=>a.moves[x.index].multiHit==='silver');if(shot)return pick(shot,'wallAttack');}else{const entry=actions.find(x=>x.kind==='switch'&&s.teams[1][x.index]?.id==='nanoka');if(entry)return pick(entry,'wallBack');}}
 if(d.id==='margo'&&a.id==='nanoka'){const shot=attacks.find(x=>a.moves[x.index].multiHit==='silver'&&guaranteedKO(s,a,d,a.moves[x.index]));if(shot)return pick(shot,'wallKO');const taunt=usable(a,actions,'taunt');if(taunt&&!d.taunted&&faster(s,a,d))return pick(taunt,'wallAttack');}
 if(a.id==='noa'&&d.id==='hanna'){const jet=attacks.find(x=>a.moves[x.index].name==='アクアジェット');if(jet&&guaranteedKO(s,a,d,a.moves[jet.index]))return pick(jet,'wallKO');const liquid=usable(a,actions,'liquidControl');if(liquid&&a.hp>early)return pick(liquid,'wallAttack');}
 const openingRocks=a.id==='nanoka'&&s.turn===1&&!s.stealthRock?.[0]&&a.hp===a.maxHp&&threat<a.maxHp*.6&&hypotheticalReserve(s)&&usable(a,actions,'stealthRock');
 if(openingRocks)return pick(openingRocks,'nanokaRocks');
 if(a.id==='nanoka'&&d.id==='meruru'&&a.hp>early){const rocks=usable(a,actions,'stealthRock'),knock=usable(a,actions,'knockOff');if(rocks&&!s.stealthRock?.[0]&&hypotheticalReserve(s))return pick(rocks,'nanokaRocks');if(knock&&(d.item||!d.revealedItem)&&!d.subHp)return pick(knock,'nanokaKnock');}
 const ko=attacks.find(x=>(!a.moves[x.index].pivot||a.id!=='nanoka'||pivotSafe)&&guaranteedKO(s,a,d,a.moves[x.index])&&(!d.subHp||d.clairvoyant||a.moves[x.index].soundMove)&&a.hp>early);
 if(ko)return pick(ko,'wallKO');
 if(a.id==='noa'){
  const rest=usable(a,actions,'rest'),residual=a.status==='burn'?Math.floor(a.maxHp/16):a.status==='toxic'?Math.floor(a.maxHp*Math.min(15,(a.toxicCounter??0)+1)/16):a.status==='poison'?Math.floor(a.maxHp/8):0;
  const missing=a.maxHp-a.hp+early,willSurvive=a.hp>early&&(a.hp<a.maxHp||early>0);
  if(rest&&willSurvive&&a.item==='chesto'&&(missing>=a.maxHp*.5||a.hp<=2*threat+residual||a.status&&missing>=a.maxHp*.35))return pick(rest,'noaRest');
 }
 const backs=actions.filter(x=>x.kind==='switch'&&viableBack(s,x));
 const back=id=>backs.find(x=>s.teams[1][x.index].id===id);
 const preferred=['meruru','miria'].includes(d.id)?'nanoka':d.id==='coco'?'noa':d.id==='hiro'?'anan':null;
 const escape=usable(a,actions,'pivot');
 const canPivot=a.id==='nanoka'&&escape&&pivotSafe&&hit(escape)>0&&Math.max(pivotEarly,scarfDanger)<a.maxHp*.6;
 if(preferred&&a.id!==preferred&&back(preferred)){if(canPivot&&d.id!=='coco')return pick(escape,'wallPivot');return pick(back(preferred),'wallBack');}
 const safe=backs.map(x=>({x,c:s.teams[1][x.index]})).map(({x,c})=>({x,risk:worst(s,entryFoe(d,c),c)/c.hp})).sort((x,y)=>x.risk-y.risk)[0];
 if(safe&&(threat>=a.hp||threat>=a.maxHp/2)&&safe.risk<threat/a.hp*.75){
  if(canPivot)return pick(escape,'wallPivot');
  return pick(safe.x,'wallBack');
 }
 if(a.id==='anan'){
  const heal=usable(a,actions,'recover'),toxic=usable(a,actions,'toxic'),yawn=usable(a,actions,'yawn'),guard=usable(a,actions,'protect'),ready=guard&&guardReady(s,a);
  if(d.id==='reia'&&isTrapped(s,1)&&heal&&a.hp>early)return pick(heal,'ananHeal');
  if(a.hp>2*threat&&threat<=a.maxHp*.5){if(toxic&&poisonable(d))return pick(toxic,'ananToxic');if(yawn&&!d.status&&!d.drowsy&&!poisonable(d))return pick(yawn,'ananYawn');}
  const healWorth=heal&&a.hp>early&&(a.hp<a.maxHp||early>0)&&(a.maxHp-a.hp+early>=Math.floor(a.maxHp/2)||a.hp<=2*threat);
  const poisonSwitch=toxic&&hypotheses.some(h=>legalActions(h,0).some(x=>x.kind==='switch'&&poisonable(h.teams[0][x.index])));
  if(poisonSwitch&&threat<=a.maxHp*.20&&a.hp>2*threat&&!healWorth&&!poisonable(d))return pick(toxic,'ananPoisonSwitch');
  if(d.status==='toxic'&&d.ability!=='ちゆのまほう'){
   const tick=Math.max(1,Math.floor(d.maxHp*Math.min(15,(d.toxicCounter??0)+1)/16)),passive=['leftovers','blackSludge'].includes(d.item)?Math.floor(d.maxHp/16):0;
   if(ready&&d.hp+passive<=tick&&!d.moves.some((m,i)=>(m.recover||m.rest)&&canUseMove(d,i)))return pick(guard,'ananGuard');
   if(healWorth&&a.hp<=2*threat)return pick(heal,'ananHeal');
   if(ready&&threat>0)return poisonSwitch&&a.hp>2*threat?mix(guard,toxic,.25,'ananGuard','ananPoisonSwitch'):pick(guard,'ananGuard');
   if(healWorth)return pick(heal,'ananHeal');
   if(poisonSwitch&&a.hp>2*threat&&best)return mix(best,toxic,.25,'ananPuppet','ananPoisonSwitch');
   return pick(best,'ananPuppet');
  }
  if(healWorth&&a.hp<=2*threat)return pick(heal,'ananHeal');
  if(toxic&&poisonable(d)&&a.hp>early)return pick(toxic,'ananToxic');
  if(healWorth)return pick(heal,'ananHeal');
  if(poisonSwitch&&a.hp>2*threat&&best)return mix(best,toxic,.25,'ananPuppet','ananPoisonSwitch');
  return pick(best,'ananPuppet');
 }
 if(a.id==='nanoka'){
  const iron=attacks.find(x=>a.moves[x.index].name==='アイアンヘッド'),rocks=usable(a,actions,'stealthRock'),knock=usable(a,actions,'knockOff'),pivot=usable(a,actions,'pivot');
  if(d.id==='meruru'&&iron)return pick(iron,'nanokaIce');
  if(rocks&&!s.stealthRock?.[0]&&a.hp>early&&hypotheticalReserve(s))return pick(rocks,'nanokaRocks');
  if(knock&&(d.item||!d.revealedItem)&&a.hp>early&&!d.subHp)return pick(knock,'nanokaKnock');
  if(canPivot&&safe&&safe.risk<.4&&safe.risk<threat/a.hp*.65)return pick(pivot,'wallPivot');
  if(!pivotSafe&&safe)return pick(safe.x,'wallBack');
  return pick(best??(pivotSafe?pivot:null),'wallAttack');
 }
 if(a.id==='noa'){
  const scald=attacks.find(x=>a.moves[x.index].burnChance),liquid=attacks.find(x=>a.moves[x.index].liquidControl),pivot=attacks.find(x=>a.moves[x.index].pivot);
  if(d.id==='coco'&&scald)return pick(scald,'noaScald');
  if(pivot&&d.id==='reia'&&threat>=a.maxHp/2&&hit(pivot)>0&&a.hp>early&&s.teams[1].some((c,i)=>i!==s.active[1]&&c.hp>0&&viableBack(s,{kind:'switch',index:i})))return pick(pivot,'wallPivot');
  if(!d.status&&scald&&liquid&&!d.types.some(t=>t==='water'||t==='grass')&&hit(scald)>=hit(best)*.75)return pick(scald,'noaScald');
  return pick(best??pivot,'wallAttack');
 }
 return null;
}
const hypotheticalReserve=s=>s.teams[0].some((c,i)=>i!==s.active[0]&&c.hp>0);
