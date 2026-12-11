import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
import {createPresence} from './admin.js';
import {openPersistence} from './persistence.js';
import {validHistory} from './history.js';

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
 assert.equal((await fetch(root+'/admin/usage')).status,401);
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
 assert.equal((await fetch(root+'/admin/usage')).status,503);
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
 const training={points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]};
 const left=await post('/queue',{profileKey:A,party:{ids:a,training:{ema:training},loadouts:{ema:{moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash'}}}});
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
 assert.deepEqual(record.ownBuilds[0],{id:'ema',moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash',itemName:'きあいのタスキ',...training});
 const personal=await post('/history',{profileKey:A});
 assert(!Object.hasOwn(personal.records[0],'ownBuilds'));
 const publicUsage=await (await fetch(root+'/usage')).json();
 assert(publicUsage.characters.every(c=>!Object.hasOwn(c,'trainingSpreads')&&!Object.hasOwn(c,'trainingSamples')));
 const adminResponse=await fetch(root+'/admin/usage',{headers:auth});
 assert.equal(adminResponse.status,200);assert.match(adminResponse.headers.get('Cache-Control'),/private, no-store/);
 const usage=await adminResponse.json(),ema=usage.characters.find(c=>c.id==='ema');
 assert.equal(ema.trainingSamples,1);
 assert.deepEqual(ema.trainingSpreads,[{...training,count:1,rate:100}]);
 assert.equal(usage.characters.find(c=>c.id==='hiro').trainingSamples,0);
 assert(!JSON.stringify(usage).includes(A)&&!JSON.stringify(usage).includes('記録A'));
 assert(!JSON.stringify(result).includes(A)&&!JSON.stringify(result).includes(B));
 const restored=createProfiles(structuredClone(saved));
 assert.deepEqual(restored.adminHistory().records,result.records);
 assert.deepEqual(restored.adminUsage(),usage);
 // A future restore must reject malformed archived training, while old
 // archives without either field remain readable and do not invent samples.
 const corrupted=structuredClone(record);corrupted.ownBuilds[0].points[0]=33;
 assert.equal(validHistory([corrupted]),false);
 const legacy=structuredClone(saved);
 for(const p of Object.values(legacy.players))for(const r of p.history??[])for(const b of r.ownBuilds??[]){delete b.points;delete b.nature}
 const old=createProfiles(legacy).adminHistory();
 assert(old.records.every(r=>r.participants.every(p=>p.ownBuilds.every(b=>!Object.hasOwn(b,'points')&&!Object.hasOwn(b,'nature')))));
});

test('training statistics can initialize persistent profiles as the first admin request',async t=>{
 let loads=0;
 const storage=openPersistence(async(_url,options)=>{
  const body=JSON.parse(options.body);assert.equal(body.action,'load');loads++;
  return new Response(JSON.stringify({data:{version:1,players:{},usage:{version:1,matches:0,characters:{},recoveryFiltered:true}},etag:'training-stats-test'}),{status:200});
 });
 const server=createServer({...storage,adminPassword:'test-admin-password-123'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/admin/usage',{headers:{Authorization:'Bearer test-admin-password-123'}});
 assert.equal(res.status,200);assert.equal(loads,1);
 const data=await res.json();assert.equal(data.matches,0);assert(data.characters.every(c=>c.trainingSamples===0&&c.trainingSpreads.length===0&&c.averagePoints===null));
});
