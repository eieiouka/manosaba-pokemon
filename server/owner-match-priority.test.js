import test from 'node:test';
import assert from 'node:assert/strict';
import {headToHead,metaCharacters,ownerPriorityScore} from './owner-match-priority.js';
import {findWaitingPair} from './matchmaking.js';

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
const pilot=entry({nickname:ownerName,rating:2000});
const first=entry({nickname:'先着',rating:1700});
const next=entry({nickname:'後着',rating:1800},weakIds);
test('priority picks the earliest eligible opponent without scoring their team',()=>{
 assert.deepEqual(findWaitingPair([first,next,pilot]),[0,2]);
 assert.deepEqual(findWaitingPair([first,pilot,next]),[0,1]);
});
test('both rating choices still apply and other players keep FIFO',()=>{
 const limited={...pilot,lowerOnly:true};
 const higher=entry({nickname:'上位',rating:2500});
 assert.equal(findWaitingPair([limited,higher]),null);
 assert.equal(findWaitingPair([limited,{...first,lowerOnly:true}]),null);
 assert.deepEqual(findWaitingPair([limited,higher,first]),[0,2]);
 assert.deepEqual(findWaitingPair([first,next,higher]),[0,1]);
 assert.deepEqual(findWaitingPair([first,next,pilot].map(p=>({...p,code:'ROOM'}))),[0,1]);
});
