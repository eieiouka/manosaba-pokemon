import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyIntegerWinReward,applyWinRewardReview,LEGACY_RATING_POLICY_VERSION,legacyRatingFloor as ratingFloor} from './rating-policy.js';
const row=(before,after,outcome,mode='ranked')=>({mode,outcome,ratingBefore:before,ratingAfter:after,ratingChange:mode==='ranked'?after-before:null});
test('legacy win coefficient remains 35.2 and rounds to nearest integer',()=>{
 assert.equal(legacyIntegerWinReward(1000,1000),18);
 for(let a=900;a<=3000;a+=11)for(let b=900;b<=3000;b+=37){
  const expected=1/(1+10**((b-a)/1400));
  assert.equal(legacyIntegerWinReward(a,b),Math.max(1,Math.round(35.2*(1-expected))));
 }
});
test('replays stored awards, preserves original counters and activates newly crossed floors',()=>{
 const db={"version":1,"players":{"a":{"rating":1477,"wins":2,"losses":1,"history":[{"mode":"ranked","outcome":"loss","ratingBefore":1497,"ratingAfter":1477,"ratingChange":-20},{"mode":"ranked","outcome":"win","ratingBefore":1477,"ratingAfter":1497,"ratingChange":20},{"mode":"ranked","outcome":"win","ratingBefore":1457,"ratingAfter":1477,"ratingChange":20}]},"b":{"rating":984,"wins":0,"losses":1,"history":[{"mode":"ranked","outcome":"loss","ratingBefore":1000,"ratingAfter":984,"ratingChange":-16}]}}};
 const next=applyWinRewardReview(db,ratingFloor,1);
 assert.equal(next.players.a.rating,1500);
 assert.equal(next.players.a.history[0].ratingBefore,1501);
 assert.equal(next.players.a.history[0].ratingAfter,1500);
 assert.equal(next.players.a.history[0].ratingChange,-1);
 assert.equal(next.players.a.wins,2);assert.equal(next.players.a.losses,1);
 assert.deepEqual(next.players.b,db.players.b);
 assert.equal(db.players.a.rating,1477);
 assert.equal(applyWinRewardReview(next,ratingFloor,2),next);
});
test('only ten ranked matches; private matches are carried forward but not rewarded',()=>{
 const db={"version":1,"players":{"x":{"rating":1120,"history":[{"mode":"ranked","outcome":"win","ratingBefore":1110,"ratingAfter":1120,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1100,"ratingAfter":1110,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1090,"ratingAfter":1100,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1080,"ratingAfter":1090,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1070,"ratingAfter":1080,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1060,"ratingAfter":1070,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1050,"ratingAfter":1060,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1040,"ratingAfter":1050,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1030,"ratingAfter":1040,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1020,"ratingAfter":1030,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1010,"ratingAfter":1020,"ratingChange":10},{"mode":"ranked","outcome":"win","ratingBefore":1000,"ratingAfter":1010,"ratingChange":10}]}}};
 db.players.x.history.splice(1,0,row(1110,1110,'win','private'));
 const next=applyWinRewardReview(db,ratingFloor,1);
 assert.equal(next.players.x.rating,1130);
 assert.equal(next.players.x.history[1].ratingChange,null);
 assert.equal(next.players.x.history[11].ratingAfter,1020);
});
test('legacy matches already played under v1 are not rewarded by v1 twice',()=>{
 const db={version:1,players:{x:{rating:1018,history:[{...row(1000,1018,'win'),ratingPolicyVersion:LEGACY_RATING_POLICY_VERSION}]}}};
 assert.equal(applyWinRewardReview(db,ratingFloor),db);
});
