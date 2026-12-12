// Prospective win rewards and one-time retrospective adjustment.
// Retrospective rewards use recorded integer awards rather than inventing missing opponent ratings.
export const LEGACY_RATING_POLICY_VERSION='win-reward-10pct-20261212-v1';
export const RATING_POLICY_VERSION='win-reward-20pct-20261212-v2';
export const MIN_RATING_WIN=12;
export const MAX_RATING_LOSS=20;
export const limitRatingLoss=change=>Math.max(-MAX_RATING_LOSS,change);
export function legacyIntegerWinReward(a,b) {
 return Math.max(1,Math.round(35.2*(1-1/(1+10**((b-a)/1400)))));
}
// The additional 20% is applied to the current integer award. Multiplying the
// old coefficient instead would incorrectly make an equal-rating win 21, not 22.
export const winReward=(a,b)=>Math.max(MIN_RATING_WIN,Math.round(legacyIntegerWinReward(a,b)*6/5));
const legacyThresholds=Object.freeze([900,1050,1100,1150,1200,1300,1400,1500,1600,1750,1900,2050,2200,2400,2600,2800,3000]);
export function legacyRatingFloor(rating){
 let floor=legacyThresholds[0];
 for(const threshold of legacyThresholds){if(rating<threshold)break;floor=threshold}
 return floor;
}
export function applyWinRewardReview(db,ratingFloor,now=Date.now()){
 if(db==null)return db;
 const id='win-reward-10pct-20261212-v1';
 if(db.ratingPolicyUpdates?.[id])return db;
 const next=JSON.parse(JSON.stringify(db));
 let affectedPlayers=0,affectedRows=0,skippedRows=0,totalIncrease=0;
 for(const p of Object.values(next.players)){
  const rows=p.history??[];
  const recent=rows.map((row,index)=>row.mode==='ranked'?index:-1).filter(index=>index>=0).slice(0,10);
  if(!recent.length)continue;
  let offset=0;
  const selected=new Set(recent);
  for(let i=recent.at(-1);i>=0;i--){
   const row=rows[i],before=row.ratingBefore,after=row.ratingAfter,delta=row.ratingChange;
   if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))throw Error('Invalid rating history');
   row.ratingBefore=before+offset;
   let updated=after+offset;
   if(selected.has(i)&&!row.ratingPolicyVersion){
    if(!Number.isSafeInteger(delta)||delta!==after-before||(row.outcome==='win'&&delta<=0)){
     skippedRows++;
    }else if(row.outcome==='win'){
     updated=row.ratingBefore+Math.round(delta*11/10);
    }else if(delta<0&&offset>0&&ratingFloor(row.ratingBefore)>ratingFloor(before)){
     updated=Math.max(updated,ratingFloor(row.ratingBefore));
    }
   }
   if(updated!==after+offset)affectedRows++;
   row.ratingAfter=updated;
   if(delta!==null&&Number.isSafeInteger(delta)&&delta===after-before)row.ratingChange=updated-row.ratingBefore;
   offset=updated-after;
   if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(row.ratingBefore)||!Number.isSafeInteger(row.ratingAfter))throw Error('Invalid rating adjustment');
  }
  if(offset){p.rating+=offset;if(!Number.isSafeInteger(p.rating))throw Error('Invalid corrected rating');affectedPlayers++;totalIncrease+=offset;}
 }
 if(!affectedPlayers)return db;
 next.ratingPolicyUpdates??={};
 next.ratingPolicyUpdates[id]={appliedAt:now,affectedPlayers,affectedRows,skippedRows,totalIncrease,window:10,winMultiplier:1.1};
 return next;
}

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const integer=Number.isSafeInteger;
const minimumReceiptId='rating-minimum-900-20261212-v1';
const invalidSnapshot=()=>{throw Error('Invalid rating review snapshot')};

// Review only recorded awards. No opponent rating is reconstructed, and no new
// rank floor is applied retrospectively. Existing history gaps are carried
// forward exactly rather than repaired with fictitious match deltas. A shared
// offset on both sides of each gap preserves it even when its cause is unknown.
export function applyWinRewardReview20(db,now=Date.now()){
 if(db==null)return db;
 if(!object(db)||db.version!==1||!object(db.players)||
    db.ratingPolicyUpdates!==undefined&&!object(db.ratingPolicyUpdates))invalidSnapshot();
 if(Object.hasOwn(db.ratingPolicyUpdates??{},RATING_POLICY_VERSION)){
  if(!object(db.ratingPolicyUpdates[RATING_POLICY_VERSION]))invalidSnapshot();
  return db;
 }
 if(!integer(now)||now<0)invalidSnapshot();
 const next=structuredClone(db);
 const receipt={appliedAt:now,window:10,winMultiplier:1.2,minRatingWin:MIN_RATING_WIN,maxRatingLoss:MAX_RATING_LOSS,
  reviewedPlayers:0,processedPlayers:0,reviewedRankedRows:0,
  affectedPlayers:0,affectedRows:0,totalIncrease:0,taggedRows:0,alreadyVersionedRows:0,
  winIncreaseTotal:0,minimumWinRows:0,minimumWinIncreaseTotal:0,cappedLossRows:0,lossRefundTotal:0,
  skippedRows:0,skippedProfiles:0,skippedProfileReasons:{},invalidRows:0,
  shortHistoryPlayers:0,noRankedHistoryPlayers:0,missingRankedRows:0,incompleteStoredHistoryPlayers:0,
  tailGapPlayers:0,knownMinimumTailGapPlayers:0,unknownTailGapPlayers:0,
  historyGapPlayers:0,knownMinimumHistoryGapPlayers:0,unknownHistoryGapPlayers:0};
 const minimum=db.ratingMinimumUpdates?.[minimumReceiptId];
 const minimumKnown=object(minimum)&&minimum.minimum===900&&integer(minimum.appliedAt)&&minimum.appliedAt>=0;
 const knownMinimumGap=(older,newer)=>minimumKnown&&integer(older)&&integer(newer)&&older<900&&newer===900;
 const skip=(reason,count)=>{
  receipt.skippedProfiles++;receipt.skippedRows+=count;
  receipt.skippedProfileReasons[reason]=(receipt.skippedProfileReasons[reason]??0)+1;
 };
 for(const [key,player] of Object.entries(db.players)){
  if(!object(player)||!integer(player.rating)||
     player.history!==undefined&&!Array.isArray(player.history))invalidSnapshot();
  const rows=player.history??[];
  if(rows.some(row=>!object(row)))invalidSnapshot();
  receipt.reviewedPlayers++;
  const recent=rows.map((row,index)=>row.mode==='ranked'?index:-1).filter(index=>index>=0).slice(0,10);
  receipt.reviewedRankedRows+=recent.length;
  if(recent.length<10)receipt.shortHistoryPlayers++;
  if(!recent.length)receipt.noRankedHistoryPlayers++;
  const counters=[player.wins,player.losses,player.draws];
  if(counters.every(n=>integer(n)&&n>=0)){
   const played=counters.reduce((sum,n)=>sum+n,0);
   if(!integer(played))invalidSnapshot();
   const missing=Math.max(0,Math.min(10,played)-recent.length);
   receipt.missingRankedRows+=missing;
   if(missing)receipt.incompleteStoredHistoryPlayers++;
  }
  const selected=new Set(recent),oldest=recent.length?recent.at(-1):rows.length-1;
  const issues=new Set();
  if(rows.length&&integer(rows[0].ratingAfter)&&rows[0].ratingAfter!==player.rating){
   receipt.tailGapPlayers++;
   if(knownMinimumGap(rows[0].ratingAfter,player.rating))receipt.knownMinimumTailGapPlayers++;
   else receipt.unknownTailGapPlayers++;
  }
  let historyGap=false,knownHistoryGap=false,unknownHistoryGap=false;
  for(let i=oldest;i>=0;i--){
   const row=rows[i],before=row.ratingBefore,after=row.ratingAfter,delta=row.ratingChange;
   const valuesValid=integer(before)&&integer(after)&&integer(after-before);
   let invalid=false;
   if(!valuesValid){issues.add('invalid-history-integer');invalid=true}
   if(row.mode==='ranked'){
    if(!integer(delta)||!valuesValid||delta!==after-before){issues.add('inconsistent-ranked-delta');invalid=true}
    else if(row.outcome==='win'&&delta<=0){issues.add('nonpositive-recorded-win');invalid=true}
   }else if(row.mode==='private'||row.mode==='guest'){
    if(delta!==null||!valuesValid||after!==before){issues.add('inconsistent-unrated-row');invalid=true}
   }else{issues.add('invalid-history-mode');invalid=true}
   if(!['win','loss','draw'].includes(row.outcome)){issues.add('invalid-history-outcome');invalid=true}
   if(invalid)receipt.invalidRows++;
   if(i<oldest&&integer(rows[i+1].ratingAfter)&&integer(before)&&rows[i+1].ratingAfter!==before){
    historyGap=true;
    if(knownMinimumGap(rows[i+1].ratingAfter,before))knownHistoryGap=true;
    else unknownHistoryGap=true;
   }
  }
  if(historyGap)receipt.historyGapPlayers++;
  if(knownHistoryGap)receipt.knownMinimumHistoryGapPlayers++;
  if(unknownHistoryGap)receipt.unknownHistoryGapPlayers++;
  if(issues.size){skip(issues.values().next().value,recent.length);continue}
  let offset=0,affectedRows=0,taggedRows=0,alreadyVersionedRows=0;
  let winIncreaseTotal=0,minimumWinRows=0,minimumWinIncreaseTotal=0,cappedLossRows=0,lossRefundTotal=0;
  const changes=[];
  for(let i=oldest;i>=0;i--){
   const row=rows[i],before=row.ratingBefore+offset;
   let delta=row.ratingChange,bonus=0,tag=false;
   if(selected.has(i)){
    if(row.ratingPolicyVersion===RATING_POLICY_VERSION)alreadyVersionedRows++;
    else if(row.outcome==='win'){
     const scaled=Math.round(row.ratingChange*6/5);
     delta=Math.max(MIN_RATING_WIN,scaled);
     if(delta>scaled){minimumWinRows++;minimumWinIncreaseTotal+=delta-scaled}
     bonus=delta-row.ratingChange;tag=true;taggedRows++;
     winIncreaseTotal+=bonus;
     if(bonus>0)affectedRows++;
    }else if(delta<-MAX_RATING_LOSS){
     // Any recorded deduction is capped, including a negative draw. Validate
     // the original delta first so the cap cannot disguise corrupt history.
     delta=limitRatingLoss(delta);bonus=delta-row.ratingChange;
     tag=true;taggedRows++;affectedRows++;cappedLossRows++;lossRefundTotal+=bonus;
    }
   }
   const after=row.ratingAfter+offset+bonus;
   offset+=bonus;
   if(!integer(before)||!integer(after)||!integer(offset)||offset<0||delta!==null&&!integer(delta)){
    issues.add('rating-adjustment-overflow');break;
   }
   changes.push({index:i,before,after,delta,tag});
  }
  const rating=player.rating+offset;
  if(!integer(rating))issues.add('rating-adjustment-overflow');
  if(issues.size){skip(issues.values().next().value,recent.length);continue}
  // Commit this player's plan only after every transformed row was checked.
  // A skipped player remains byte-for-byte equivalent to the original object.
  const corrected=next.players[key];
  for(const change of changes){
   const row=corrected.history[change.index];
   row.ratingBefore=change.before;row.ratingAfter=change.after;row.ratingChange=change.delta;
   if(change.tag)row.ratingPolicyVersion=RATING_POLICY_VERSION;
  }
  corrected.rating=rating;
  receipt.processedPlayers++;
  receipt.affectedRows+=affectedRows;receipt.taggedRows+=taggedRows;
  receipt.alreadyVersionedRows+=alreadyVersionedRows;
  receipt.winIncreaseTotal+=winIncreaseTotal;
  receipt.minimumWinRows+=minimumWinRows;receipt.minimumWinIncreaseTotal+=minimumWinIncreaseTotal;
  receipt.cappedLossRows+=cappedLossRows;receipt.lossRefundTotal+=lossRefundTotal;
  if(offset){receipt.affectedPlayers++;receipt.totalIncrease+=offset}
  if(!integer(receipt.totalIncrease))invalidSnapshot();
 }
 // Even an all-loss/empty review is completed exactly once. The marker and
 // changed ratings are persisted in the same immutable, backed-up CAS snapshot.
 next.ratingPolicyUpdates??={};
 next.ratingPolicyUpdates[RATING_POLICY_VERSION]=receipt;
 return next;
}
