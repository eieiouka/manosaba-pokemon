import {MIN_RATING} from '../src/ladder.js';

const batchId='rating-minimum-900-20261212-v1';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Error('Invalid rating minimum snapshot')};

export function applyRatingMinimum(db,now=Date.now()){
 if(db===null||db===undefined)return db;
 if(!object(db)||db.version!==1||!object(db.players)||
    db.ratingMinimumUpdates!==undefined&&!object(db.ratingMinimumUpdates))fail();
 const affected=[];
 for(const [key,player] of Object.entries(db.players)){
  if(!object(player)||!Number.isSafeInteger(player.rating))fail();
  if(player.rating<MIN_RATING)affected.push(key);
 }
 if(!affected.length)return db;
 if(!Number.isSafeInteger(now)||now<0)fail();
 const corrected=structuredClone(db);
 for(const key of affected)corrected.players[key].rating=MIN_RATING;
 corrected.ratingMinimumUpdates??={};
 // Keep existing audit receipts, but always rescan ratings on restoration.
 if(!Object.hasOwn(corrected.ratingMinimumUpdates,batchId))
  corrected.ratingMinimumUpdates[batchId]={minimum:MIN_RATING,appliedAt:now,affectedPlayers:affected.length};
 return corrected;
}
