import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './index.js';
import {createProfiles} from './profiles.js';
import {createPresence} from './admin.js';
import {validHistory} from './history.js';
import {createHash} from 'node:crypto';
import {createEmptyParty,exportPartyBundle,saveParty,setActivePartySlot} from '../src/build-storage.js';

test('presence counts only active tabs and expires without collecting account identifiers',()=>{
 let now=0;const p=createPresence(()=>now);const id='12345678-1234-1234-1234-123456789abc';
 assert(p.update({id,mode:'cpu',seq:1}));assert.equal(p.counts().cpuActive,1);
 assert(p.update({id,mode:'hidden',seq:2}));assert.equal(p.counts().connected,0);
 assert(p.update({id,mode:'cpu',seq:1}));assert.equal(p.counts().cpuActive,0);
 assert(p.update({id,mode:'cpu',seq:3}));now=45000;assert.equal(p.counts().connected,0);
 assert.equal(p.update({id:'bad',mode:'cpu',seq:1}),false);
});
test('public presence includes hidden tabs for ten minutes after the last accepted heartbeat',async t=>{
 let now=0;
 const server=createServer({clock:()=>now});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/presence';
 const total=async (mode,seq,id='12345678-1234-1234-1234-123456789abc')=>{
  const response=await fetch(url,mode?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,mode,seq})}:{});
  assert.equal(response.status,200);
  return (await response.json()).total;
 };
 assert.equal(await total('title',1),1);
 now=15000;assert.equal(await total('hidden',2),1);
 now+=599999;assert.equal(await total('title',1),1);
 now++;assert.equal(await total(),0);
 assert.equal(await total('builder',3),1);
 assert.equal(await total('hidden',4),1);
 now+=500000;assert.equal(await total('online',5),1);
 assert.equal(await total('cpu',1,'12345678-1234-1234-1234-123456789abd'),2);
 now+=100000;assert.equal(await total(),2);
 now+=500000;assert.equal(await total(),0);
});
test('admin protects user records, does not expose account keys and has a read-only live endpoint',async t=>{
 const profiles=createProfiles();const key='a'.repeat(64);profiles.register(key,'試験ユーザー');
 const server=createServer({profiles,adminPassword:'test-admin-password-123'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port;
 const auth={Authorization:'Bearer test-admin-password-123'};
 assert.equal((await fetch(root+'/admin/users')).status,401);
 assert.equal((await fetch(root+'/admin/history')).status,401);
 assert.equal((await fetch(root+'/admin/ability-usage')).status,401);
 assert.equal((await fetch(root+'/admin/onenight-analysis-export')).status,401);
 assert.equal((await fetch(root+'/admin/onenight-analysis-export',{headers:auth,method:'POST'})).status,405);
 const bulk=await fetch(root+'/admin/onenight-analysis-export',{headers:auth});assert.equal(bulk.status,200);assert.equal(bulk.headers.get('cache-control'),'private, no-store');
 const bulkData=await bulk.json();assert.equal(bulkData.format,'manosaba-werewolf-investigation');assert.equal(bulkData.count,bulkData.matches.length);assert.equal(bulkData.anonymized,true);
 const abilityStats=await (await fetch(root+'/admin/ability-usage',{headers:auth})).json();
 assert.equal(abilityStats.matches,0);assert.equal(abilityStats.characters.length,13);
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
 assert.equal((await fetch(root+'/admin/onenight-analysis-export')).status,503);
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
 const emaPoints=[1,7,9,11,13,25],emaNature=[100,110,100,90,100,100];
 const cocoPoints=[0,30,4,0,0,32],cocoNature=[100,100,100,90,100,110];
 const left=await post('/queue',{profileKey:A,party:{ids:a,
  training:{ema:{points:emaPoints,nature:emaNature},sherry:{ivs:[0,0,0,0,0,0]}},
  loadouts:{ema:{moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash'}}}});
 const right=await post('/queue',{profileKey:B,party:{ids:b,training:{coco:{points:cocoPoints,nature:cocoNature}}}});
 await post('/select',{ids:a.slice(0,3),revision:0},left.token);
 await post('/select',{ids:b.slice(0,3),revision:0},right.token);
 await post('/leave',{},right.token);
 assert.equal((await fetch(root+'/admin/history')).status,401);
 const auth={Authorization:'Bearer test-admin-password-123'};
 const result=await (await fetch(root+'/admin/history',{headers:auth})).json();
 assert.equal(result.records.length,1);assert.equal(result.records[0].participants.length,2);
 const record=result.records[0].participants.find(p=>p.player==='記録A');
 assert.equal(record.ownBuilds.length,6);
 assert.deepEqual(record.ownBuilds[0],{id:'ema',moves:['まじょごろし','ムーンフォース','まもる','ねむる'],item:'sash',itemName:'きあいのタスキ',
  points:emaPoints,nature:emaNature,ivs:[31,31,31,31,31,31],ability:'まじょのあかし'});
 const opposing=result.records[0].participants.find(p=>p.player==='記録B');
 const coco=opposing.ownBuilds.find(x=>x.id==='coco');
 assert.deepEqual(coco.points,cocoPoints);assert.deepEqual(coco.nature,cocoNature);assert.equal(coco.ability,'やつあたり');
 assert.deepEqual(record.ownBuilds.find(x=>x.id==='sherry').ivs,[31,31,31,31,31,31],'unaccepted client IV overrides are never archived as effective values');
 assert.deepEqual(record.ownBuilds.find(x=>x.id==='margo').ivs,[31,31,31,31,31,0],'species-specific IV defaults are archived');
 for(const side of result.records[0].participants)for(const build of side.ownBuilds){
  assert.equal(build.points.length,6);assert.equal(build.nature.length,6);assert.equal(build.ivs.length,6);
  assert(Object.hasOwn(build,'ability'));
 }
 const personal=await post('/history',{profileKey:A});
 assert(!Object.hasOwn(personal.records[0],'ownBuilds'));
 assert(!JSON.stringify(result).includes(A)&&!JSON.stringify(result).includes(B));
 const restored=createProfiles(structuredClone(saved));
 assert.deepEqual(restored.adminHistory().records,result.records);
 const changed=restored.adminHistory().records[0].participants.find(p=>p.player==='記録A').ownBuilds[0];
 changed.points[0]=32;changed.nature[1]=100;changed.ivs[0]=0;changed.moves[0]='changed';
 assert.deepEqual(restored.adminHistory().records,result.records,'administrative response arrays cannot mutate the stored match snapshot');
 const slotData=new Map(),slotStorage={getItem:k=>slotData.get(k)??null,setItem:(k,v)=>slotData.set(k,String(v)),removeItem:k=>slotData.delete(k)};
 const currentParty=createEmptyParty();currentParty.ids=['ema'];
 currentParty.training.ema={points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]};
 saveParty(currentParty,slotStorage,1);
 restored.savePartySync(A,0,exportPartyBundle(slotStorage));
 assert.deepEqual(restored.adminParties({nickname:'記録A'}).records[0].bundle.slots[0].party.training.ema,currentParty.training.ema);
 assert.deepEqual(restored.adminHistory().records,result.records,'new saved training does not rewrite the prior match-time snapshot');
 const legacy=structuredClone(saved);
 for(const player of Object.values(legacy.players))for(const row of player.history??[])for(const build of row.ownBuilds??[]){
  delete build.points;delete build.nature;delete build.ivs;delete build.ability;
 }
 const old=createProfiles(legacy).adminHistory().records;
 for(const side of old[0].participants)for(const build of side.ownBuilds){
  for(const field of ['points','nature','ivs','ability'])assert(!Object.hasOwn(build,field),'legacy '+field+' remains unrecorded');
 }
});

test('archived training validates present fields without inventing missing legacy values',()=>{
 const record={id:'training-record',finishedAt:1,mode:'ranked',outcome:'win',reason:'対戦終了',
  opponent:{nickname:'対戦相手',rank:null},ownTeam:['coco'],opponentTeam:['nanoka'],ownSelection:['coco'],opponentSelection:['nanoka'],
  turns:3,ratingBefore:1000,ratingAfter:1016,ratingChange:16,
  ownBuilds:[{id:'coco',moves:['がむしゃら','かげうち'],item:'sash',points:[0,32,2,0,0,32],
   nature:[100,100,100,90,100,110],ivs:[31,31,31,31,31,31],ability:'せんりがん'}]};
 assert(validHistory([record]));
 for(const [field,value] of [['points',[0,32,3,0,0,32]],['points',[0,33,1,0,0,32]],['points',[0,32]],
  ['nature',[100,110,110,90,100,100]],['nature',[110,100,100,90,100,100]],
  ['ivs',[31,31,31,31,31,32]],['ivs',[31,31]],['ability',{}]]){
  const invalid=structuredClone(record);invalid.ownBuilds[0][field]=value;assert.equal(validHistory([invalid]),false,field+' validation');
 }
 const legacy=structuredClone(record);
 for(const field of ['points','nature','ivs','ability'])delete legacy.ownBuilds[0][field];
 assert(validHistory([legacy]));
});

test('admin saved parties are authenticated, read-only, retain exact training and expose no account credentials',async t=>{
 let saved,writes=0;
 const profiles=createProfiles(null,db=>{saved=db;writes++});
 const key='d'.repeat(64),other='e'.repeat(64),password='test-admin-password-123';
 profiles.register(key,'保存A');profiles.register(other,'保存B');
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const party=createEmptyParty();party.ids=['ema'];
 party.training.ema={points:[1,7,9,11,13,25],nature:[100,110,100,90,100,100]};
 party.loadouts.ema={moves:['ムーンフォース',null,null,null],item:'sash',ability:'まじょのあかし'};
 saveParty(party,storage,3);setActivePartySlot(3,storage);
 const bundle=exportPartyBundle(storage);profiles.savePartySync(key,0,bundle);
 const before=JSON.stringify(saved),beforeWrites=writes;
 const server=createServer({profiles,adminPassword:password});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port,headers={Authorization:'Bearer '+password};
 assert.equal((await fetch(root+'/admin/parties')).status,401);
 assert.equal((await fetch(root+'/admin/parties',{headers:{Authorization:'Bearer wrong-password'}})).status,401);
 assert.equal((await fetch(root+'/admin/parties',{headers,method:'POST'})).status,405);
 const response=await fetch(root+'/admin/parties',{headers});assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const all=await response.json();assert.equal(all.total,2);assert.equal(all.offset,0);
 const first=all.records.find(r=>r.player==='保存A');
 assert.deepEqual(Object.keys(first).sort(),['bundle','player','revision']);
 assert.equal(first.revision,1);assert.deepEqual(first.bundle,bundle);assert.equal(first.bundle.activeSlot,3);assert.equal(first.bundle.slots.length,9);
 assert.deepEqual(first.bundle.slots[2].party.training.ema,party.training.ema);
 assert.deepEqual(all.records.find(r=>r.player==='保存B'),{player:'保存B',revision:0,bundle:null});
 const filtered=await (await fetch(root+'/admin/parties?nickname='+encodeURIComponent('保存A'),{headers})).json();
 assert.equal(filtered.total,1);assert.deepEqual(filtered.records,[first]);
 const next=await (await fetch(root+'/admin/parties?offset=1',{headers})).json();
 assert.equal(next.total,2);assert.equal(next.offset,1);assert.equal(next.records.length,1);
 assert.equal((await fetch(root+'/admin/parties?nickname='+encodeURIComponent('未登録'),{headers})).status,404);
 const text=JSON.stringify(all);
 for(const secret of [key,other,password,createHash('sha256').update(key).digest('hex'),createHash('sha256').update(other).digest('hex')])assert(!text.includes(secret));
 for(const hidden of ['profileKey','packed','partySync','transfer','token'])assert(!text.includes('"'+hidden+'"'));
 assert.equal(writes,beforeWrites);assert.equal(JSON.stringify(saved),before,'administrative reads never change the stored snapshot');
 assert.deepEqual(createProfiles(structuredClone(saved)).adminParties(),all);
 first.bundle.slots[2].party.training.ema.points[0]=32;
 assert.deepEqual(profiles.getPartySync(key).bundle,bundle);
 assert(!JSON.stringify(profiles.adminUsers()).includes('training'));
 assert(!JSON.stringify(profiles.history(key)).includes('training'));
});

