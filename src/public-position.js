// Estimate one playable position using the same information shown to a player.
// Never copy a hidden character/build wholesale. A set is a prior, not a reveal.
import {roster,items} from './data.js';
import {makeTeam,deathCount} from './battle.js';
import {cpuVariants} from './cpu-core.js';

const species=new Map(roster.map(c=>[c.id,c]));
const priors=new Map();
function estimate(id,seen){
 if(!priors.has(id))priors.set(id,[species.get(id),...cpuVariants(id)]);
 const sets=priors.get(id);
 const known=(seen?.revealedMoves??[]).filter(i=>seen.moves[i]);
 const moves=known.map(i=>seen.moves[i]);
 const revealed=seen?.revealedItem??null;
 let best=sets[0],score=-1;
 for(const set of sets){
  const matches=moves.filter(m=>set.moves.some(n=>n.name===m.name)).length;
  const value=matches*2+Number(revealed===set.item);
  if(value>score){best=set;score=value}
 }
 const names=new Set(moves.map(m=>m.name));
 for(const m of best.moves)if(moves.length<4&&!names.has(m.name))moves.push(m);
 // No speculative choice locks. Known, consumed or knocked-off items are
 // public. Anticipate the common sash/dice sets at full strength.
 const item=revealed?(seen.item===revealed?revealed:null):
  ['sash','dice'].includes(best.item)?best.item:null;
 const [c]=makeTeam([id],{[id]:{points:best.points,nature:best.nature,ivs:best.ivs,moves,item}});
 if(!seen)return c;
 c.seen=true;if(seen.revealedAbility){c.ability=seen.ability;c.abilityDescription=seen.abilityDescription;c.gazePending=!!seen.gazePending;c.uncleGuardUsed=!!seen.uncleGuardUsed;}
 c.revealedMoves=known.map((_,i)=>i);
 known.forEach((slot,i)=>{c.pp[i]=seen.pp[slot]});
 const index=slot=>slot===-1?-1:known.includes(slot)?known.indexOf(slot):null;
 c.lastMove=index(seen.lastMove);
 c.encoreMove=index(seen.encoreMove);
 c.disabledMove=index(seen.disabledMove);
 c.airborneMove=seen.airborneMove==null?null:index(seen.airborneMove);
 c.lockedMove=items[item]?.choice?index(seen.lockedMove):null;
 c.initialItem=revealed;
 c.revealedItem=revealed;
 const percent=Math.ceil(seen.hp/seen.maxHp*100);
 c.hp=Math.floor(percent*c.maxHp/100);
 c.subHp=seen.subHp>0?Math.max(1,Math.floor(c.maxHp/4)):0;
 // The status icon is visible, but its randomized expiry is not.
 c.sleepTurns=seen.status==='sleep'?1:0;
 c.confusion=seen.confusion>0?2:0;
 for(const field of visibleFields)if(seen[field]!==undefined)c[field]=seen[field];
 // Skill Swap discloses both abilities. Only copy the original ability after
 // that public exchange, never a hidden starting ability from the build.
 if(seen.revealedAbility&&seen.originalAbility!==undefined){
  c.originalAbility=seen.originalAbility;c.originalAbilityDescription=seen.originalAbilityDescription;
 }
 return c;
}
const visibleFields=['firstTurn','revealedAbility','revivalUsed','fainted','faintCount','itemsSuppressed','status','stages',
 'toxicCounter','freezeBlocks','drowsy','protectStreak','protectTurn','clairvoyanceTurn',
 'lastClairvoyanceBlockedTurn','clairvoyant','substituteAttempts','critRank',
 'accuracyStage','evasionStage','taunted','trappedBy','gazeUntil','encoreTurns',
 'disableTurns','silenced','reflect','lightScreen','perishCount','torment','tormentPending','aquaRing',
 'previousMoveFailed','moveFailedThisTurn'];

export function publicPosition(s,side=1){
 const foe=1-side,team=s.teams[foe],lead=team[s.active[foe]];
 const preview=s.preview?.map(ids=>ids.map(c=>typeof c==='string'?c:c.id))??null;
 const pool=preview?.[foe]??[...species.keys()];
 const reserves=team.filter(c=>c!==lead&&c.seen)
   .sort((a,b)=>pool.indexOf(a.id)-pool.indexOf(b.id));
 const opposing=[lead,...reserves].map(c=>estimate(c.id,c));
 for(const id of pool){
  if(opposing.length>=team.length)break;
  if(!opposing.some(c=>c.id===id)){
   const reserve=estimate(id);
   reserve.reflect=lead.reflect??0;
   reserve.lightScreen=lead.lightScreen??0;
   opposing.push(reserve);
  }
 }
 const teams=[...s.teams],active=[...s.active];
 teams[foe]=opposing;active[foe]=0;
 const p=s.pendingSwitch;
 // Pending actions in a mid-turn pivot contain the opponent's unplayed move.
 // Expose only enough to choose a replacement, never a pending command.
 const pendingSwitch=p?{reason:p.reason,side:p.side,sides:p.sides,next:p.next}:null;
 return structuredClone({teams,active,preview,pendingSwitch,turn:s.turn,winner:s.winner,deathCount:deathCount(s),
  logs:s.logs??[],switchStreak:s.switchStreak??[0,0],stealthRock:s.stealthRock,psychicTerrain:s.psychicTerrain,mistyTerrain:s.mistyTerrain??0,grassyTerrain:s.grassyTerrain??0,electricTerrain:s.electricTerrain??0,stickyWeb:s.stickyWeb??[false,false],spikes:s.spikes??[0,0],toxicSpikes:s.toxicSpikes??[0,0],magicRoom:s.magicRoom??0,
  gravity:s.gravity,trickRoom:s.trickRoom,speedObservation:s.speedObservation,
  speedObservations:s.speedObservations});
}


