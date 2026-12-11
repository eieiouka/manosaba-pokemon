import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ratingDelta} from './profiles.js';
import {START_RATING,rankOf} from '../src/ladder.js';

test('rating slope preserves equal-rating changes and rewards a 75% win rate up to champion',()=>{
 assert.equal(ratingDelta(1000,1000,0),16);
 assert.equal(ratingDelta(1000,1000,1),-16);
 assert.equal(ratingDelta(1800,1000,0),9);
 assert.equal(ratingDelta(1800,1000,1),-23);
 for(let r=1000;r<=1800;r++)assert(3*ratingDelta(r,1000,0)+ratingDelta(r,1000,1)>0);
 let rating=START_RATING;
 for(let i=0;i<400&&rating<1800;i++)rating+=ratingDelta(rating,START_RATING,i%4===3?1:0);
 assert.equal(rankOf(rating),'チャンピオン級1');
});
test('rating changes remain zero-sum, including draws and extreme gaps',()=>{
 for(const a of [0,1000,1800,3000,10000])for(const b of [0,1000,1800,3000,10000]){
  for(const winner of [0,1,2]){
   const other=winner===2?2:1-winner;
   assert.equal(ratingDelta(a,b,winner)+ratingDelta(b,a,other),0);
  }
 }
});
