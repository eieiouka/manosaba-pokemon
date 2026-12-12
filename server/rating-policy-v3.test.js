import test from 'node:test';
import assert from 'node:assert/strict';
import {winRewardV3,applyWinRewardReviewV3,RATING_POLICY_VERSION_V3} from './rating-policy-v3.js';
import {RATING_POLICY_VERSION as V2} from './rating-policy.js';
import {ratingFloor} from '../src/ladder.js';
const row=(before,delta,outcome='win',version)=>({mode:'ranked',outcome,ratingBefore:before,ratingAfter:before+delta,ratingChange:delta,...(version?{ratingPolicyVersion:version}:{})});
const db=players=>({version:1,players});
test('prospective minimum +15 and equal rating +22',()=>{
 assert.equal(winRewardV3(10000,900),15);
 assert.equal(winRewardV3(1000,1000),22);
 assert.equal(winRewardV3(900,10000),42);
});
test('mid-history promotion applies floor to subsequent loss',()=>{
 const old=db({x:{rating:1077,wins:1,losses:1,draws:0,history:[row(1097,-20,'loss',V2),row(1085,12,'win',V2)]}});
 const original=structuredClone(old),next=applyWinRewardReviewV3(old,ratingFloor,100);
 assert.deepEqual(old,original);assert.equal(next.players.x.rating,1100);
 assert.deepEqual(next.players.x.history.map(x=>[x.ratingBefore,x.ratingAfter,x.ratingChange]),[[1100,1100,0],[1085,1100,15]]);
 assert.equal(next.ratingPolicyUpdates[RATING_POLICY_VERSION_V3].protectedLosses,1);
 assert.equal(applyWinRewardReviewV3(next,ratingFloor,101),next);
});
test('v2-tagged awards get only missing minimum, previous unreviewed wins get 20% then minimum',()=>{
 const old=db({x:{rating:1034,wins:2,losses:0,draws:0,history:[row(1012,22,'win',V2),row(1000,12)]}});
 const next=applyWinRewardReviewV3(old,ratingFloor,1);
 assert.equal(next.players.x.rating,1037);
 assert.deepEqual(next.players.x.history.map(r=>r.ratingChange),[22,15]);
});
test('only last 30 ranked matches, with private rows carrying offsets',()=>{
 const rows=Array.from({length:32},(_,i)=>row(1000+(31-i)*10,10));
 rows.splice(2,0,{mode:'private',outcome:'draw',ratingBefore:1300,ratingAfter:1300,ratingChange:null});
 const next=applyWinRewardReviewV3(db({x:{rating:1320,wins:32,losses:0,draws:0,history:rows}}),ratingFloor,1);
 assert.equal(next.players.x.rating,1470);
 assert.equal(next.players.x.history.filter(x=>x.ratingPolicyVersion===RATING_POLICY_VERSION_V3).length,30);
 assert.equal(next.players.x.history.at(-1).ratingPolicyVersion,undefined);
});
test('bad deltas skip entire player without partial edits',()=>{
 const p={rating:1010,wins:1,losses:0,draws:0,history:[{...row(1000,10),ratingChange:11}]};
 const next=applyWinRewardReviewV3(db({x:p}),ratingFloor,1);
 assert.deepEqual(next.players.x,p);
 assert.equal(next.ratingPolicyUpdates[RATING_POLICY_VERSION_V3].skippedProfiles,1);
});
