import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles,profileView} from './profiles.js';
import {createServer} from './index.js';
import {ratingFloor,rankOf,ranks} from '../src/ladder.js';

const keys=['a'.repeat(64),'b'.repeat(64)];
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

test('all 17 displayed ranks protect their exact boundary and the point immediately above it',()=>{
 assert.equal(ranks.length,17);
 for(let tier=0;tier<17;tier++)for(const extra of [0,1]){
  const floor=tier===0?900:1000+50*tier,rating=floor+extra;
  const {profiles,players}=fixture([rating,rating]);
  const winner=tier%2,loser=1-winner;
  const game=complete(profiles,players,`boundary-${tier}-${extra}`,winner);
  assert.equal(ratingFloor(rating),floor);
  assert.equal(players[loser].rating,floor,`tier ${tier}, extra ${extra}`);
  assert.equal(rankOf(players[loser].rating),ranks[tier]);
  assert.equal(players[winner].rating,rating+16);
  assert.equal(game.changes[loser],-extra||0);
  assert.equal(game.changes[winner],16);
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

test('a promotion locks its new floor through repeated losses without reducing the winner award',()=>{
 const {profiles,players}=fixture([1049,1049]);
 const promotion=complete(profiles,players,'promotion',0);
 assert.equal(players[0].rating,1065);
 assert.equal(profileView(players[0]).rank,'モンスターボール級3');
 assert.equal(promotion.changes[0],16);
 for(let i=0;i<6;i++){
  const before=players.map(player=>player.rating);
  const game=complete(profiles,players,`after-promotion-${i}`,1);
  assert.equal(players[0].rating,1050);
  assert.equal(profileView(players[0]).rank,'モンスターボール級3');
  assert.equal(game.changes[0],1050-before[0]);
  assert(game.changes[1]>0,'opponent still gains rating while our rating is protected');
 }
 assert.equal(players[0].wins,1);assert.equal(players[0].losses,6);
});

test('new accounts start at 1000 and lose 16 normally while the winner receives the full 16 points',()=>{
 const {profiles,players}=fixture();
 assert.deepEqual(players.map(player=>player.rating),[1000,1000]);
 const game=complete(profiles,players,'starting-floor',0);
 assert.deepEqual(players.map(player=>player.rating),[1016,984]);
 assert.deepEqual(game.changes,[16,-16]);
 assert.equal(players[1].losses,1);assert.equal(players[1].draws,0);
 assert.equal(profileView(players[1]).nextRating,1050);
});

test('the first rank has one 900 floor rather than extra floors at 950 or the starting 1000',()=>{
 for(const [rating,expected] of [[900,900],[905,900],[955,939],[1005,989],[1049,1033]]){
  const {profiles,players}=fixture([rating,rating]);
  const game=complete(profiles,players,`first-rank-${rating}`,1);
  assert.equal(ratingFloor(rating),900);
  assert.equal(players[0].rating,expected);
  assert.equal(game.changes[0],expected-rating);
  assert.equal(profileView(players[0]).rank,'モンスターボール級4');
  assert.equal(profileView(players[0]).nextRating,1050,'first promotion remains at 1050');
 }
});

test('champion protection stays at 1800 and does not invent floors at higher 50-point intervals',()=>{
 for(const rating of [1800,1801,2000,2600]){
  assert.equal(ratingFloor(rating),1800);
  const {profiles,players}=fixture([rating,rating]);
  const game=complete(profiles,players,`champion-${rating}`,1);
  const expected=rating===1800||rating===1801?1800:rating-16;
  assert.equal(players[0].rating,expected);
  assert.equal(game.changes[0],expected-rating);
  assert.equal(profileView(players[0]).rank,'チャンピオン級1');
  assert.equal(profileView(players[0]).nextRating,null);
 }
});

test('draws protect the higher-rated floor independently and keep both draw counters',()=>{
 for(const ratings of [[1200,1000],[1000,1200]]){
  const {profiles,players}=fixture(ratings);
  const game=complete(profiles,players,'unequal-draw',2);
  const high=ratings.indexOf(1200),low=1-high;
  assert.equal(players[high].rating,1200);assert.equal(game.changes[high],0);
  assert.equal(players[low].rating,1003);assert.equal(game.changes[low],3);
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
  assert.equal(players[winner].rating,960);assert.equal(game.changes[winner],16);
  assert.equal(players[1-winner].rating,928);assert.equal(game.changes[1-winner],-16);
  const row=profiles.history(keys[winner]).records[0];
  assert.equal(row.ratingBefore,944);assert.equal(row.ratingAfter,960);
 }
});

test('protected settlement rolls back on save failure, retries once, and remains idempotent after reload',()=>{
 const snapshots=[];let failing=false;
 const {profiles,players}=fixture([1051,1051],db=>{if(failing)throw Error('storage unavailable');snapshots.push(db)});
 const original=structuredClone(players),game=match(players,'floor-save-retry');
 failing=true;
 assert.throws(()=>profiles.settle(game,0),/storage unavailable/);
 assert.deepEqual(players,original);
 assert.equal(game.settled,undefined);assert.equal(game.changes,undefined);
 assert.equal(snapshots.length,2,'failed settlement did not save a partial result');
 failing=false;
 profiles.settle(game,0);profiles.settle(game,1);
 assert.deepEqual(players.map(player=>player.rating),[1067,1050]);
 assert.deepEqual(game.changes,[16,-1]);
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
  {name:'first loss from starting rating',ending:'surrender',before:1000,after:984},
  {name:'promoted floor surrender',ending:'surrender',before:1050,after:1050},
  {name:'promoted floor timeout',ending:'timeout',before:1051,after:1050}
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
  assert.deepEqual([winner.ratingChange,loser.ratingChange],[16,after-before]);
  assert.deepEqual([winner.profile.rating,loser.profile.rating],[before+16,after]);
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
