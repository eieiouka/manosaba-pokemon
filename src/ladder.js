export const START_RATING=1000;
export const MIN_RATING=900;
export const ranks=Object.freeze([
 ...['モンスターボール','スーパーボール','ハイパーボール','マスターボール'].flatMap(
  ball=>[4,3,2,1].map(n=>ball+'級'+n)
 ),
 'チャンピオン級1'
]);
// Starting at 1000 in Monster Ball 4, promotions are at 1100, 1200, 1300,
// then Super Ball 4 at 1500. Super uses 500 point steps, Hyper uses 600.
// Hyper 1 at 5300 advances to Master 4 at 6000, then 1000 per rank to Champion.
// The initial rank still includes ratings down to the unchanged 900 floor.
export const rankThresholds=Object.freeze([
 MIN_RATING,1100,1200,1300,
 1500,2000,2500,3000,
 3500,4100,4700,5300,
 6000,7000,8000,9000,
 10000
]);
const tier=rating=>{
 let index=0;
 while(index<rankThresholds.length-1&&rating>=rankThresholds[index+1])index++;
 return index;
};
export const rankOf=rating=>ranks[tier(rating)];
export const nextRating=rating=>rankThresholds[tier(rating)+1]??null;
// Reclassifying ranks changes only these boundaries, never stored ratings.
export const ratingFloor=rating=>rankThresholds[tier(rating)];
