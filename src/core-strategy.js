import {isCocoCoreTeam} from './cpu-core.js';
import {rankActions} from './ai.js';
import {canUseMove,damage,rankedStat,hitLimit} from './battle.js';

const active=(s,i)=>s.teams[i][s.active[i]];
const faster=(s,a,d)=>(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1)>0;
const guardReady=(s,a)=>Math.max(a.protectTurn??0,a.clairvoyanceTurn??0)!==s.turn-1||!a.protectStreak;
const moves=c=>c.moves.filter((m,i)=>m.category!=='status'&&canUseMove(c,i));
const worst=(s,d,c,options=moves(d))=>Math.max(0,...options.filter(m=>!m.ohko).map(m=>damage(d,c,m,100,false,false,s)*hitLimit(s,m)));
const usable=(a,actions,key)=>actions.find(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index]?.[key]);
const healthy=a=>!a.status&&!a.confusion&&!a.drowsy;
const sleeping=d=>d.status==='sleep'&&d.sleepTurns>0;
const receiver=(s,actions,id)=>actions.find(x=>x.kind==='switch'&&s.teams[1][x.index].id===id&&s.teams[1][x.index].hp>worst(s,active(s,0),s.teams[1][x.index]));
function bestBack(s,actions){
 const foe=active(s,0),choices=['noa','nanoka'].map(id=>receiver(s,actions,id)).filter(Boolean);
 const risk=x=>{const c=s.teams[1][x.index];return worst(s,foe,c)/c.hp-(c.id==='noa'?.08:0);};
 return choices.sort((a,b)=>risk(a)-risk(b))[0];
}
function likelySwitch(hypotheses){
 return hypotheses.filter(h=>rankActions(h,0)[0]?.action.kind==='switch').length>hypotheses.length/2;
}
// High-level plan only. Uncertain or unsafe cases fall back to the normal
// mixed search, and proven wins are checked by the caller before this rule.
export function corePlan(s,hypotheses,actions,recommendations=false){
 if(!isCocoCoreTeam(s.teams[1])||!hypotheses.length)return null;
 const a=active(s,1),d=active(s,0);if(!a.hp||!d.hp)return null;
 const coco=s.teams[1].find(c=>c.id==='coco'),canCoco=coco?.hp>Math.floor(coco?.maxHp/4)&&coco.moves.some((m,i)=>m.substitute&&canUseMove(coco,i))&&healthy(coco);
 // Match lethal is not the same as taking one opposing Pokemon down.
 if(hypotheses.length===1&&hypotheses[0].teams[0].filter(c=>c.hp>0).length===1&&!d.subHp&&actions.some(x=>x.kind==='move'&&x.index>=0&&a.moves[x.index].category!=='status'&&damage(a,d,a.moves[x.index],85,false,false,s)>=d.hp))return null;
 const pick=(action,reason)=>action?(recommendations?[{...action,detail:{method:'corePlan',reason}}]:action):null;
 if(a.id==='coco'&&healthy(a)){
  const guard=usable(a,actions,'clairvoyance'),sub=usable(a,actions,'substitute');
  const fast=faster(s,a,d),cost=Math.floor(a.maxHp/4),bypass=a.clairvoyant||moves(d).some(m=>m.soundMove);
  if(d.id==='sherry'&&a.hp<a.maxHp*.8&&guard&&guardReady(s,a)&&a.evasionStage<6)return pick(guard,'sherryGuard');
  if(d.id==='meruru'&&!fast&&a.moves[a.lastMove]?.clairvoyance){const back=receiver(s,actions,'nanoka');if(back)return pick(back,'meruruBack');}
  if(!fast&&!a.subHp&&a.moves[a.lastMove]?.clairvoyance){const back=bestBack(s,actions);if(back)return pick(back,'back');}
  // When already behind a substitute, the deeper setup search manages its
  // protection cycle. Never pay HP for an existing substitute.
  if(!a.subHp&&fast&&sub&&!bypass){
   const priority=moves(d).filter(m=>(m.priority??0)>0&&!m.sucker),danger=worst(s,d,a,priority);
   if(a.hp>cost+danger)return pick(sub,'fastSub');
   const back=bestBack(s,actions);if(back)return pick(back,'back');
  }
  return null;
 }
 if(a.id!=='noa'||!canCoco||a.status==='sleep'||a.status==='freeze'||a.confusion>0)return null;
 const yawn=usable(a,actions,'yawn'),pivot=usable(a,actions,'pivot'),protect=usable(a,actions,'protect'),liquid=usable(a,actions,'liquidControl');
 if(d.id==='meruru'||d.ability==='ちゆのまほう')return pick(receiver(s,actions,'nanoka'),'meruruBack');
 // Prevent futile Yawn into a substitute or an existing major status.
 if(sleeping(d)&&pivot)return pick(pivot,'sleepPivot');
 if(d.subHp)return pick(liquid,'breakSub');
 if(d.status)return null;
 if(d.drowsy>0){
  if(yawn&&likelySwitch(hypotheses))return pick(yawn,'yawnSwitch');
  if(protect&&guardReady(s,a))return pick(protect,'waitSleep');
  if(pivot&&a.hp>worst(s,d,a))return pick(pivot,'drowsyPivot');
  return null;
 }
 if(!yawn)return null;
 const early=moves(d).filter(m=>!m.sucker&&((m.priority??0)>0||(m.priority??0)===0&&!faster(s,a,d)));
 if(a.hp<=worst(s,d,a,early)){const back=receiver(s,actions,'nanoka');return pick(back,'back');}
 return pick(yawn,'yawn');
}
