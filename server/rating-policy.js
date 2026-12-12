// Prospective win rewards and one-time retrospective adjustment.
// Retrospective rewards use recorded integer awards rather than inventing missing opponent ratings.
export const RATING_POLICY_VERSION='win-reward-10pct-20261212-v1';
export function winReward(a,b) {
 return Math.max(1,Math.round(35.2*(1-1/(1+10**((b-a)/1400)))));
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
