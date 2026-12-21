import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
import {roster} from '../src/data.js';
import {normalizeTeamLoadouts} from '../src/build-loadout.js';
import {cpuRatingChange} from './rated-cpu.js';
const ids=roster.slice(0,6).map(c=>c.id);
const party={ids,loadouts:normalizeTeamLoadouts(ids,{})};
async function harness(t,{clock=Date.now,selectionMs=120000,turnMs=90000,disconnectMs=45000}={}){
 const profiles=createProfiles(),archives=[];
 const server=createServer({profiles,archiveMatch:async a=>archives.push(a),clock,selectionMs,turnMs,disconnectMs});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const root='http://127.0.0.1:'+server.address().port;
 const req=async(path,body,token)=>{
  const res=await fetch(root+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json();return {status:res.status,data};
 };
 const player=(n,rating,nickname='テスト'+n)=>{
  const key=String(n).repeat(64),profile=profiles.register(key,nickname);profile.rating=rating;return {key,profile};
 };
 const join=async(p,settings={})=>{
  const r=await req('/queue',{party,profileKey:p.key,...settings});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;
 };
 const state=async p=>{const r=await req('/state',undefined,p.token);assert.equal(r.status,200);return r.data};
 const select=(p,s)=>req('/select',{ids:ids.slice(0,3),revision:s.revision,matchId:s.matchId},p.token);
 const leave=(p,s)=>req('/leave',{matchId:s.matchId},p.token);
 return {profiles,archives,req,player,join,state,select,leave};
}

test('mutually eligible waiting humans take priority over starting a CPU game',async t=>{
 const h=await harness(t);
 const a=await h.join(h.player(1,1500)),b=await h.join(h.player(2,1800),{lowerOnly:true,allowRatedCpu:true});
 assert.equal(b.state.ratedCpu,false);assert.equal(b.state.queueRatedCpu,false);
 assert.equal((await h.state(a)).matchId,b.state.matchId);
 assert.equal(b.state.selected,false);
 assert.ok((await h.req('/health')).data.features.includes('queue-rated-cpu'));
});
test('active CPU battle is interrupted by a human, retaining token and no rating, history, archive or stale actions',async t=>{
 const h=await harness(t);
 const human=h.player(1,2200,'アルラ'),other=h.player(2,1500);
 const before=human.profile.rating;
 const cpu=await h.join(human,{allowRatedCpu:true,lowerOnly:true});
 assert.equal(cpu.state.queueRatedCpu,true);assert.equal(cpu.state.ratedCpu,true);
 let r=await h.select(cpu,cpu.state);assert.equal(r.status,200);assert.equal(r.data.phase,'battle');
 const old=r.data;
 // Play one full turn so replacing a CPU game also discards real play logs.
 const action=old.allowed.find(x=>x.kind==='move');
 r=await h.req('/action',{action,revision:old.revision,matchId:old.matchId},cpu.token);
 assert.equal(r.status,200);assert.notEqual(r.data.phase,'finished');
 const current=r.data;
 const newcomer=await h.join(other);
 const pvp=await h.state(cpu),opp=await h.state(newcomer);
 assert.equal(pvp.matchId,opp.matchId);assert.notEqual(pvp.matchId,current.matchId);
 assert.equal(pvp.queueRatedCpu,false);assert.equal(pvp.ratedCpu,false);assert.equal(pvp.phase,'selection');
 assert.equal(pvp.selected,false);assert.deepEqual(pvp.selection,[]);
 assert.equal(human.profile.rating,before);assert.equal(h.profiles.history(human.key).records.length,0);assert.equal(h.archives.length,0);
 // A stale selection with a coincident revision, move, or surrender is harmless.
 r=await h.req('/select',{ids:ids.slice(0,3),revision:pvp.revision,matchId:old.matchId},cpu.token);
 assert.equal(r.data.matchId,pvp.matchId);assert.equal(r.data.selected,false);
 r=await h.req('/action',{action,revision:pvp.revision,matchId:old.matchId},cpu.token);
 assert.equal(r.data.matchId,pvp.matchId);assert.equal(r.data.phase,'selection');
 r=await h.leave(cpu,old);assert.equal(r.data.matchChanged,true);assert.equal(r.data.state.matchId,pvp.matchId);
 assert.equal((await h.state(cpu)).phase,'selection');assert.equal(human.profile.rating,before);
 r=await h.select(cpu,pvp);assert.equal(r.data.selected,true);
});
test('both sides must accept rating range even if they are already playing CPU',async t=>{
 const h=await harness(t);
 const a=await h.join(h.player(1,2000),{allowRatedCpu:true,lowerOnly:true});
 const b=await h.join(h.player(2,2500),{allowRatedCpu:true});
 assert.equal(b.state.queueRatedCpu,true);assert.equal((await h.state(a)).matchId,a.state.matchId);
 const c=await h.join(h.player(3,1500),{lowerOnly:true});
 assert.equal((await h.state(c)).phase,'queue');
 assert.equal((await h.state(a)).matchId,a.state.matchId);
 const d=await h.join(h.player(4,1500));
 assert.equal((await h.state(a)).matchId,(await h.state(d)).matchId);
 assert.equal((await h.state(a)).ratedCpu,false);
 assert.equal((await h.state(b)).matchId,b.state.matchId);
 assert.equal((await h.state(c)).phase,'queue');
});
test('completed or surrendered CPU battle settles normally and no longer waits for PvP',async t=>{
 const h=await harness(t),p=h.player(1,2200,'アルラ');
 const before=p.profile.rating,a=await h.join(p,{allowRatedCpu:true});
 const r=await h.leave(a,a.state);
 assert.equal(r.data.result.winner,1);
 assert.equal(p.profile.rating,before+cpuRatingChange(before,1));
 assert.equal(h.profiles.history(p.key).records.length,1);
 assert.equal(h.archives.length,1);assert.equal(h.archives[0].mode,'cpu');
 const b=await h.join(h.player(2,1500));assert.equal((await h.state(b)).phase,'queue');
});
test('standalone rated CPU is rejected even with a profile; private rooms cannot opt in',async t=>{
 const h=await harness(t),p=h.player(1,2000);
 assert.equal((await h.req('/queue',{party,profileKey:p.key,ratedCpu:true})).status,400);
 assert.equal((await h.req('/queue',{party,profileKey:p.key,allowRatedCpu:true,ratedCpu:true})).status,400);
 assert.equal((await h.req('/queue',{party,profileKey:p.key,allowRatedCpu:true,code:'TEST'})).status,400);
 assert.equal((await h.req('/queue',{party,allowRatedCpu:true})).status,400);
 // Invalid direct requests must not reserve a session or prevent real matchmaking.
 const a=await h.join(p,{allowRatedCpu:true});
 assert.equal(a.state.queueRatedCpu,true);assert.equal(a.state.ratedCpu,true);
 const b=await h.join(h.player(2,1500));
 assert.equal((await h.state(b)).ratedCpu,false);
 assert.equal((await h.state(a)).matchId,(await h.state(b)).matchId);
});
test('expired CPU turn cannot escape loss by pairing a newcomer',async t=>{
 let now=100000;
 const h=await harness(t,{clock:()=>now,turnMs:1000,disconnectMs:100000});
 const p=h.player(1,2300);
 const before=p.profile.rating,a=await h.join(p,{allowRatedCpu:true});
 const s=(await h.select(a,a.state)).data;assert.equal(s.phase,'battle');
 now+=1001;
 const b=await h.join(h.player(2,1500));
 assert.equal((await h.state(b)).phase,'queue');
 const done=await h.state(a);assert.equal(done.phase,'finished');assert.equal(done.result.reason,'時間切れ');
 assert.equal(p.profile.rating,before+cpuRatingChange(before,1));
});
