import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles,ratingDelta} from './profiles.js';
import {winRewardV3} from './rating-policy-v3.js';

function play(a,b,winner,rated=true){
 const profiles=createProfiles();
 const players=[a,b].map((rating,i)=>{
  const profile=profiles.register((i?'b':'a').repeat(64),'対戦者'+i);
  profile.rating=rating;
  return {profile};
 });
 const match={players,rated};
 profiles.settle(match,winner,{reason:'対戦終了'});
 return players.map(({profile},i)=>profile.rating-[a,b][i]);
}
test('only the lower-rated loser gets relief, regardless of seat',()=>{
 for(const gap of [1,100,300,800,5000]){
  const low=1800,high=low+gap;
  const loss=-Math.round(Math.abs(ratingDelta(low,high,1))*2/3);
  const gain=winRewardV3(high,low);
  assert.deepEqual(play(low,high,1),[loss,gain]);
  assert.deepEqual(play(high,low,0),[gain,loss]);
 }
});
test('ties in rating, upsets, rank protection, draws and private games',()=>{
 assert.deepEqual(play(1800,1800,0),[22,-16]);
 assert.deepEqual(play(2600,1800,1),[-20,winRewardV3(1800,2600)]);
 assert.equal(play(1501,1800,1)[0],-1);
 assert.equal(play(1500,1800,1)[0],0);
 const draw=ratingDelta(1800,2200,2);
 assert.deepEqual(play(1800,2200,2),[draw,-draw]);
 assert.deepEqual(play(1800,2200,1,false),[0,0]);
});
