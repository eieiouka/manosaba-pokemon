import {createHash} from 'node:crypto';
import {OWNER_NICKNAME} from './owner-archive.js';

export const AVOIDED_MATCH_CHANCE=0.1;
export const AVOIDED_MATCH_WAIT_MS=12000;
export const RATING_RETRY_WINDOW_MS=120000;

// Rating position (excluding the owner). No rank-band preference or cliff
// at fifth place; the lower-ranked opponents approach ordinary matchmaking.
export function ratingMatchChance(position){
 if(!Number.isInteger(position)||position<1)return 1;
 return -Math.expm1(-position*(0.04+0.004*position));
}

// One independent opportunity per opponent per two-minute server window.
// The saved seed survives queue leave/rejoin and restarts. A fresh window
// allows another chance even with a small player pool, never a forced match.
export function ratingMatchRoll(seed,opponentIdentity,now){
 const digest=createHash('sha256').update(JSON.stringify([seed,opponentIdentity,Math.floor(now/RATING_RETRY_WINDOW_MS)])).digest('hex');
 return Number.parseInt(digest.slice(0,13),16)/2**52;
}

export function queuePreference(player,random,rememberException,rememberRatingSeed){
 if(player.code||player.profile?.nickname!==OWNER_NICKNAME)return null;
 return {ratingSeed:rememberRatingSeed(player.profile,random),
  allowAvoided:rememberException(player.profile,()=>random()<AVOIDED_MATCH_CHANCE)};
}

export function findWaitingPair(list,{now,avoids,preferredAvoidWaiter,ratingPositions,ratingIdentity,ownerPriorities}={}){
 const ownerIndex=list.findIndex(p=>p.matchPreference);
 const owner=list[ownerIndex];
 const manuallyAvoided=(a,b)=>!a.code&&!b.code&&!!avoids?.(a.profile,b.profile);
 const ratingAllowed=opponent=>{
  const position=ratingPositions?.get(opponent.profile);
  if(position==null)return true; // Unranked profiles are ordinary opponents.
  const identity=ratingIdentity?.(opponent.profile);
  return !!identity&&ratingMatchRoll(owner.matchPreference.ratingSeed,identity,now)<ratingMatchChance(position);
 };
 // Both players' choices are hard limits, including delayed matches.
 const accepts=(a,b)=>!a.lowerOnly||b.profile?.rating<a.profile?.rating;
 const compatible=(a,b)=>a!==b&&(a.code||b.code||accepts(a,b)&&accepts(b,a));
 const normal=(a,b)=>compatible(a,b)&&!manuallyAvoided(a,b)&&
  (!owner||a!==owner&&b!==owner||ratingAllowed(a===owner?b:a));

 if(owner){
  const opponents=list.filter(p=>normal(owner,p));
  // Prefer a qualified matchup only after passing both existing gates.
  // Ties retain waiting order; no additional delay is imposed on normal pairs.
  const preferredByPerformance=opponents.filter(p=>(ownerPriorities?.get(p)??0)>0)
   .sort((a,b)=>ownerPriorities.get(b)-ownerPriorities.get(a))[0];
  if(preferredByPerformance)return [ownerIndex,list.indexOf(preferredByPerformance)].sort((a,b)=>a-b);
  // Retain the prior explicit rejection policy: when a rejected participant
  // is waiting, prefer the compatible owner matchup over that participant.
  if(list.some(p=>p!==owner&&manuallyAvoided(owner,p))){
   const preferred=opponents.find(p=>preferredAvoidWaiter?.(owner,p));
   if(preferred)return [ownerIndex,list.indexOf(preferred)].sort((a,b)=>a-b);
  }
 }
 // FIFO among compatible players.
 for(let i=0;i<list.length-1;i++)for(let j=i+1;j<list.length;j++){
  if(normal(list[i],list[j]))return [i,j];
 }

 // Explicitly rejected opponents retain the separately persisted 10% draw
 // and grace interval. They must also pass the current rating opportunity.
 if(owner?.matchPreference.allowAvoided&&now>=owner.matchPreference.expiresAt){
  const candidate=list.find(p=>compatible(owner,p)&&manuallyAvoided(owner,p)&&ratingAllowed(p));
  if(candidate)return [ownerIndex,list.indexOf(candidate)].sort((a,b)=>a-b);
 }
 return null;
}
