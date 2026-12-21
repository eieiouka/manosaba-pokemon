import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,normalizeParty} from './index.js';
import {createProfiles,ratingDelta} from './profiles.js';
import {cpuRatingChange,CPU_RATING} from './rated-cpu.js';
import {winRewardV3} from './rating-policy-v3.js';
import {limitRatingLoss} from './rating-policy.js';
import {ratingFloor} from '../src/ladder.js';
import {roster} from '../src/data.js';
import {normalizeTeamLoadouts} from '../src/build-loadout.js';

const party={ids:roster.slice(0,6).map(c=>c.id)};
party.loadouts=normalizeTeamLoadouts(party.ids,{});
test('CPU win is half of the normal award; loss is unchanged, on either side of 1000',()=>{
 for(const own of [900,950,999,1000,1001,1500,2500,10000]){
  assert.equal(cpuRatingChange(own,0),Math.round(winRewardV3(own,CPU_RATING)/2));
  let delta=limitRatingLoss(ratingDelta(own,CPU_RATING,1));
  if(own<CPU_RATING)delta=-Math.round(-delta*2/3);
  assert.equal(cpuRatingChange(own,1),delta);
  assert.equal(cpuRatingChange(own,2),0);
 }
});
test('CPU settlement changes the human rating exactly once with separate PvP statistics',()=>{
 const snapshots=[],profiles=createProfiles(null,s=>snapshots.push(s));
 const key='1'.repeat(64),player=profiles.register(key,'テストCPU');
 const p=normalizeParty(party),buildMatch=id=>({id,rated:true,ratedCpu:true,players:[{profile:player,party:p,code:''},{cpu:true,profile:null,party:p,code:''}],profileCards:[{nickname:player.nickname,rating:player.rating},{nickname:'CPU（レート1000）',rating:1000,rank:null}],selections:[p.ids.slice(0,3),p.ids.slice(0,3)]});
 const m=buildMatch('cpu-win'),start=player.rating;
 profiles.settle(m,0);profiles.settle(m,0);
 assert.equal(player.rating,start+cpuRatingChange(start,0));
 assert.equal(player.wins,0);assert.equal(player.losses,0);
 assert.equal(player.history.length,1);assert.equal(player.history[0].mode,'cpu');
 assert.equal(player.history[0].ratingChange,cpuRatingChange(start,0));
 assert.equal(profiles.usage().matches,0);
 const loss=buildMatch('cpu-loss'),before=player.rating;
 profiles.settle(loss,1);assert.equal(player.rating,Math.max(ratingFloor(before),before+cpuRatingChange(before,1)));
 const restored=createProfiles(snapshots.at(-1));assert.equal(restored.get(key).history.length,2);
});
test('authenticated rated CPU match uses existing server commands and saves complete monitored logs',async t=>{
 const profiles=createProfiles(),archives=[];
 const key='2'.repeat(64);const player=profiles.register(key,'アルラ');const before=player.rating;
 const server=createServer({profiles,archiveMatch:async a=>archives.push(a)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 const req=async(path,body,token)=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});return [response.status,await response.json()]};
 assert.equal((await req('/health'))[1].features.includes('rated-cpu'),true);
 assert.equal((await req('/queue',{party,ratedCpu:true}))[0],400);
 const [status,joined]=await req('/queue',{party,allowRatedCpu:true,profileKey:key});assert.equal(status,200,JSON.stringify(joined));
 const token=joined.token;assert.equal(joined.state.phase,'selection');assert.equal(joined.state.ratedCpu,true);assert.equal(joined.state.queueRatedCpu,true);
 assert.equal(joined.state.players[1].nickname,'CPU（レート1000）');
 assert.equal(joined.state.preview[1].length,6);
 assert.equal((await req('/queue',{party,profileKey:key}))[0],409);
 let [selectStatus,state]=await req('/select',{ids:party.ids.slice(0,3),revision:joined.state.revision,matchId:joined.state.matchId},token);assert.equal(selectStatus,200);assert.equal(state.phase,'battle');
 let rounds=0;
 for(;rounds<5&&state.phase==='battle';rounds++){
  const action=state.allowed.find(a=>a.kind==='move'&&a.index>=0&&state.battle.own[state.battle.ownActive].moves[a.index].category!=='status')??state.allowed[0];
  assert.ok(action,'CPU-only forced switch must be automatic');
  const [code,next]=await req('/action',{action,revision:state.revision,matchId:state.matchId},token);assert.equal(code,200,JSON.stringify(next));state=next;
 }
 assert.ok(rounds>0);
 if(state.phase!=='finished'){
  const [code,result]=await req('/leave',{matchId:state.matchId},token);assert.equal(code,200);assert.equal(result.result.winner,1);assert.equal(result.ratedCpu,true);
  assert.equal(result.ratingChange,Math.max(ratingFloor(before),before+cpuRatingChange(before,1))-before);
 }
 assert.equal(archives.length,1);const a=archives[0];assert.equal(a.mode,'cpu');assert.equal(a.players[1].ratingAtStart,1000);
 assert.equal(a.players[0].builds.length,6);assert.equal(a.players[1].builds.length,6);
 assert.equal(a.players[0].selection.length,3);assert.ok(a.rounds.length>=rounds);
 assert.ok(a.rounds[0].choices[1]);assert.ok(a.rounds[0].before.teams[0][0].hp>0);
 assert.ok(a.rounds[0].after);assert.equal(profiles.usage().matches,0);
 assert.equal(player.wins+player.losses+player.draws,0);
});
