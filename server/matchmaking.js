import {rankThresholds} from '../src/ladder.js';
import {OWNER_NICKNAME} from './owner-archive.js';

export const MONSTER_MATCH_SHARE=0.7;
export const AVOIDED_MATCH_CHANCE=0.01;
export const RANK_PREFERENCE_WAIT_MS=12000;

const rankBand=profile=>{
 if(!Number.isFinite(profile?.rating))return null;
 if(profile.rating<rankThresholds[4])return 'monster';
 if(profile.rating<rankThresholds[8])return 'super';
 return 'higher';
};

// Choose once per queue entry. Polling must not reroll the preference or
// extend its deadline. This state remains server-side, outside profile data.
export function queuePreference(player,now,random){
 if(player.code||player.profile?.nickname!==OWNER_NICKNAME)return null;
 return {band:random()<MONSTER_MATCH_SHARE?'monster':'super',expiresAt:now+RANK_PREFERENCE_WAIT_MS,
  allowAvoided:random()<AVOIDED_MATCH_CHANCE};
}

export function findWaitingPair(list,{now,avoids,preferredAvoidWaiter}={}){
 const compatible=(a,b)=>a!==b&&!(!a.code&&avoids?.(a.profile,b.profile));
 const ownerIndex=list.findIndex(p=>p.matchPreference);
 if(ownerIndex>=0){
  const owner=list[ownerIndex],opponents=list.filter(p=>compatible(owner,p));
  const pairWith=opponent=>[ownerIndex,list.indexOf(opponent)].sort((a,b)=>a-b);
  // Preserve the existing priority when the owner and a rejected opponent
  // both wait. Rank preference must never undo that explicit queue policy.
  if(list.some(p=>p!==owner&&!owner.code&&avoids?.(owner.profile,p.profile))){
   const preferred=opponents.find(p=>preferredAvoidWaiter?.(owner,p));
   if(preferred)return pairWith(preferred);
  }
  const preferred=opponents.find(p=>rankBand(p.profile)===owner.matchPreference.band);
  if(preferred)return pairWith(preferred);
 }
 const ready=(p,other)=>!p.matchPreference||now>=p.matchPreference.expiresAt||rankBand(other.profile)===p.matchPreference.band;
 // Other players continue to match immediately, in queue order. When the
 // short preference window expires, any compatible rank can match the owner.
 for(let i=0;i<list.length-1;i++)for(let j=i+1;j<list.length;j++){
  if(compatible(list[i],list[j])&&ready(list[i],list[j])&&ready(list[j],list[i]))return [i,j];
 }
 // A rare exception is sampled only when the owner joins, never while
 // polling, retrying a peer, or falling back after a wait. Even a queue with
 // only these two players stays unmatched when that original draw failed.
 const owner=list[ownerIndex];
 if(owner?.matchPreference.allowAvoided&&now>=owner.matchPreference.expiresAt&&!list.some(p=>compatible(owner,p))){
  const candidates=list.filter(p=>p!==owner&&!owner.code&&avoids?.(owner.profile,p.profile));
  const opponent=candidates.find(p=>rankBand(p.profile)===owner.matchPreference.band)??candidates[0];
  if(opponent)return [ownerIndex,list.indexOf(opponent)].sort((a,b)=>a-b);
 }
 return null;
}
