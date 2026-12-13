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

test('cloud writer takeover fences a stale saver and archives pending records instead of retrying forever',async()=>{
 let db={version:1,players:{}},etag='v0',next=0,backups=[],retire=0;
 const send=async(url,{body})=>{
  const req=JSON.parse(body);
  if(req.action==='claim-writer'){
   db={...db,writerToken:req.writerToken};
   etag='v'+(++next);
   return Response.json({data:structuredClone(db),etag});
  }
  if(req.action==='load')return Response.json({data:structuredClone(db),etag});
  if(req.action==='backup'){
   backups.push(req.snapshot);
   return Response.json({digest:createHash('sha256').update(JSON.stringify(req.snapshot)).digest('hex')});
  }
  if(req.action==='save'){
   if(req.db.writerToken!==db.writerToken)return Response.json({error:'stale_writer'},{status:409});
   if(req.baseDigest!==createHash('sha256').update(JSON.stringify(db)).digest('hex'))
    return Response.json({error:'snapshot_conflict'},{status:409});
   db=structuredClone(req.db);etag='v'+(++next);
   return Response.json({etag});
  }
  throw Error('Unexpected action '+req.action);
 };
 const old=openPersistence(send,{claimWriter:true,onStaleWriter:()=>{retire++}});
 await old.initialize();
 const oldToken=db.writerToken;
 const newInstance=openPersistence(send,{claimWriter:true});
 await newInstance.initialize();
 assert.notEqual(db.writerToken,oldToken);
 assert.notEqual(newInstance.profiles.get,undefined);
 const before=structuredClone(db);
 old.profiles.register('a'.repeat(64),'競合中');
 assert.equal(await old.flush(),false);
 assert.equal(retire,1);
 assert.deepEqual(db,before,'old writer cannot change the active snapshot');
 assert(backups.some(s=>s.states.pending?.players&&Object.values(s.states.pending.players).some(p=>p.nickname==='競合中')),
  'every failed update must be privately recoverable');
 assert.equal(backups.length>=1,true);
});

test('one transient profile-store read timeout recovers without clearing the ladder',async()=>{
 let reads=0;
 const stored={version:1,players:{}};
 const send=async(url,{body})=>{
  const req=JSON.parse(body);
  if(req.action==='load'){
   reads++;
   if(reads===1)throw Object.assign(Error('The operation was aborted due to timeout'),{name:'TimeoutError'});
   return Response.json({data:stored,etag:'v1'});
  }
  if(req.action==='backup')return Response.json({digest:createHash('sha256').update(JSON.stringify(req.snapshot)).digest('hex')});
  if(req.action==='save')return Response.json({etag:'v2'});
  throw Error('Unexpected action: '+req.action);
 };
 const store=openPersistence(send);
 await store.initialize();
 assert.equal(reads,2);
 assert.equal(typeof store.profiles.register,'function');
});

test('a transient read failure never makes an empty ladder authoritative',async()=>{
 let reads=0;
 const store=openPersistence(async(url,{body})=>{
  assert.equal(JSON.parse(body).action,'load');
  reads++;
  return new Response(null,{status:503});
 });
 await assert.rejects(store.initialize(),/Snapshot HTTP 503/);
 assert.equal(reads,2);
 assert.equal(store.profiles.register,undefined);
});
