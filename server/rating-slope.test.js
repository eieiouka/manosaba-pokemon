import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ratingDelta} from './profiles.js';
import {START_RATING,rankOf} from '../src/ladder.js';

test('80 percent wins against starting-rating opponents can reach champion',()=>{
 assert.equal(ratingDelta(1000,1000,0),16);
 assert.equal(ratingDelta(1000,1000,1),-16);
 assert.equal(ratingDelta(1800,1000,0),7);
 assert.equal(ratingDelta(1800,1000,1),-25);
 for(let r=1000;r<=1800;r++)assert(4*ratingDelta(r,1000,0)+ratingDelta(r,1000,1)>0);
 let rating=START_RATING;
 for(let i=0;i<500&&rating<1800;i++)rating+=ratingDelta(rating,START_RATING,i%5===4?1:0);
 assert.equal(rankOf(rating),'チャンピオン級1');
 let seventyFive=START_RATING;
 for(let i=0;i<2000;i++){
  seventyFive+=ratingDelta(seventyFive,START_RATING,i%4===3?1:0);
  assert(seventyFive<1800);
 }
});
test('rating changes remain zero-sum',()=>{
 for(const a of [0,1000,1800,3000,10000])for(const b of [0,1000,1800,3000,10000]){
  for(const winner of [0,1,2])assert.equal(ratingDelta(a,b,winner)+ratingDelta(b,a,winner===2?2:1-winner),0);
 }
});
