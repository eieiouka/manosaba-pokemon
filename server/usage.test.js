import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {startSequence} from '../src/battle.js';
import {createServer} from './index.js';
import {roster} from '../src/data.js';
import {recordUsage,usageView,adminUsageView,validateUsage,backfillUsage} from './usage.js';
import {validTraining,trainingKey,trainingFromKey} from './training-usage.js';
const a=['ema','sherry','hanna','hiro','margo','nanoka'],b=['anan','miria','noa','reia','arisa','coco'];
test('ranked usage is persistent, deduplicated, excludes test matches and counts each move once per selected character',()=>{
 let saved;const profiles=createProfiles(null,db=>saved=db);
 const players=[profiles.register('a'.repeat(64),'集計A'),profiles.register('b'.repeat(64),'集計B')];
 const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
 const c=state.teams[0][0],name=c.moves[0].name;c.revealedMoves=[0,0,1];
 c.initialItem='sash';c.item=null;
 state.teams[0][1].initialItem=null;state.teams[0][1].item=null;
 const match={id:'usage-one',rated:true,players:players.map((profile,i)=>({profile,party:{ids:i?b:a}})),selections:[a.slice(0,3),b.slice(0,3)],state};
 profiles.settle(match,0,{finishedAt:100,reason:'対戦終了'});profiles.settle(match,0,{finishedAt:101,reason:'対戦終了'});
 const usage=profiles.usage(),ema=usage.characters.find(c=>c.id==='ema'),hiro=usage.characters.find(c=>c.id==='hiro');
 assert.equal(usage.matches,1);assert.equal(usage.samples,2);assert.equal(ema.selectionRate,50);assert.equal(hiro.selectionRate,0);assert.equal(hiro.inclusionRate,50);
 assert.equal(ema.moves.find(m=>m.name===name).count,1);assert.equal(ema.moves.find(m=>m.name===name).rate,100);assert.equal(ema.moveSamples,1);assert.equal(ema.moves.length,c.moves.length);assert(ema.moves.some(m=>m.name===c.moves[3].name&&m.rate===100));
 assert.equal(ema.itemSamples,1);assert.deepEqual(ema.items,[{id:'sash',name:'きあいのタスキ',count:1,rate:100}]);
 assert.deepEqual(usage.characters.find(c=>c.id==='sherry').items,[{id:null,name:'持ち物なし',count:1,rate:100}]);
 assert.equal(hiro.itemSamples,0);
 assert.deepEqual(createProfiles(saved).usage(),usage);
 profiles.settle({...match,id:'usage-excluded',settled:false,changes:null,recordExcluded:true},0);assert.equal(profiles.usage().matches,1);
 profiles.settle({...match,id:'usage-private',settled:false,changes:null,rated:false},0);assert.equal(profiles.usage().matches,1);
 profiles.settle({...match,id:'usage-no-selection',settled:false,changes:null,state:null,selections:[null,null]},0,{finishedAt:105,reason:'降参'});assert.equal(profiles.usage().matches,1);
});
test('usage endpoint contains aggregate counts only and no profile identity',async t=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/usage');assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.matches,0);assert.equal(data.characters.length,13);assert(data.characters.every(c=>c.selectionRate===null&&c.moves.length===0));
 assert(!JSON.stringify(data).includes('profileKey'));
});

test('legacy move statistics survive item collection; item rates use only observed starting items',()=>{
 const previous={version:1,matches:5,since:1,updatedAt:5,characters:{ema:{included:5,selected:3,moves:{'ムーンフォース':2}}}};
 const profiles=createProfiles({version:1,players:{},usage:previous});
 assert.equal(profiles.usage().characters.find(c=>c.id==='ema').itemSamples,0);
 let saved;const db=createProfiles({version:1,players:{},usage:previous},v=>saved=v);
 const players=[db.register('c'.repeat(64),'持物A'),db.register('d'.repeat(64),'持物B')];
 for(const [i,item] of ['sash',null,'sash'].entries()){
  const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
  state.teams[0][0].initialItem=item;state.teams[0][0].item=null;
  db.settle({id:'item-'+i,rated:true,players:players.map((profile,j)=>({profile,party:{ids:j?b:a}})),selections:[a.slice(0,3),b.slice(0,3)],state},0,{finishedAt:10+i,reason:'対戦終了'});
 }
 const ema=db.usage().characters.find(c=>c.id==='ema');
 assert.equal(ema.selected,6);assert.equal(ema.itemSamples,3);
 assert.equal(ema.moveSamples,3);assert.equal(saved.usage.characters.ema.moves['ムーンフォース'],2);assert.deepEqual(ema.legacyMoves,[{name:'ムーンフォース',count:2,rate:66.7}]);assert.equal(ema.legacyMoveSamples,3);assert(ema.moves.every(m=>m.count===3&&m.rate===100));
 assert.deepEqual(ema.items,[{id:'sash',name:'きあいのタスキ',count:2,rate:66.7},{id:null,name:'持ち物なし',count:1,rate:33.3}]);
 assert.deepEqual(createProfiles(saved).usage(),db.usage());
});

test('historical admin records without loadouts are excluded from match totals',()=>{
 let saved;const original=createProfiles(null,db=>saved=db);
 const players=[original.register('a'.repeat(64),'過去A'),original.register('b'.repeat(64),'過去B')];
 const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
 original.settle({id:'old-ranked',rated:true,players:players.map((profile,i)=>({profile,party:{ids:i?b:a}})),selections:[a.slice(0,3),b.slice(0,3)],state},0,{finishedAt:10,reason:'対戦終了'});
 const legacy=structuredClone(saved);delete legacy.usage;
 const restored=createProfiles(legacy);const data=restored.usage();
 assert.equal(data.matches,0);assert.equal(data.historicalMatches,0);assert.equal(data.excludedHistoricalMatches,1);assert.equal(data.characters.find(c=>c.id==='ema').selectionRate,null);
 assert.equal(data.characters.find(c=>c.id==='ema').moveSamples,0);assert.deepEqual(data.characters.find(c=>c.id==='ema').moves,[]);
 assert.deepEqual(createProfiles(legacy).usage(),data);
});

test('legacy usage remains visible with the original denominator while adoption samples are separate',()=>{
 const stored={version:1,players:{},usage:{version:1,matches:5,since:1,updatedAt:5,characters:{ema:{included:5,selected:3,moves:{'ムーンフォース':2}}}}};
 const row=createProfiles(stored).usage().characters.find(c=>c.id==='ema');
 assert.equal(row.moveSamples,0);assert.deepEqual(row.moves,[]);
 assert.deepEqual(row.legacyMoves,[{name:'ムーンフォース',count:2,rate:66.7}]);
 assert.equal(row.legacyMoveSamples,3);
});
test('previous selection-only backfill is removed without discarding original usage counts',()=>{
 let saved;const original=createProfiles(null,db=>saved=db);
 const players=[original.register('a'.repeat(64),'旧A'),original.register('b'.repeat(64),'旧B')];
 for(const i of [0,1]){
  const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
  original.settle({id:'old-'+i,rated:true,players:players.map((profile,j)=>({profile,party:{ids:j?b:a}})),selections:[a.slice(0,3),b.slice(0,3)],state},0,{finishedAt:10+i,reason:'対戦終了'});
 }
 const legacy=structuredClone(saved);
 delete legacy.usage.recoveryFiltered;
 legacy.usage.historyBackfilled=true;legacy.usage.historicalMatches=1;
 for(const row of Object.values(legacy.usage.characters)){delete row.moveSamples;delete row.adoptedMoves;delete row.itemSamples;delete row.items;delete row.trainingSamples;delete row.trainingSpreads}
 legacy.usage.characters.ema.moves={'ムーンフォース':1};
 const data=createProfiles(legacy).usage(),ema=data.characters.find(c=>c.id==='ema');
 assert.equal(data.matches,1);assert.equal(data.excludedHistoricalMatches,1);
 assert.equal(ema.selected,1);assert.equal(ema.included,1);assert.deepEqual(ema.legacyMoves,[{name:'ムーンフォース',count:1,rate:100}]);
 assert.deepEqual(createProfiles(legacy).usage(),data);
});

const neutral=[100,100,100,100,100,100];
const trained={points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]};
function submittedParty(ids,overrides={}){
 return {ids,builds:Object.fromEntries(ids.map(id=>[id,{...roster.find(c=>c.id===id),...overrides[id]}]))};
}
function trainingMatch(id='training-test',overrides={}){
 const parties=[submittedParty(a,overrides),submittedParty(b)];
 return {id,rated:true,players:parties.map(party=>({party})),selections:[a.slice(0,3),b.slice(0,3)],
  state:startSequence(a.slice(0,3),b.slice(0,3),null,{playerBuilds:parties[0].builds,cpuBuilds:parties[1].builds}).at(-1).state};
}
test('training records submitted points and nature for selected reserves, remains private and deduplicates after restart',()=>{
 let saved;const profiles=createProfiles(null,db=>saved=db);
 const keys=['e'.repeat(64),'f'.repeat(64)],players=keys.map((key,i)=>profiles.register(key,'育成'+i));
 const match=trainingMatch('training-observed',{ema:trained});
 match.players.forEach((p,i)=>{p.profile=players[i]});
 // Prefer submission over unrelated changes to live training/stat-like fields.
 match.state.teams[0][0].points=[0,32,32,0,2,0];
 match.state.teams[0][0].nature=[100,110,100,90,100,100];
 match.state.teams[0][0].stages=[0,6,6,6,6,6];
 profiles.settle(match,0,{finishedAt:100,reason:'対戦終了'});
 profiles.settle({...match,settled:false,changes:null},0,{finishedAt:101,reason:'対戦終了'});
 const admin=adminUsageView(saved.usage),ema=admin.characters.find(c=>c.id==='ema');
 assert.equal(admin.matches,1);assert.equal(ema.trainingSamples,1);
 assert.deepEqual(ema.trainingSpreads,[{...trained,count:1,rate:100}]);
 assert.deepEqual(ema.averagePoints,trained.points);
 assert.deepEqual(ema.natureCounts,[{nature:trained.nature,count:1,rate:100}]);
 assert.equal(admin.characters.find(c=>c.id==='hanna').trainingSamples,1,'unseen selected reserve is counted');
 assert.equal(admin.characters.find(c=>c.id==='hiro').trainingSamples,0,'unselected registered character is not counted');
 assert.equal(admin.characters.find(c=>c.id==='hiro').averagePoints,null);
 assert(admin.characters.reduce((n,c)=>n+c.trainingSamples,0)===6);
 const publicData=profiles.usage();
 assert(!JSON.stringify(publicData).includes('trainingSamples'));
 assert(!JSON.stringify(publicData).includes('trainingSpreads'));
 assert(!JSON.stringify(publicData).includes('averagePoints'));
 const restored=createProfiles(structuredClone(saved),db=>saved=db);
 const duplicate={...match,settled:false,changes:null,players:match.players.map((p,i)=>({...p,profile:restored.get(keys[i])}))};
 restored.settle(duplicate,0,{finishedAt:102,reason:'対戦終了'});
 assert.deepEqual(adminUsageView(saved.usage),admin);
 // Views do not return mutable references to persisted arrays or counters.
 ema.trainingSpreads[0].points[0]=0;
 assert.equal(adminUsageView(saved.usage).characters.find(c=>c.id==='ema').trainingSpreads[0].points[0],32);
});

test('training percentages use their own known-sample denominator and distinguish nature on the same spread',()=>{
 const previous={version:1,matches:5,since:1,updatedAt:5,historyBackfilled:true,recoveryFiltered:true,characters:{ema:{included:5,selected:3,moves:{}}}};
 validateUsage(previous);
 const old=adminUsageView(previous).characters.find(c=>c.id==='ema');
 assert.equal(old.trainingSamples,0);assert.deepEqual(old.trainingSpreads,[]);assert.deepEqual(old.natureCounts,[]);assert.equal(old.averagePoints,null);
 let data=previous;
 for(const [i,nature] of [trained.nature,neutral,trained.nature].entries())data=recordUsage(data,trainingMatch('spread-'+i,{ema:{...trained,nature}}),10+i);
 validateUsage(data);
 const row=adminUsageView(data).characters.find(c=>c.id==='ema');
 assert.equal(row.selected,6);assert.equal(row.trainingSamples,3);
 assert.deepEqual(row.trainingSpreads,[{...trained,count:2,rate:66.7},{points:trained.points,nature:neutral,count:1,rate:33.3}]);
 assert.deepEqual(row.averagePoints,trained.points);
 const zero=recordUsage(data,trainingMatch('zero-training',{ema:{points:Array(6).fill(0),nature:neutral}}),15);
 const withZero=adminUsageView(zero).characters.find(c=>c.id==='ema');
 assert.equal(withZero.trainingSamples,4);
 assert.deepEqual(withZero.averagePoints,[24,0,0,24,1.5,0]);
 assert.equal(withZero.trainingSpreads.find(s=>s.points.every(n=>n===0)).rate,25);
 assert.deepEqual(usageView(previous).characters.find(c=>c.id==='ema').selected,3,'input snapshot was not mutated');
});

test('unknown or invalid training is skipped without manufacturing defaults, while complete live training is usable',()=>{
 for(const value of [{}, {points:trained.points}, {nature:trained.nature}, {points:[33,0,0,32,1,0],nature:trained.nature}, {points:[32,32,32,0,0,0],nature:neutral}, {points:trained.points,nature:[110,90,100,100,100,100]}]){
  const match=trainingMatch();
  Object.assign(match.players[0].party.builds.ema,{points:undefined,nature:undefined},value);
  if(!('points' in value)&&!('nature' in value)){
   delete match.state.teams[0][0].points;delete match.state.teams[0][0].nature;
  }
  const row=adminUsageView(recordUsage(undefined,match,10)).characters.find(c=>c.id==='ema');
  assert.equal(row.selected,1);assert.equal(row.trainingSamples,0);assert.deepEqual(row.trainingSpreads,[]);
 }
 const match=trainingMatch();delete match.players[0].party.builds.ema.points;delete match.players[0].party.builds.ema.nature;
 assert.equal(adminUsageView(recordUsage(undefined,match,10)).characters.find(c=>c.id==='ema').trainingSamples,1);
});

test('training usage retains existing exclusions and does not count an aborted selection',()=>{
 const previous=recordUsage(undefined,trainingMatch('accepted'),10);
 const cases=[{recordExcluded:true},{rated:false},{state:null},{selections:[null,null]}];
 for(const change of cases)assert.strictEqual(recordUsage(previous,{...trainingMatch(),...change},20),previous);
});

test('training validation rejects malformed arrays, noncanonical keys and impossible sample totals',()=>{
 assert(validTraining(trained));assert(validTraining({points:Array(6).fill(0),nature:neutral}));
 const sparsePoints=Array(6);sparsePoints[0]=32;
 for(const value of [null,{}, {points:sparsePoints,nature:neutral}, {points:trained.points,nature:[100,110,110,90,90,100]}, {points:[32,0,0,32,2.1,0],nature:neutral}, {points:trained.points,nature:[100,110,100,100,100,100]}])assert.equal(validTraining(value),false);
 const key=trainingKey(trained);assert.deepEqual(trainingFromKey(key),trained);
 for(const invalid of ['__proto__',key.replace('32','032'),key.replace('32','3.2e1'),key+'|0',key.replace('|',','),'0,0,0,0,0,0|100,100,100,100,100,110'])assert.equal(trainingFromKey(invalid),null);
 const base={version:1,matches:1,since:1,updatedAt:1,characters:{ema:{included:1,selected:1,moves:{}}}};
 for(const fields of [{trainingSamples:1},{trainingSpreads:{}},{trainingSamples:1,trainingSpreads:{[key]:2}},{trainingSamples:2,trainingSpreads:{[key]:2}},{trainingSamples:1,trainingSpreads:{[key]:0}},{trainingSamples:1,trainingSpreads:{bad:1}},{trainingSamples:0,trainingSpreads:[]}]){
  const value=structuredClone(base);Object.assign(value.characters.ema,fields);
  assert.throws(()=>validateUsage(value),/Invalid training usage/);
 }
 const valid=structuredClone(base);Object.assign(valid.characters.ema,{trainingSamples:1,trainingSpreads:{[key]:1}});assert.doesNotThrow(()=>validateUsage(valid));
 const empty=structuredClone(base);Object.assign(empty.characters.ema,{trainingSamples:0,trainingSpreads:{}});assert.doesNotThrow(()=>validateUsage(empty));
});

test('historical recovery preserves recorded training but never fills in missing historical training',()=>{
 const ownBuilds=ids=>ids.map(id=>{const c=roster.find(c=>c.id===id);return {id,moves:c.moves.map(m=>m.name),item:c.item,points:[...c.points],nature:[...c.nature]}});
 const left={id:'history-training',mode:'ranked',turns:1,finishedAt:10,ownTeam:a,opponentTeam:b,ownSelection:a.slice(0,3),ownBuilds:ownBuilds(a)};
 const right={...left,ownTeam:b,opponentTeam:a,ownSelection:b.slice(0,3),ownBuilds:ownBuilds(b)};
 const known=backfillUsage(undefined,{left:{history:[left]},right:{history:[right]}});
 validateUsage(known);
 assert.equal(adminUsageView(known).characters.reduce((n,c)=>n+c.trainingSamples,0),6);
 assert.deepEqual(backfillUsage(known,{left:{history:[left]},right:{history:[right]}}),known);
 for(const row of [left,right])for(const build of row.ownBuilds){delete build.points;delete build.nature}
 const unknown=backfillUsage(undefined,{left:{history:[left]},right:{history:[right]}});
 assert.equal(unknown.matches,1);
 assert.equal(adminUsageView(unknown).characters.reduce((n,c)=>n+c.trainingSamples,0),0);
 assert.equal(usageView(known).characters.reduce((n,c)=>n+c.selected,0),6);
});
