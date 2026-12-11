import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createEmptyParty,saveParty,savePartyName,setActivePartySlot,exportPartyBundle,importPartyBundle,PARTY_SLOT_COUNT} from '../src/build-storage.js';

test('device transfer keeps identity and partial party, expires and consumes codes once',async t=>{
 let now=1000;
 const server=createServer({clock:()=>now});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 async function call(path,body,status=200){
  const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(r.status,status,path);return r.json();
 }
 const key='a'.repeat(64),other='b'.repeat(64),party=createEmptyParty();
 party.ids=['ema','sherry'];party.loadouts.ema.moves=['ムーンフォース',null,'まもる',null];party.loadouts.ema.item='sash';
 party.training.ema.points=[32,0,0,32,2,0];
 await call('/transfer/create',{profileKey:other,party},404);
 await call('/profile',{profileKey:key,nickname:'引継テスト'});
 await call('/transfer/create',{profileKey:key,party:{ids:['invalid']}},400);
 const first=await call('/transfer/create',{profileKey:key,party});
 assert.match(first.code,/^[a-f0-9]{20}$/);
 const next=await call('/transfer/create',{profileKey:key,party});
 await call('/transfer/redeem',{code:first.code},404);
 const copied=await call('/transfer/redeem',{code:next.code.toUpperCase().match(/.{1,4}/g).join('-')});
 assert.equal(copied.profileKey,key);assert.equal(copied.profile.nickname,'引継テスト');
 assert.deepEqual(copied.party,party);assert.equal(copied.profile.rating,1000);
 await call('/transfer/redeem',{code:next.code},404);
 assert.deepEqual((await call('/profile',{profileKey:key})).profile,copied.profile);
 const expired=await call('/transfer/create',{profileKey:key,party});now=expired.expiresAt;
 await call('/transfer/redeem',{code:expired.code},404);
 assert.equal((await call('/profile',{profileKey:key})).profile.nickname,'引継テスト');
});

const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
test('transfer all nine named party slots and the active slot',async t=>{
 const source=memory(),target=memory();
 for(let slot=1;slot<=PARTY_SLOT_COUNT;slot++){
  const party=createEmptyParty();party.ids=[slot%2?'ema':'sherry'];party.loadouts.ema.moves=['ムーンフォース',null,'まもる',null];
  party.training.ema.points=[slot,0,0,0,0,0];party.loadouts.ema.item='sash';
  saveParty(party,source,slot);savePartyName(slot,'構築'+slot+'の名前',source);
 }
 setActivePartySlot(6,source);setActivePartySlot(2,target);
 const bundle=exportPartyBundle(source);
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,body,status=200)=>{const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,status,path);return r.json()};
 const key='c'.repeat(64);
 await call('/profile',{profileKey:key,nickname:'9枠テスト'});
 const bad=structuredClone(bundle);bad.slots[8].slot=1;await call('/transfer/create',{profileKey:key,partyBundle:bad},400);
 const {code}=await call('/transfer/create',{profileKey:key,partyBundle:bundle});
 const redeemed=await call('/transfer/redeem',{code});
 assert.equal(redeemed.profileKey,key);assert.deepEqual(redeemed.partyBundle,bundle);
 importPartyBundle(redeemed.partyBundle,target);assert.deepEqual(exportPartyBundle(target),bundle);
 await call('/transfer/redeem',{code},404);
 const before=exportPartyBundle(target);assert.throws(()=>importPartyBundle(bad,target));assert.deepEqual(exportPartyBundle(target),before);
});
