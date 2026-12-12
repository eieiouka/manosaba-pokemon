import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openPersistence} from './persistence.js';

test('persistence confirms ownership once, orders writes and restores after restart',async()=>{
 let store,data=null,etag=null,commits=0;
 const send=async(url,{headers,body})=>{
  assert.equal(url,'https://manosaba-pokemon.vercel.app/api/profile-store');
  const proof={'x-request-digest':createHash('sha256').update(body).digest('hex'),authorization:headers.authorization};
  const check=async headers=>{
   let code;
   await store.handlePersistence({url:'/internal/prove',method:'POST',headers},{writeHead(status){code=status},end(){}});
   return code;
  };
  assert.equal(await check({...proof,'x-request-digest':'bad'}),403);
  assert.equal(await check(proof),204);
  assert.equal(await check(proof),403);
  const request=JSON.parse(body);
  if(request.action==='load')return Response.json({data,etag});
  if(request.action==='backup'){
   assert.deepEqual(request.snapshot.states.previous,data);
   return Response.json({digest:createHash('sha256').update(JSON.stringify(request.snapshot)).digest('hex')});
  }
  assert.equal(request.action,'save');
  assert.equal(request.etag,etag);
  commits++;
  etag='v'+commits;data=request.db;
  return Response.json({etag});
 };
 async function start(){
  store=openPersistence(send);
  await store.handlePersistence({url:'/profile',method:'POST'},{});
 }
 await start();
 const key='d'.repeat(64),second='e'.repeat(64);
 const a=store.profiles.register(key,'藤'),b=store.profiles.register(second,'花');
 const match={rated:true,players:[{profile:a},{profile:b}]};
 store.profiles.settle(match,0);
 store.profiles.settle(match,0);
 assert(await store.flush());
 assert(!JSON.stringify(data).includes(key));
 await start();
 assert.equal(store.profiles.get(key).rating,1022);
 assert.equal(store.profiles.get(second).rating,984);
 assert.equal(store.profiles.get(second).losses,1);
});
test('a storage outage must not initialize a blank ranked database',async()=>{
 const store=openPersistence(async()=>new Response(null,{status:503}));
 await assert.rejects(store.handlePersistence({url:'/profile',method:'POST'},{}));
 assert.equal(store.profiles.register,undefined);
});
test('the authenticated saved-party route initializes persistence and refuses an unavailable store',async()=>{
 let loads=0;
 const store=openPersistence(async(url,{body})=>{
  assert.equal(JSON.parse(body).action,'load');loads++;
  return Response.json({data:null,etag:null});
 });
 await store.handlePersistence({url:'/admin/parties?offset=0',method:'GET'},{});
 assert.equal(loads,1);assert.deepEqual(store.profiles.adminParties(),{total:0,offset:0,records:[]});
 const unavailable=openPersistence(async()=>new Response(null,{status:503}));
 await assert.rejects(unavailable.handlePersistence({url:'/admin/parties',method:'GET'},{}));
 assert.equal(unavailable.profiles.adminParties,undefined);
});
