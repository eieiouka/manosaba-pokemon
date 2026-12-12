import test from 'node:test';
import assert from 'node:assert/strict';
import {publicLeaderboard} from './leaderboard.js';
const p=(nickname,rating,results)=>({nickname,rating,wins:results.filter(x=>x==='win').length,losses:results.filter(x=>x==='loss').length,draws:results.filter(x=>x==='draw').length,recentRankedResults:results});
test('20 recorded ranked results qualify for the win-rate ladder',()=>{
 const players={a:p('19戦',2200,Array(19).fill('win')),b:p('20戦',1100,[...Array(19).fill('win'),'draw']),c:p('全勝',1200,Array(20).fill('win'))};
 const win=publicLeaderboard(players,'winRate'),rate=publicLeaderboard(players);
 assert.equal(win.winRateWindow,20);assert.equal(win.minWinRateMatches,20);
 assert.deepEqual(win.players.map(x=>[x.nickname,x.winRate,x.winRateMatches]),[['全勝',100,20],['20戦',95,20]]);
 assert.deepEqual(rate.players.map(x=>x.nickname),['19戦','全勝','20戦']);
 assert.equal(rate.players[0].winRate,null);
});
test('old lifetime losses do not dilute recent 20 and pagination works',()=>{
 const players=Object.fromEntries(Array.from({length:52},(_,i)=>[i,{nickname:'対象'+i,rating:2000-i,wins:20,losses:800,draws:0,recentRankedResults:Array(20).fill('win')}]));
 assert.equal(publicLeaderboard(players,'winRate').total,52);
 assert.equal(publicLeaderboard(players,'winRate',50).players[0].position,51);
 assert.equal(publicLeaderboard(players,'winRate').players[0].winRate,100);
});
