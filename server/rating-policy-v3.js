import {RATING_POLICY_VERSION as PREVIOUS_POLICY_VERSION,winReward as previousWinReward} from './rating-policy.js';

export const RATING_POLICY_VERSION_V3='win-min15-review30-20261213-v3';
export const MIN_WIN_REWARD_V3=15;
export const REVIEW_WINDOW_V3=30;
export const winRewardV3=(a,b)=>Math.max(MIN_WIN_REWARD_V3,previousWinReward(a,b));
const validNumber=Number.isSafeInteger;
const validObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

// Only verified, saved ranked results can be reconstructed. Work oldest to newest
// and apply the current tier floor after EVERY result, not just to the final rating.
export function applyWinRewardReviewV3(db,ratingFloor,now=Date.now()){
 if(db==null)return db;
 if(!validObject(db)||db.version!==1||!validObject(db.players)||
    db.ratingPolicyUpdates!==undefined&&!validObject(db.ratingPolicyUpdates)||
    typeof ratingFloor!=='function'||!validNumber(now)||now<0)
   throw Error('Invalid v3 rating review snapshot');
 const prior=db.ratingPolicyUpdates?.[RATING_POLICY_VERSION_V3];
 if(prior!==undefined){
  if(!validObject(prior)||prior.window!==REVIEW_WINDOW_V3||prior.minWinReward!==MIN_WIN_REWARD_V3)
   throw Error('Invalid v3 rating review receipt');
  return db;
 }
 const next=structuredClone(db);
 const receipt={appliedAt:now,window:REVIEW_WINDOW_V3,minWinReward:MIN_WIN_REWARD_V3,maxLoss:20,
  reviewedPlayers:0,reviewedRows:0,processedPlayers:0,adjustedPlayers:0,adjustedRows:0,
  originalWinsScaled:0,previousWinsRaised:0,refundedLosses:0,protectedLosses:0,
  totalIncrease:0,insufficientHistoryPlayers:0,missingRecentRows:0,skippedProfiles:0,
  skippedReasons:{},unchangedTaggedRows:0};
 for(const [key,player] of Object.entries(db.players)){
  receipt.reviewedPlayers++;
  if(!validObject(player)||!validNumber(player.rating)||!Array.isArray(player.history??[]))
   throw Error('Invalid v3 player');
  const rows=player.history??[];
  const indices=rows.map((row,i)=>row?.mode==='ranked'?i:-1).filter(i=>i>=0).slice(0,REVIEW_WINDOW_V3);
  receipt.reviewedRows+=indices.length;
  if(indices.length<REVIEW_WINDOW_V3)receipt.insufficientHistoryPlayers++;
  if([player.wins,player.losses,player.draws].every(n=>validNumber(n)&&n>=0))
   receipt.missingRecentRows+=Math.max(0,Math.min(REVIEW_WINDOW_V3,player.wins+player.losses+player.draws)-indices.length);
  if(!indices.length)continue;
  const selected=new Set(indices),oldest=indices.at(-1);
  const changes=[];let offset=0,reason=null;
  let processedWins=0,processedLosses=0,blocked=0,adjusted=0,tagged=0;
  for(let i=oldest;i>=0;i--){
   const row=rows[i];
   if(!validObject(row)||!validNumber(row.ratingBefore)||!validNumber(row.ratingAfter)){
    reason='invalid-history-values';break;
   }
   const {ratingBefore:originalBefore,ratingAfter:originalAfter,ratingChange:originalDelta}=row;
   if(row.mode==='ranked'){
    if(!validNumber(originalDelta)||originalDelta!==originalAfter-originalBefore||
       !['win','loss','draw'].includes(row.outcome)||
       row.outcome==='win'&&originalDelta<=0||
       row.outcome==='loss'&&originalDelta>0){
     reason='invalid-ranked-delta';break;
    }
   }else if(!['private','guest'].includes(row.mode)||originalDelta!==null||originalAfter!==originalBefore){
    reason='invalid-unrated-history';break;
   }
   const before=originalBefore+offset;
   if(!validNumber(before)){reason='rating-overflow';break}
   let award=originalDelta;
   const isSelected=selected.has(i),alreadyV3=row.ratingPolicyVersion===RATING_POLICY_VERSION_V3;
   if(isSelected&&!alreadyV3){
    if(row.outcome==='win'){
     award=row.ratingPolicyVersion===PREVIOUS_POLICY_VERSION?
      Math.max(MIN_WIN_REWARD_V3,originalDelta):
      Math.max(MIN_WIN_REWARD_V3,Math.round(originalDelta*6/5));
     if(row.ratingPolicyVersion===PREVIOUS_POLICY_VERSION)processedWins++;
     else processedWins++;
    }else if(originalDelta<-20){award=-20;processedLosses++}
   }
   // A newly attained rank floor blocks all subsequent deductions, including
   // an old match that was previously settled below the NEW promotion line.
   let after=isSelected&&row.mode==='ranked'?
    before+award:originalAfter+offset;
   if(isSelected&&row.mode==='ranked'&&row.outcome!=='win'){
    const floor=ratingFloor(before);
    if(!validNumber(floor)){reason='invalid-rating-floor';break}
    if(after<floor){after=floor;blocked++}
   }
   const nextDelta=row.mode==='ranked'?after-before:null;
   const nextOffset=after-originalAfter;
   if(!validNumber(after)||!validNumber(nextDelta??0)||!validNumber(nextOffset)||nextOffset<0){
    reason='rating-overflow';break;
   }
   if(nextOffset!==offset)adjusted++;
   if(isSelected&&alreadyV3)tagged++;
   changes.push({i,before,after,delta:nextDelta,tag:isSelected&&!alreadyV3&&nextDelta!==originalDelta});
   offset=nextOffset;
  }
  const total=player.rating+offset;
  if(!validNumber(total))reason='rating-overflow';
  if(reason){
   receipt.skippedProfiles++;
   receipt.skippedReasons[reason]=(receipt.skippedReasons[reason]??0)+1;
   continue;
  }
  const updated=next.players[key];
  for(const c of changes){
   const row=updated.history[c.i];
   row.ratingBefore=c.before;row.ratingAfter=c.after;row.ratingChange=c.delta;
   if(c.tag)row.ratingPolicyVersion=RATING_POLICY_VERSION_V3;
  }
  updated.rating=total;
  receipt.processedPlayers++;
  receipt.originalWinsScaled+=processedWins;
  receipt.refundedLosses+=processedLosses;
  receipt.protectedLosses+=blocked;
  receipt.adjustedRows+=adjusted;
  receipt.unchangedTaggedRows+=tagged;
  if(offset){receipt.adjustedPlayers++;receipt.totalIncrease+=offset}
 }
 if(!validNumber(receipt.totalIncrease))throw Error('Invalid v3 total');
 next.ratingPolicyUpdates??={};
 next.ratingPolicyUpdates[RATING_POLICY_VERSION_V3]=receipt;
 return next;
}
