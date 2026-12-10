import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createEmptyParty} from '../src/build-storage.js';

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
