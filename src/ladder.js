export const START_RATING=1000;
export const MIN_RATING=900;
export const ranks=Object.freeze([
 ...['モンスターボール','スーパーボール','ハイパーボール','マスターボール'].flatMap(
  ball=>[4,3,2,1].map(n=>ball+'級'+n)
 ),
 'チャンピオン級1'
]);
// Each ball tier needs progressively more points: 50, 100, 150, then 200.
// The initial rank also includes ratings below the starting 1000 points.
export const rankThresholds=Object.freeze([
 MIN_RATING,1050,1100,1150,
 1200,1300,1400,1500,
 1600,1750,1900,2050,
 2200,2400,2600,2800,
 3000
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
