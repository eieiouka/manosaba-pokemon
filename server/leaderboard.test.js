import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {createServer} from './index.js';
import {publicLeaderboard} from './leaderboard.js';
const players={a:{nickname:'20戦',rating:1500,wins:20,losses:0,draws:0},b:{nickname:'21戦',rating:1200,wins:20,losses:0,draws:1},c:{nickname:'レート上位',rating:1600,wins:30,losses:10,draws:0},d:{nickname:'未対戦',rating:1000,wins:0,losses:0,draws:0}};
test('leaderboards rank by rating or exact win ratio and exclude 20 or fewer games from win rate',()=>{
 const rating=publicLeaderboard(players),win=publicLeaderboard(players,'winRate');
 assert.deepEqual(rating.players.map(p=>p.nickname),['レート上位','20戦','21戦']);
 assert.deepEqual(win.players.map(p=>p.nickname),['21戦','レート上位']);
 assert.equal(win.players[0].winRate,95.2);assert.equal(win.players[0].matches,21);
 assert.equal(win.players[1].winRate,75);
 assert.equal(win.minWinRateMatches,21);
 assert.deepEqual(publicLeaderboard(players,'rating',1).players.map(p=>p.position),[2,3]);
});
test('public leaderboard exposes only public rankings, excludes unplayed profiles and rejects bad parameters',async t=>{
 const profiles=createProfiles();
 const key='a'.repeat(64);profiles.register(key,'公開プレイヤー');
 Object.assign(profiles.get(key),{wins:21,losses:1,draws:0,rating:1300,partySync:{private:'not public'}});
 profiles.register('b'.repeat(64),'未対戦');
 const server=createServer({profiles});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const res=await fetch(base+'/leaderboard?order=winRate');assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.total,1);assert.equal(data.players[0].nickname,'公開プレイヤー');
 assert.deepEqual(Object.keys(data.players[0]).sort(),['nickname','rank','rating','wins','losses','draws','matches','winRate','position'].sort());
 assert(!JSON.stringify(data).includes(key));assert(!JSON.stringify(data).includes('partySync'));
 assert.equal((await fetch(base+'/leaderboard?order=bad')).status,400);
 assert.equal((await fetch(base+'/leaderboard?offset=-1')).status,400);
});
