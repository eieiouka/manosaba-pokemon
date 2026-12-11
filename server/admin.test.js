import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
import {createPresence} from './admin.js';

test('presence counts only active tabs and expires without collecting account identifiers',()=>{
 let now=0;const p=createPresence(()=>now);const id='12345678-1234-1234-1234-123456789abc';
 assert(p.update({id,mode:'cpu',seq:1}));assert.equal(p.counts().cpuActive,1);
 assert(p.update({id,mode:'hidden',seq:2}));assert.equal(p.counts().connected,0);
 assert(p.update({id,mode:'cpu',seq:1}));assert.equal(p.counts().cpuActive,0);
 assert(p.update({id,mode:'cpu',seq:3}));now=45000;assert.equal(p.counts().connected,0);
 assert.equal(p.update({id:'bad',mode:'cpu',seq:1}),false);
});
test('admin protects user records, does not expose account keys and has a read-only live endpoint',async t=>{
 const profiles=createProfiles();const key='a'.repeat(64);profiles.register(key,'試験ユーザー');
 const server=createServer({profiles,adminPassword:'test-admin-password-123'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 const auth={Authorization:'Bearer test-admin-password-123'};
 assert.equal((await fetch(root+'/admin/users')).status,401);
 assert.equal((await fetch(root+'/admin/history')).status,401);
 assert.equal((await fetch(root+'/admin/live',{headers:auth,method:'POST'})).status,405);
 const users=await (await fetch(root+'/admin/users',{headers:auth})).json();
 assert.equal(users.users[0].nickname,'試験ユーザー');assert(!JSON.stringify(users).includes(key));
 assert.deepEqual(Object.keys(users.users[0]).sort(),['draws','historyCount','losses','nextRating','nickname','rank','rating','wins'].sort());
 const history=await (await fetch(root+'/admin/history?nickname='+encodeURIComponent('試験ユーザー'),{headers:auth})).json();assert.deepEqual(history.records,[]);
 assert.equal((await fetch(root+'/admin/live',{headers:auth})).status,200);
});

test('admin endpoints remain disabled without a configured password',async t=>{
 const server=createServer({adminPassword:''});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 assert.equal((await fetch(root+'/admin')).status,200);
 assert.equal((await fetch(root+'/admin/live',{headers:{Authorization:'Bearer any-password'}})).status,503);
 assert.equal((await fetch(root+'/admin/users')).status,503);
});

test('admin archive saves both submitted six-character loadouts, keeps them out of player history and survives restart',async t=>{
 let saved;
 const profiles=createProfiles(null,db=>saved=db);
 const A='b'.repeat(64),B='c'.repeat(64);
 profiles.register(A,'記録A');profiles.register(B,'記録B');
 const server=createServer({profiles,adminPassword:'test-admin-password-123'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 async function post(path,body,token){const res=await fetch(root+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});assert.equal(res.status,200,path);return res.json()}
 const a=['ema','sherry','hanna','hiro','margo','nanoka'],b=['anan','miria','noa','reia','arisa','coco'];
 const left=await post('/queue',{profileKey:A,party:{ids:a,loadouts:{ema:{moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash'}}}});
 const right=await post('/queue',{profileKey:B,party:{ids:b}});
 await post('/select',{ids:a.slice(0,3),revision:0},left.token);
 await post('/select',{ids:b.slice(0,3),revision:0},right.token);
 await post('/leave',{},right.token);
 assert.equal((await fetch(root+'/admin/history')).status,401);
 const auth={Authorization:'Bearer test-admin-password-123'};
 const result=await (await fetch(root+'/admin/history',{headers:auth})).json();
 assert.equal(result.records.length,1);assert.equal(result.records[0].participants.length,2);
 const record=result.records[0].participants.find(p=>p.player==='記録A');
 assert.equal(record.ownBuilds.length,6);
 assert.deepEqual(record.ownBuilds[0],{id:'ema',moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash',itemName:'きあいのタスキ'});
 const personal=await post('/history',{profileKey:A});
 assert(!Object.hasOwn(personal.records[0],'ownBuilds'));
 assert(!JSON.stringify(result).includes(A)&&!JSON.stringify(result).includes(B));
 const restored=createProfiles(structuredClone(saved));
 assert.deepEqual(restored.adminHistory().records,result.records);
});
