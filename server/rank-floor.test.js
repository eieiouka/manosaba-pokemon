import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles,profileView,ratingDelta} from './profiles.js';
import {limitRatingLoss} from './rating-policy.js';
import {winRewardV3 as winReward} from './rating-policy-v3.js';
import {createServer} from './index.js';
import {ratingFloor,rankOf,ranks,rankThresholds,nextRating} from '../src/ladder.js';

const keys=['a'.repeat(64),'b'.repeat(64)];
const expectedThresholds=[900,1100,1200,1300,1500,2000,2500,3000,3500,4100,4700,5300,6000,7000,8000,9000,10000];
// Reward arithmetic is tested in rating-policy tests. These tests exercise
// rank boundaries and the applied changes throughout settlement and history.
const equalWin=winReward(1000,1000),equalLoss=-limitRatingLoss(ratingDelta(1000,1000,1));
const parties=[['ema','sherry','hanna','hiro','margo','nanoka'],['anan','miria','noa','reia','arisa','coco']];
function fixture(ratings=[1000,1000],save=()=>{}){
 const profiles=createProfiles(null,save);
 const players=keys.map((key,i)=>profiles.register(key,i===0?'下限の花':'下限の星'));
 players.forEach((player,i)=>{player.rating=ratings[i]});
 return {profiles,players};
}
function match(players,id){
 return {id,rated:true,players:players.map((profile,i)=>({profile,party:{ids:parties[i]}})),
  selections:parties.map(ids=>ids.slice(0,3)),
  state:{turn:1,teams:parties.map(ids=>ids.slice(0,3).map(id=>({id,seen:true})))}};
}
const complete=(profiles,players,id,winner)=>{
 const game=match(players,id);
 profiles.settle(game,winner,{finishedAt:1000,reason:'対戦終了'});
 return game;
};

test('all variable rank thresholds classify the exact boundary and both adjacent points',()=>{
 assert.deepEqual(rankThresholds,expectedThresholds);
 for(let tier=0;tier<expectedThresholds.length;tier++)for(const offset of [-1,0,1]){
  const rating=expectedThresholds[tier]+offset;
  const expectedTier=offset<0?Math.max(0,tier-1):tier;
  assert.equal(rankOf(rating),ranks[expectedTier],`rank at ${rating}`);
  assert.equal(ratingFloor(rating),expectedThresholds[expectedTier],`floor at ${rating}`);
  assert.equal(nextRating(rating),expectedThresholds[expectedTier+1]??null,`next rank at ${rating}`);
 }
});

test('all 17 displayed ranks protect their exact boundary and the point immediately above it',()=>{
 assert.equal(ranks.length,17);
 for(let tier=0;tier<17;tier++)for(const extra of [0,1]){
  const floor=expectedThresholds[tier],rating=floor+extra;
  const {profiles,players}=fixture([rating,rating]);
  const winner=tier%2,loser=1-winner;
  const game=complete(profiles,players,`boundary-${tier}-${extra}`,winner);
  assert.equal(ratingFloor(rating),floor);
  assert.equal(players[loser].rating,floor,`tier ${tier}, extra ${extra}`);
  assert.equal(rankOf(players[loser].rating),ranks[tier]);
  assert.equal(players[winner].rating,rating+equalWin);
  assert(game.changes[winner]>=12,'every ranked win awards at least fifteen');
  assert.equal(game.changes[loser],-extra||0);
  assert.equal(game.changes[winner],equalWin);
  assert.equal(players[loser].losses,1,'a protected loss is still a loss');
  for(let side=0;side<2;side++){
   const row=profiles.history(keys[side]).records[0];
   assert.equal(row.ratingBefore,rating);
   assert.equal(row.ratingAfter,players[side].rating);
   assert.equal(row.ratingChange,game.changes[side]);
   assert.equal(row.ratingAfter-row.ratingBefore,row.ratingChange);
  }
 }
});

test('promotions across every rank group lock their new floor through repeated losses',()=>{
 for(const tier of [1,4,8,12,16]){
  const floor=expectedThresholds[tier];
  const {profiles,players}=fixture([floor-1,floor-1]);
  const promotion=complete(profiles,players,'promotion',0);
  assert.equal(players[0].rating,floor-1+equalWin);
  assert.equal(profileView(players[0]).rank,ranks[tier]);
  assert.equal(promotion.changes[0],equalWin);
  for(let i=0;i<6;i++){
   const before=players.map(player=>player.rating);
   const game=complete(profiles,players,`after-promotion-${i}`,1);
   // A promotion can leave rating above the new floor for several losses.
   const expectedLoss=-limitRatingLoss(ratingDelta(before[0],before[1],1));
   const expectedAfter=Math.max(floor,before[0]-expectedLoss);
   assert.equal(players[0].rating,expectedAfter);
   assert.equal(profileView(players[0]).rank,ranks[tier]);
   assert.equal(game.changes[0],expectedAfter-before[0]);
   assert(game.changes[1]>0,'opponent still gains rating while our rating is protected');
  }
  assert.equal(players[0].rating,floor,'repeated losses reach but never cross the promoted floor');
  assert.equal(players[0].wins,1);assert.equal(players[0].losses,6);
 }
});

test('new accounts start at 1000 and apply normal losses and full win rewards before the first promotion',()=>{
 const {profiles,players}=fixture();
 assert.deepEqual(players.map(player=>player.rating),[1000,1000]);
 const game=complete(profiles,players,'starting-floor',0);
 assert.deepEqual(players.map(player=>player.rating),[1000+equalWin,1000-equalLoss]);
 assert.deepEqual(game.changes,[equalWin,-equalLoss]);
 assert.equal(players[1].losses,1);assert.equal(players[1].draws,0);
 assert.equal(profileView(players[1]).nextRating,1100);
});

test('the first rank keeps the 900 floor through 1099, including the obsolete 1050 boundary',()=>{
 for(const rating of [900,905,955,1005,1049,1050,1099]){
  const expected=Math.max(900,rating-equalLoss);
  const {profiles,players}=fixture([rating,rating]);
  const game=complete(profiles,players,`first-rank-${rating}`,1);
  assert.equal(ratingFloor(rating),900);
  assert.equal(players[0].rating,expected);
  assert.equal(game.changes[0],expected-rating);
  assert.equal(profileView(players[0]).rank,'モンスターボール級4');
  assert.equal(profileView(players[0]).nextRating,1100,'first promotion is 100 points above the starting 1000');
 }
});

test('revised rank groups do not retain obsolete ladder floors',()=>{
 for(const [rating,floor] of [[1150,1100],[1450,1300],[1600,1500],[1800,1500],[2100,2000],[2400,2000],[2700,2500],[3150,3000],[3600,3500],[4000,3500],[4500,4100],[5000,4700],[5100,4700],[6300,6000],[6900,6000]]){
  const {profiles,players}=fixture([rating,rating]);
  const game=complete(profiles,players,`wide-rank-${rating}`,1);
  assert.equal(ratingFloor(rating),floor);
  assert.equal(players[0].rating,rating-equalLoss);
  assert.equal(game.changes[0],-equalLoss);
 }
});

test('champion protection begins at 10000 and higher ratings can decrease normally',()=>{
 for(const rating of [10000,10001,10200,11000,15000]){
  assert.equal(ratingFloor(rating),10000);
  const {profiles,players}=fixture([rating,rating]);
  const game=complete(profiles,players,`champion-${rating}`,1);
  const expected=Math.max(10000,rating-equalLoss);
  assert.equal(players[0].rating,expected);
  assert.equal(game.changes[0],expected-rating);
  assert.equal(profileView(players[0]).rank,'チャンピオン級1');
  assert.equal(profileView(players[0]).nextRating,null);
 }
});

test('large rating gaps cap losses at twenty before rank floors and record the actual reduction on either side',()=>{
 for(const loser of [0,1])for(const [before,after] of [[1900,1880],[6000,6000],[6001,6000],[6015,6000],[6020,6000],[6500,6480]]){
  const ratings=loser===0?[before,900]:[900,before],winner=1-loser;
  assert(ratingDelta(before,900,1)<-20,'the unbounded loss must exceed twenty for this regression');
  const {profiles,players}=fixture(ratings);
  const game=complete(profiles,players,`capped-loss-${loser}-${before}`,winner);
  assert.equal(players[loser].rating,after);
  assert.equal(game.changes[loser],after-before);
  assert(game.changes[loser]>=-20&&game.changes[loser]<=0);
  assert.equal(game.changes[winner],winReward(900,before),'capping the loss must not reduce the winner reward');
  assert.equal(players[loser].losses,1);
  const row=profiles.history(keys[loser]).records[0];
  assert.equal(row.ratingBefore,before);assert.equal(row.ratingAfter,after);assert.equal(row.ratingChange,after-before);
 }
});

test('very favored winners receive fifteen on either side while the opposing global floor remains protected',()=>{
 for(const winner of [0,1]){
  const ratings=winner===0?[6500,900]:[900,6500],loser=1-winner;
  const {profiles,players}=fixture(ratings);
  const game=complete(profiles,players,`minimum-win-${winner}`,winner);
  assert.equal(game.changes[winner],15);
  assert.equal(players[winner].rating,6515);
  assert.equal(game.changes[loser],0);
  assert.equal(players[loser].rating,900);
  assert.equal(players[winner].wins,1);assert.equal(players[loser].losses,1);
  const row=profiles.history(keys[winner]).records[0];
  assert.equal(row.ratingBefore,6500);assert.equal(row.ratingAfter,6515);assert.equal(row.ratingChange,15);
 }
});

test('draws protect the higher-rated floor independently and keep both draw counters',()=>{
 for(const ratings of [[1500,1000],[1000,1500]]){
  const {profiles,players}=fixture(ratings);
  const game=complete(profiles,players,'unequal-draw',2);
  const high=ratings.indexOf(1500),low=1-high;
  const gain=-ratingDelta(1500,1000,2);
  assert.equal(players[high].rating,1500);assert.equal(game.changes[high],0);
  assert.equal(players[low].rating,1000+gain);assert.equal(game.changes[low],gain);
  for(const player of players){assert.equal(player.draws,1);assert.equal(player.wins,0);assert.equal(player.losses,0)}
 }
 const {profiles,players}=fixture([900,900]);
 const draw=complete(profiles,players,'lowest-floor-draw',2);
 assert.deepEqual(players.map(player=>player.rating),[900,900]);
 assert.deepEqual(draw.changes,[0,0]);
 assert(players.every(player=>player.draws===1));
});

test('existing ratings between 900 and 1000 now lose and gain normally above the global floor',()=>{
 for(const winner of [0,1]){
  const {profiles,players}=fixture([944,944]);
  assert.equal(ratingFloor(944),900);
  const game=complete(profiles,players,'legacy-result',winner);
  assert.equal(players[winner].rating,944+equalWin);assert.equal(game.changes[winner],equalWin);
  assert.equal(players[1-winner].rating,944-equalLoss);assert.equal(game.changes[1-winner],-equalLoss);
  const row=profiles.history(keys[winner]).records[0];
  assert.equal(row.ratingBefore,944);assert.equal(row.ratingAfter,944+equalWin);
 }
});

test('loading an old champion changes only the derived rank and later matches use the new floor',()=>{
 let snapshot;
 const {profiles,players}=fixture([3200,3200],db=>{snapshot=db});
 complete(profiles,players,'archived-old-champion',2);
 // Historical opponent cards retain the rank shown when that match happened.
 for(const player of Object.values(snapshot.players))player.history[0].opponent.rank='チャンピオン級1';
 const original=structuredClone(snapshot);
 const expected=new Map(Object.values(original.players).map(player=>[player.nickname,player]));
 let writes=0;
 const reopened=createProfiles(snapshot,()=>{writes++});
 const restored=keys.map(key=>reopened.get(key));
 for(const player of restored){
  assert.deepEqual(player,expected.get(player.nickname),'loading does not change rating, counters, or history');
  assert.equal(profileView(player).rating,3200);
  assert.equal(profileView(player).rank,'スーパーボール級1');
  assert.equal(profileView(player).nextRating,3500);
 }
 assert.deepEqual(snapshot,original,'no database migration accompanies the new rank widths');
 assert.equal(writes,0);
 const first=complete(reopened,restored,'after-rank-width-change-0',1);
 assert.equal(restored[0].rating,3200-equalLoss,'a stored champion rating now follows the derived Super Ball rank');
 assert.equal(first.changes[0],-equalLoss);
 for(let i=1;i<30;i++)complete(reopened,restored,`after-rank-width-change-${i}`,1);
 assert.equal(restored[0].rating,3000);
 assert.equal(profileView(restored[0]).rank,'スーパーボール級1');
 assert.deepEqual(restored[0].history.find(row=>row.id==='archived-old-champion'),
  expected.get(restored[0].nickname).history[0],'later play does not rewrite the old rank snapshot');
});

test('protected settlement rolls back on save failure, retries once, and remains idempotent after reload',()=>{
 const snapshots=[];let failing=false;
 const {profiles,players}=fixture([1101,1101],db=>{if(failing)throw Error('storage unavailable');snapshots.push(db)});
 const original=structuredClone(players),game=match(players,'floor-save-retry');
 failing=true;
 assert.throws(()=>profiles.settle(game,0),/storage unavailable/);
 assert.deepEqual(players,original);
 assert.equal(game.settled,undefined);assert.equal(game.changes,undefined);
 assert.equal(snapshots.length,2,'failed settlement did not save a partial result');
 failing=false;
 profiles.settle(game,0);profiles.settle(game,1);
 assert.deepEqual(players.map(player=>player.rating),[1101+equalWin,1100]);
 assert.deepEqual(game.changes,[equalWin,-1]);
 assert.equal(snapshots.length,3);
 assert.deepEqual(players.map(player=>[player.wins,player.losses,player.draws]),[[1,0,0],[0,1,0]]);
 assert(players.every(player=>player.history.length===1));
 let writes=0;
 const reopened=createProfiles(structuredClone(snapshots.at(-1)),()=>{writes++});
 const restored=keys.map(key=>reopened.get(key)),before=structuredClone(restored);
 assert.deepEqual(restored.map(profileView),players.map(profileView));
 const duplicate=match(restored,'floor-save-retry');
 reopened.settle(duplicate,1);
 assert.equal(duplicate.settled,true);assert.equal(writes,0);
 assert.deepEqual(restored,before,'replaying an archived match must not add a result or a rating change');
});

async function api(t,options){
 const server=createServer(options);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 return async(path,token,body)=>{
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',
   headers:{Origin:'https://manosaba-pokemon.vercel.app',...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
   body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal(response.status,200,path);
  return response.json();
 };
}

test('HTTP surrender and action timeout report actual protected changes consistently in result, profile and history',async t=>{
 for(const scenario of [
  {name:'global floor surrender',ending:'surrender',before:900,after:900},
  {name:'first loss from starting rating',ending:'surrender',before:1000,after:1000-equalLoss},
  {name:'promoted floor surrender',ending:'surrender',before:1100,after:1100},
  {name:'promoted floor timeout',ending:'timeout',before:1101,after:1100}
 ])await t.test(scenario.name,async t=>{
  const {ending,before,after}=scenario;
  const {profiles}=fixture([before,before]);
  let now=1000;
  const call=await api(t,{profiles,clock:()=>now,selectionMs:500,turnMs:100,disconnectMs:10000});
  const tokens=[];
  for(let i=0;i<2;i++)tokens.push((await call('/queue',null,{profileKey:keys[i],party:{ids:parties[i]}})).token);
  for(let i=0;i<2;i++)await call('/select',tokens[i],{revision:0,ids:parties[i].slice(0,3)});
  const opening=await call('/state',tokens[0]);
  assert.equal(opening.phase,'battle');
  let loser;
  if(ending==='surrender')loser=await call('/leave',tokens[1],{});
  else{
   await call('/action',tokens[0],{revision:opening.revision,action:{kind:'move',index:2}});
   now+=101;
  }
  const winner=await call('/state',tokens[0]);
  if(!loser)loser=await call('/state',tokens[1]);
  assert.equal(winner.phase,'finished');assert.equal(winner.result.winner,0);
  assert.equal(winner.result.reason,ending==='surrender'?'降参':'時間切れ');
  assert.deepEqual([winner.ratingChange,loser.ratingChange],[equalWin,after-before]);
  assert.deepEqual([winner.profile.rating,loser.profile.rating],[before+equalWin,after]);
  for(let i=0;i<2;i++){
   const result=i===0?winner:loser;
   const {profile}=await call('/profile',null,{profileKey:keys[i]});
   const {records}=await call('/history',null,{profileKey:keys[i]});
   assert.deepEqual(profile,result.profile);
   assert.equal(records.length,1);assert.equal(records[0].id,opening.matchId);
   assert.equal(records[0].ratingBefore,before);
   assert.equal(records[0].ratingAfter,profile.rating);
   assert.equal(records[0].ratingChange,result.ratingChange);
   assert.equal(profile.rating-result.ratingChange,before,'result display reconstructs the real starting rating');
  }
  await call('/state',tokens[0]);
  assert.equal(profiles.get(keys[0]).wins,1);assert.equal(profiles.get(keys[1]).losses,1);
 });
});
