import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles,profileView} from './profiles.js';
import {normalizeParty} from './index.js';

const ownerKey='a'.repeat(64),opponentKey='b'.repeat(64);
const ids=['ema','sherry','hanna','hiro','margo','nanoka'];
const party=normalizeParty({ids});

function fixture(){
 let saved,fail=false;
 const profiles=createProfiles(null,data=>{
  if(fail)throw Error('synthetic persistence failure');
  saved=structuredClone(data);
 });
 const owner=profiles.register(ownerKey,'計画性のないナノカちゃん');
 const opponent=profiles.register(opponentKey,'対戦相手');
 const match=(extra={})=>({id:'exception-cycle-match',rated:true,
  players:[{profile:owner,party,code:''},{profile:opponent,party,code:''}],
  selections:[ids.slice(0,3),ids.slice(0,3)],state:null,...extra});
 return {profiles,owner,opponent,match,snapshot:()=>structuredClone(saved),failSave:value=>{fail=value;}};
}

for(const value of [false,true]){
 test(`private exception ${value} is durable, reused and absent from profile projections`,()=>{
  const f=fixture();let calls=0;
  assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>{calls++;return value;}),value);
  assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>{calls++;return !value;}),value);
  assert.equal(calls,1);
  const restored=createProfiles(JSON.parse(JSON.stringify(f.snapshot())));
  assert.equal(restored.getAvoidedMatchException(restored.get(ownerKey),()=>assert.fail('restored result must not be drawn again')),value);
  assert(!Object.hasOwn(profileView(f.owner),'avoidedMatchException'));
  assert(!JSON.stringify(f.profiles.adminUsers()).includes('avoidedMatchException'));
 });
}

test('initial exception save failure rolls back its field before a later retry',()=>{
 const f=fixture();
 f.failSave(true);
 assert.throws(()=>f.profiles.getAvoidedMatchException(f.owner,()=>true),/synthetic persistence failure/);
 assert.equal(Object.hasOwn(f.owner,'avoidedMatchException'),false);
 f.failSave(false);
 assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>false),false);
 assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>assert.fail('a stored false value is still a completed draw')),false);
});

test('private, maintenance, excluded and ID-less settlements preserve the owner exception',()=>{
 for(const kind of ['private','maintenance','excluded','idless']){
  const f=fixture();
  f.profiles.getAvoidedMatchException(f.owner,()=>false);
  const match=f.match();
  let winner=0,reason='降参';
  if(kind==='private'){match.rated=false;match.players.forEach(p=>{p.code='ROOM';});}
  if(kind==='maintenance'){match.maintenanceDraw=true;winner=2;reason='アップデート';}
  if(kind==='excluded')match.recordExcluded=true;
  if(kind==='idless')delete match.id;
  f.profiles.settle(match,winner,{finishedAt:1000,reason});
  assert.equal(f.owner.avoidedMatchException,false,kind);
  assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>assert.fail(kind+' must not renew the exception')),false);
 }
});

test('successful ranked settlement clears the cycle once and retries cannot clear its replacement',()=>{
 const f=fixture(),match=f.match(),completion={finishedAt:1000,reason:'降参'};
 f.profiles.getAvoidedMatchException(f.owner,()=>false);
 f.profiles.settle(match,0,completion);
 assert.equal(Object.hasOwn(f.owner,'avoidedMatchException'),false);
 assert.equal(f.profiles.getAvoidedMatchException(f.owner,()=>true),true);
 f.profiles.settle(match,0,completion);
 assert.equal(f.owner.avoidedMatchException,true);
 f.profiles.settle({...match,settled:false,changes:undefined},0,completion);
 assert.equal(f.owner.avoidedMatchException,true,'a restored duplicate result is also idempotent');
});

test('ranked settlement save failure restores the current exception together with the result',()=>{
 const f=fixture(),match=f.match(),completion={finishedAt:1000,reason:'降参'};
 f.profiles.getAvoidedMatchException(f.owner,()=>true);
 const before=profileView(f.owner);
 f.failSave(true);
 assert.throws(()=>f.profiles.settle(match,0,completion),/synthetic persistence failure/);
 assert.equal(f.owner.avoidedMatchException,true);
 assert.deepEqual(profileView(f.owner),before);
 f.failSave(false);
 f.profiles.settle(match,0,completion);
 assert.equal(Object.hasOwn(f.owner,'avoidedMatchException'),false);
});
