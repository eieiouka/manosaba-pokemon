import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createAdmin} from './admin.js';
import {oneNight,nightPopulation} from '../hub/onenight-match.mjs';

test('admin live includes human-only werewolf presence behind the existing authentication',async t=>{
 const password='test-admin-live-password';
 const profileKey='c7'.repeat(32);
 const admin=createAdmin({password,live:()=>({now:Date.now(),connected:7,waiting:3,title:2})});
 const server=createServer(async(req,res)=>{
  if(req.url==='/onenight-api')return oneNight(req,res);
  if(!await admin(req,res))res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port;
 const headers={Authorization:'Bearer '+password};
 const presence=atTitle=>fetch(root+'/onenight-api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'presence',profileKey,atTitle})});
 t.after(async()=>{await presence(false);await new Promise(resolve=>server.close(resolve))});

 assert.equal((await fetch(root+'/admin/live')).status,401);
 assert.equal((await fetch(root+'/admin/live',{headers:{Authorization:'Bearer wrong-password'}})).status,401);
 assert.equal((await fetch(root+'/admin/live',{headers,method:'POST'})).status,405);
 assert.equal((await presence(true)).status,200);

 const response=await fetch(root+'/admin/live',{headers});
 assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const data=await response.json();
 assert.equal(data.connected,7,'Pokemon metrics keep their existing meaning');
 assert.equal(data.waiting,3);
 assert.equal(data.title,2);
 assert.deepEqual(data.onenight,{waiting:0,playing:0,viewingResult:0,title:1,total:1,tables:0});
 assert(Object.values(data.onenight).every(v=>Number.isSafeInteger(v)&&v>=0));
 assert(!JSON.stringify(data).includes(profileKey),'live metrics contain no account keys');
 assert.deepEqual(data.onenight,nightPopulation(),'reading the admin endpoint does not change presence');

 await presence(false);
 const cleared=await (await fetch(root+'/admin/live',{headers})).json();
 assert.equal(cleared.onenight.title,0);
 assert.equal(cleared.onenight.total,0);
});
