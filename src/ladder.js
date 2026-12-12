// Ratings under the starting point remain in the first tier.
export const START_RATING=1000;
export const MIN_RATING=900;
export const STEP=50;
export const ranks=Object.freeze([
 ...['モンスターボール','スーパーボール','ハイパーボール','マスターボール'].flatMap(
  ball=>[4,3,2,1].map(n=>ball+'級'+n)
 ),
 'チャンピオン級1'
]);
const tier=rating=>Math.max(0,Math.min(ranks.length-1,Math.floor((rating-START_RATING)/STEP)));
export const rankOf=rating=>ranks[tier(rating)];
export const nextRating=rating=>tier(rating)===ranks.length-1?null:START_RATING+(tier(rating)+1)*STEP;
// The first rank spans 900–1049; higher ranks retain their promotion floors.
export const ratingFloor=rating=>tier(rating)===0?MIN_RATING:START_RATING+tier(rating)*STEP;
