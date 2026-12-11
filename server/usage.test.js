import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {startSequence} from '../src/battle.js';
import {createServer} from './index.js';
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
 for(const row of Object.values(legacy.usage.characters)){delete row.moveSamples;delete row.adoptedMoves;delete row.itemSamples;delete row.items}
 legacy.usage.characters.ema.moves={'ムーンフォース':1};
 const data=createProfiles(legacy).usage(),ema=data.characters.find(c=>c.id==='ema');
 assert.equal(data.matches,1);assert.equal(data.excludedHistoricalMatches,1);
 assert.equal(ema.selected,1);assert.equal(ema.included,1);assert.deepEqual(ema.legacyMoves,[{name:'ムーンフォース',count:1,rate:100}]);
 assert.deepEqual(createProfiles(legacy).usage(),data);
});
