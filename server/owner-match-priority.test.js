import test from 'node:test';
import assert from 'node:assert/strict';
import {headToHead,metaCharacters,ownerPriorityScore} from './owner-match-priority.js';
import {findWaitingPair,ratingMatchChance,ratingMatchRoll} from './matchmaking.js';
import {createProfiles} from './profiles.js';

const ownerName='計画性のないナノカちゃん';
const metaIds=['hiro','noa','sherry','nanoka','coco'];
const otherIds=['ema','anan','margo','meruru','miria','reia','hanna','arisa'];
const ownIds=[...metaIds,'ema'];
const weakIds=otherIds.slice(0,6);
const otherName='相手';
const row=(id,outcome,extra={})=>({
 id,finishedAt:Number(id.replace(/\D/g,''))||1,mode:'ranked',outcome,reason:'対戦終了',turns:4,
 opponent:{nickname:otherName},ownTeam:ownIds,opponentTeam:weakIds,...extra
});
const mirror=r=>({...r,outcome:r.outcome==='win'?'loss':r.outcome==='loss'?'win':'draw',
 opponent:{nickname:ownerName},ownTeam:r.opponentTeam,opponentTeam:r.ownTeam});
const owner={nickname:ownerName,history:[row('m1','win'),row('m2','win'),row('m3','win'),
 row('m4','loss'),row('m5','win'),row('m6','win',{reason:'アップデート'}),row('m7','win',{turns:0}),row('m8','win',{mode:'private'})]};
const opponent={nickname:otherName,history:owner.history.map(mirror)};
const meta=new Set(metaIds);
const clock=1000000;

test('head-to-head deduplicates both accounts and ignores non-battles, private games and update draws',()=>{
 assert.deepEqual(headToHead(owner,opponent),{games:5,wins:4,winRate:.8});
 const withOlder={...opponent,history:[...opponent.history,mirror(row('m9','loss'))]};
 assert.deepEqual(headToHead(owner,withOlder),{games:6,wins:4,winRate:4/6});
 const renamed={...opponent,nickname:'改名'};
 assert.deepEqual(headToHead(owner,renamed),{games:5,wins:4,winRate:.8});
});

test('sufficient high winning history or few meta members qualify; a tiny sample and an ordinary meta party do not',()=>{
 const history=ownerPriorityScore(owner,opponent,ownIds,meta);
 const unplayed={nickname:'初対戦',history:[]};
 const offMeta=ownerPriorityScore(owner,unplayed,weakIds,meta);
 assert(history>0);
 assert(offMeta>0);
 assert(ownerPriorityScore(owner,opponent,weakIds,meta)>history);
 assert.equal(ownerPriorityScore(owner,unplayed,ownIds,meta),0);
 assert.equal(ownerPriorityScore({...owner,history:[]},{...opponent,history:opponent.history.slice(0,2)},ownIds,meta),0);
 assert.equal(ownerPriorityScore(owner,unplayed,weakIds,new Set()),0);
 assert.equal(ownerPriorityScore(owner,unplayed,[...metaIds.slice(0,3),...otherIds.slice(0,3)],meta),0);
 assert(ownerPriorityScore(owner,unplayed,[...metaIds.slice(0,2),...otherIds.slice(0,4)],meta)>0);
});

test('current meta uses the latest 100 submitted team samples, not lifetime counters or an insufficient sample',()=>{
 const sample=(preview,selected)=>({teams:[{preview,selected:selected.map(id=>({id}))},{preview,selected:selected.map(id=>({id}))}]});
 const recent=Array.from({length:100},(_,i)=>{
  const preview=[...metaIds,otherIds[i%otherIds.length]];
  return sample(preview,metaIds.slice(0,3));
 });
 const stale=Array.from({length:200},()=>sample(weakIds,weakIds.slice(0,3)));
 assert.deepEqual(metaCharacters({recent100:[...stale,...recent]}),meta);
 assert.equal(metaCharacters({recent100:recent.slice(0,19)}).size,0);
 assert.equal(metaCharacters({characters:{hiro:{included:10000}}}).size,0);
});

function entry(profile,partyIds=ownIds){
 return {profile,party:{ids:partyIds},code:''};
}
const pilot={...entry(owner),matchPreference:{ratingSeed:.5,allowAvoided:false,expiresAt:0}};
const stranger=entry({nickname:'別人',history:[]});
const favored=entry(opponent,weakIds);
const options={now:clock,ratingIdentity:p=>p.nickname,ownerPriorities:new Map([[favored,30]])};
test('preferred candidate can pair with the owner before two older compatible waiters',()=>{
 assert.deepEqual(findWaitingPair([stranger,favored,pilot],options),[1,2]);
 assert.deepEqual(findWaitingPair([stranger,pilot,favored],options),[1,2]);
});

test('priority never overrides rating restrictions or manual rejection, and ordinary players remain FIFO',()=>{
 const badSeed=Array.from({length:100},(_,i)=>i/100).find(seed=>ratingMatchRoll(seed,opponent.nickname,clock)>=ratingMatchChance(1));
 const actualPilot={...pilot,matchPreference:{...pilot.matchPreference,ratingSeed:badSeed}};
 const ratingPositions=new Map([[opponent,1]]);
 assert.equal(findWaitingPair([actualPilot,favored],{...options,ratingPositions}),null);
 assert.deepEqual(findWaitingPair([actualPilot,favored,stranger],{...options,ratingPositions}),[0,2]);
 assert.equal(findWaitingPair([pilot,favored],{...options,avoids:(a,b)=>a===owner&&b===opponent||a===opponent&&b===owner}),null);
 assert.deepEqual(findWaitingPair([stranger,favored,entry({nickname:'三人目'})],options),[0,1]);
});
test('profile-side scoring is private, operates on the actual queued six, and is disabled outside owner ranked queue',()=>{
 const profiles=createProfiles();
 const a=profiles.register('a'.repeat(64),ownerName);
 const b=profiles.register('b'.repeat(64),otherName);
 a.history=owner.history;
 b.history=opponent.history;
 const first=entry(a),second=entry(b,weakIds);
 assert(profiles.ownerMatchPriorities(first,[first,second]).get(second)>0);
 assert.equal(profiles.ownerMatchPriorities(second,[first,second]).size,0);
 assert.equal(profiles.ownerMatchPriorities({...first,code:'ROOM'},[first,second]).size,0);
 assert(!JSON.stringify(profiles.adminUsers()).includes('ownerMatchPriorities'));
});
