import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {recentWinRate} from './recent-results.js';
import {applyRecentResultsMigration,RECENT_RESULTS_MIGRATION} from './recent-results-migration.js';

const keys=['a'.repeat(64),'b'.repeat(64)];
function fixture(save=()=>{}){
 const profiles=createProfiles(null,save);
 const players=keys.map((key,i)=>profiles.register(key,'プレイヤー'+i));
 let seq=0;
 const play=(winner,{rated=true,id}={})=>{
  const match={id:id??'recent-game-'+(++seq),rated,
   players:players.map((profile,i)=>({profile,party:{ids:[i?'noa':'hiro']},...(rated?{}:{code:'private'})})),
   selections:[[],[]],state:{turn:1,teams:[[],[]]}};
  profiles.settle(match,winner,{finishedAt:seq,reason:'対戦終了'});
  return match;
 };
 return {profiles,players,play};
}

test('settlement slides exactly 50 ranked outcomes and preserves lifetime counters',()=>{
 const {players,play}=fixture();
 for(let i=0;i<5;i++)play(1);
 for(let i=0;i<50;i++)play(0);
 assert.deepEqual(recentWinRate(players[0]),{wins:50,losses:0,draws:0,matches:50,winRate:100});
 assert.equal(players[0].wins,50);assert.equal(players[0].losses,5);
 play(2);
 assert.deepEqual(recentWinRate(players[0]),{wins:49,losses:0,draws:1,matches:50,winRate:98});
 assert.deepEqual(recentWinRate(players[1]),{wins:0,losses:49,draws:1,matches:50,winRate:0});
});

test('private history and reload cannot displace the independent ranked window',()=>{
 let saved;
 const {profiles,players,play}=fixture(db=>{saved=db});
 for(let i=0;i<25;i++)play(i%5===0?1:0);
 for(let i=0;i<55;i++)play(2,{rated:false});
 assert.equal(players[0].history.length,50);
 assert(players[0].history.every(row=>row.mode==='private'));
 assert.equal(recentWinRate(players[0]).winRate,80);
 assert.equal(profiles.leaderboard('winRate').players[0].winRateMatches,25);
 const restored=createProfiles(structuredClone(saved));
 assert.deepEqual(recentWinRate(restored.get(keys[0])),recentWinRate(players[0]));
 saved.players[Object.keys(saved.players)[0]].history=[];
 assert.equal(recentWinRate(createProfiles(saved).get(keys[0])).matches,25);
});

test('failed saves roll back the window and a retried result is counted once',()=>{
 let failing=false;
 const {profiles,players,play}=fixture(()=>{if(failing)throw Error('save rejected')});
 play(1);
 const before=structuredClone(players),originalWindow=players[0].recentRankedResults;
 failing=true;
 assert.throws(()=>play(0,{id:'retry-result'}),/save rejected/);
 assert.deepEqual(players,before);assert.equal(players[0].recentRankedResults,originalWindow);
 failing=false;
 const match=play(0,{id:'retry-result'});
 profiles.settle(match,0);
 play(0,{id:'retry-result'});
 assert.deepEqual(players[0].recentRankedResults,['win','loss']);
 assert.equal(players[0].wins,1);
});

test('excluded test matches never enter the ranked window',()=>{
 const {profiles,players}=fixture();
 profiles.register(keys[0],'計画性のないナノカ');
 profiles.register(keys[1],'テスト用ナノちゃん');
 const match={id:'excluded-recent',rated:true,players:players.map(profile=>({profile}))};
 profiles.settle(match,0);
 assert.equal(match.recordExcluded,true);
 assert.deepEqual(players.map(p=>p.recentRankedResults),[[],[]]);
});

test('legacy backfill uses surviving ranked rows once and reports missing history',()=>{
 let saved;
 const {players,play}=fixture(db=>{saved=db});
 play(0);play(1);play(2);play(0,{rated:false});
 for(const p of Object.values(saved.players)){delete p.recentRankedResults;p.losses+=100;}
 const original=structuredClone(saved),next=applyRecentResultsMigration(saved,1234);
 assert.deepEqual(saved,original);
 assert.deepEqual(Object.values(next.players)[0].recentRankedResults,['draw','loss','win']);
 assert.deepEqual(next.winRateUpdates[RECENT_RESULTS_MIGRATION],{
  appliedAt:1234,window:50,backfilledPlayers:2,recoveredMatches:6,shortHistoryPlayers:2
 });
 assert.equal(applyRecentResultsMigration(next,5678),next);
 assert.deepEqual(createProfiles(structuredClone(next)).get(keys[0]).recentRankedResults,['draw','loss','win']);
 assert.equal(players[0].wins,1);
});

test('database validation rejects malformed durable windows and honors an explicit empty one',()=>{
 let saved;
 const {play}=fixture(db=>{saved=db});play(0);
 const hash=Object.keys(saved.players)[0];
 for(const value of [null,{},['unknown'],new Array(51).fill('win')]){
  const db=structuredClone(saved);db.players[hash].recentRankedResults=value;
  assert.throws(()=>createProfiles(db),/Invalid profile record/);
 }
 const empty=structuredClone(saved);empty.players[hash].recentRankedResults=[];
 assert.deepEqual(createProfiles(empty).get(keys[0]).recentRankedResults,[]);
});
