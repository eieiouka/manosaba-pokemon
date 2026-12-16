import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';

const id=n=>'12345678-1234-1234-1234-'+String(n).padStart(12,'0');
async function start(t,options={}){
 const server=createServer({...options,adminPassword:''});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 const request=(path,body,token)=>fetch(root+path,{
  method:body===undefined?'GET':'POST',
  headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
  body:body===undefined?undefined:JSON.stringify(body)
 });
 const call=async(path,body,token)=>{
  const response=await request(path,body,token);
  assert.equal(response.status,200,path);
  assert.match(response.headers.get('cache-control'),/no-store/);
  return response.json();
 };
 return {request,call};
}

test('public presence reports one total covering every screen without mode or account details',async t=>{
 const {call}=await start(t);
 assert.deepEqual(await call('/presence'),{total:0});
 const modes=['title','builder','cpu-screen','cpu','online'];
 for(const [i,mode] of modes.entries()){
  assert.deepEqual(await call('/presence',{id:id(i),mode,seq:1}),{ok:true,total:i+1});
 }
 // The public response is deliberately smaller than the authenticated admin view.
 assert.deepEqual(await call('/presence'),{total:5});
});

test('screen changes, hidden tabs, stale pings and expiration keep the public total accurate',async t=>{
 let now=0;
 const {call}=await start(t,{clock:()=>now});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'title',seq:1}),{ok:true,total:1});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'builder',seq:2}),{ok:true,total:1});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'cpu',seq:3}),{ok:true,total:1});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'hidden',seq:4}),{ok:true,total:0});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'cpu',seq:3}),{ok:true,total:0});
 assert.deepEqual(await call('/presence'),{total:0});
 assert.deepEqual(await call('/presence',{id:id(1),mode:'online',seq:5}),{ok:true,total:1});
 now=44999;assert.deepEqual(await call('/presence'),{total:1});
 now=45000;assert.deepEqual(await call('/presence'),{total:0});
});

test('queueing and matching do not count the same visitors a second time',async t=>{
 const {call}=await start(t);
 await call('/presence',{id:id(1),mode:'online',seq:1});
 await call('/presence',{id:id(2),mode:'online',seq:1});
 const party={ids:['ema','sherry','hanna','hiro','margo','nanoka']};
 const first=await call('/queue',{party,code:'COUNT123'});
 assert.deepEqual(await call('/presence'),{total:2});
 const second=await call('/queue',{party,code:'COUNT123'});
 assert.equal((await call('/state',undefined,first.token)).phase,'selection');
 assert.equal((await call('/state',undefined,second.token)).phase,'selection');
 assert.deepEqual(await call('/presence'),{total:2});
});

test('invalid presence updates cannot add visitors or expose private information',async t=>{
 const {call,request}=await start(t);
 await call('/presence',{id:id(1),mode:'title',seq:1});
 for(const body of [
  {id:'not-an-id',mode:'title',seq:1},
  {id:id(2),mode:'unknown-screen',seq:1},
  {id:id(2),mode:'cpu',seq:0}
 ]){
  const response=await request('/presence',body);
  assert.equal(response.status,400);
  assert.deepEqual(await response.json(),{error:'不正な接続情報'});
 }
 assert.deepEqual(await call('/presence'),{total:1});
});
