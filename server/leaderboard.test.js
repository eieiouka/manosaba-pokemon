import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {createServer} from './index.js';
import {publicLeaderboard} from './leaderboard.js';
const results=(wins,losses=0,draws=0)=>[...Array(wins).fill('win'),...Array(losses).fill('loss'),...Array(draws).fill('draw')];
const player=(nickname,rating,wins,losses=0,draws=0)=>({nickname,rating,wins,losses,draws,recentRankedResults:results(wins,losses,draws)});
const players={a:player('20戦',1500,20),b:player('21戦',1200,20,0,1),c:player('レート上位',1600,30,10),d:player('未対戦',1000,0)};
test('leaderboards keep rating order but rank recent exact win ratios with a twenty-one-match minimum',()=>{
 const rating=publicLeaderboard(players),win=publicLeaderboard(players,'winRate');
 assert.deepEqual(rating.players.map(p=>p.nickname),['レート上位','20戦','21戦']);
 assert.deepEqual(win.players.map(p=>p.nickname),['21戦','レート上位']);
 assert.equal(win.players[0].winRate,95.2);assert.equal(rating.players.find(p=>p.nickname==='20戦').winRate,null);
 assert.equal(win.players[1].winRate,75);
 assert.equal(win.minWinRateMatches,21);
 assert.equal(win.winRateWindow,50);
 assert.deepEqual(win.players.map(p=>p.winRateMatches),[21,40]);
 assert.equal(rating.players.find(p=>p.nickname==='20戦').winRateMatches,20);
 assert.deepEqual(publicLeaderboard(players,'rating',1).players.map(p=>p.position),[2,3]);
});

test('old lifetime losses do not dilute the latest fifty wins and missing history is not invented',()=>{
 const entries={
  recovered:{nickname:'直近全勝',rating:1000,wins:50,losses:1000,draws:0,
   history:[...results(50).map(outcome=>({mode:'ranked',outcome})),{mode:'ranked',outcome:'loss'}]},
  trimmed:{nickname:'履歴なし',rating:2000,wins:500,losses:100,draws:0,history:[]},
  private:{nickname:'公開記録不足',rating:1100,wins:300,losses:0,draws:0,
   history:[...results(30).map(outcome=>({mode:'private',outcome})),...results(20).map(outcome=>({mode:'ranked',outcome}))]}
 };
 const original=structuredClone(entries),win=publicLeaderboard(entries,'winRate'),rating=publicLeaderboard(entries);
 assert.deepEqual(win.players.map(p=>[p.nickname,p.winRate,p.winRateMatches]),[['直近全勝',100,50]]);
 assert.deepEqual(rating.players.map(p=>p.nickname),['履歴なし','公開記録不足','直近全勝']);
 assert.equal(rating.players[0].winRate,null);assert.equal(rating.players[0].winRateMatches,0);
 assert.equal(rating.players[1].winRate,null);assert.equal(rating.players[1].winRateMatches,20);
 assert.deepEqual(entries,original);
});

test('win-rate sorting compares exact fractions before displayed rounding or rating',()=>{
 const entries={lower:player('低い厳密勝率',2000,1,45),higher:player('高い厳密勝率',1000,1,44)};
 const board=publicLeaderboard(entries,'winRate');
 assert.deepEqual(board.players.map(p=>p.winRate),[2.2,2.2]);
 assert.deepEqual(board.players.map(p=>p.nickname),['高い厳密勝率','低い厳密勝率']);
});

test('win-rate ties use rating then recent sample size then name while rating ties keep lifetime counts',()=>{
 const entries={
  high:player('高レート',1100,12,12),
  short:player('短期',1000,12,12),
  later:player('い',1000,24,24),
  first:player('あ',1000,24,24)
 };
 entries.short.losses+=1000;
 assert.deepEqual(publicLeaderboard(entries,'winRate').players.map(p=>p.nickname),['高レート','あ','い','短期']);
 assert.deepEqual(publicLeaderboard(entries,'rating').players.map(p=>p.nickname),['高レート','短期','あ','い']);
});

test('pagination applies after recent-rate eligibility and returns stable absolute positions',()=>{
 const entries=Object.fromEntries(Array.from({length:53},(_,i)=>[String(i),player('対象'+String(i).padStart(2,'0'),2000-i,21)]));
 entries.ineligible=player('20戦の高レート',9000,20);
 const first=publicLeaderboard(entries,'winRate'),last=publicLeaderboard(entries,'winRate',50);
 assert.equal(first.total,53);assert.equal(first.players.length,50);assert.equal(first.pageSize,50);
 assert.deepEqual(last.players.map(p=>p.position),[51,52,53]);
 assert.deepEqual(last.players.map(p=>p.nickname),['対象50','対象51','対象52']);
 assert.deepEqual(publicLeaderboard(entries,'winRate',53).players,[]);
 assert.deepEqual(last.players,publicLeaderboard(entries,'winRate',50).players);
});

test('public leaderboard exposes only public rankings, excludes unplayed profiles and rejects bad parameters',async t=>{
 const profiles=createProfiles();
 const key='a'.repeat(64);profiles.register(key,'公開プレイヤー');
 Object.assign(profiles.get(key),{wins:21,losses:1001,draws:0,rating:1300,recentRankedResults:results(21,1),partySync:{private:'not public'}});
 profiles.register('b'.repeat(64),'未対戦');
 const server=createServer({profiles});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const res=await fetch(base+'/leaderboard?order=winRate');assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.total,1);assert.equal(data.players[0].nickname,'公開プレイヤー');
 assert.deepEqual(Object.keys(data.players[0]).sort(),['nickname','rank','rating','winRate','winRateMatches','position'].sort());
 assert.equal(data.winRateWindow,50);assert.equal(data.minWinRateMatches,21);
 assert.equal(data.players[0].winRateMatches,22);assert.equal(data.players[0].winRate,95.5);
 assert(!JSON.stringify(data).includes(key));assert(!JSON.stringify(data).includes('partySync'));
 for(const field of ['wins','losses','draws','matches','history','recentRankedResults'])assert(!Object.hasOwn(data.players[0],field));
 assert.equal((await fetch(base+'/leaderboard?order=bad')).status,400);
 assert.equal((await fetch(base+'/leaderboard?offset=-1')).status,400);
});
