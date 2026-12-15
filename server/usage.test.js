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

test('recent usage isolates old aggregates while retaining old counts privately',()=>{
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
 assert.equal(ema.selected,3);assert.equal(ema.itemSamples,3);
 assert.equal(ema.moveSamples,3);assert.equal(saved.usage.characters.ema.moves['ムーンフォース'],2);assert.deepEqual(ema.legacyMoves,[]);assert.equal(ema.legacyMoveSamples,0);assert(ema.moves.every(m=>m.count===3&&m.rate===100));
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
 assert.equal(data.matches,0);assert.equal(data.historicalMatches,0);assert.equal(data.excludedHistoricalMatches,0);assert.equal(data.characters.find(c=>c.id==='ema').selectionRate,null);
 assert.equal(data.characters.find(c=>c.id==='ema').moveSamples,0);assert.deepEqual(data.characters.find(c=>c.id==='ema').moves,[]);
 assert.deepEqual(createProfiles(legacy).usage(),data);
});

test('old cumulative usage is retained privately but excluded from the new public sample',()=>{
 const stored={version:1,players:{},usage:{version:1,matches:5,since:1,updatedAt:5,characters:{ema:{included:5,selected:3,moves:{'ムーンフォース':2}}}}};
 const row=createProfiles(stored).usage().characters.find(c=>c.id==='ema');
 assert.equal(row.moveSamples,0);assert.deepEqual(row.moves,[]);
 assert.deepEqual(row.legacyMoves,[]);
 assert.equal(row.legacyMoveSamples,0);
 assert.equal(row.selected,0);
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
 for(const row of Object.values(legacy.usage.characters)){delete row.moveSamples;delete row.adoptedMoves;delete row.itemSamples;delete row.items;delete row.abilitySamples;delete row.abilities}
 legacy.usage.characters.ema.moves={'ムーンフォース':1};
 const data=createProfiles(legacy).usage(),ema=data.characters.find(c=>c.id==='ema');
 assert.equal(data.matches,2);assert.equal(data.excludedHistoricalMatches,0);
 assert.equal(ema.selected,2);assert.equal(ema.included,2);assert.deepEqual(ema.legacyMoves,[]);
 assert.deepEqual(createProfiles(legacy).usage(),data);
});

test('rolling window drops the oldest match at 101 and survives a persisted reload',()=>{
 let saved;
 const profiles=createProfiles(null,db=>saved=db);
 const players=[profiles.register('f'.repeat(64),'試験A'),profiles.register('e'.repeat(64),'試験B')];
 for(let i=0;i<101;i++){
  const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
  state.teams[0][0].initialItem=i===0?'orb':'sash';
  state.teams[0][1].initialItem=null;
  profiles.settle({id:'rolling-'+i,rated:true,players:players.map((profile,j)=>({profile,party:{ids:j?b:a}})),
   selections:[a.slice(0,3),b.slice(0,3)],state},0,{finishedAt:1000+i,reason:'対戦終了'});
 }
 const view=profiles.usage(),ema=view.characters.find(x=>x.id==='ema');
 assert.equal(view.matches,100);
 assert.equal(view.samples,200);
 assert.equal(view.windowSize,100);
 assert.equal(view.windowCollected,100);
 assert.equal(view.since,1001);
 assert.equal(ema.selected,100);
 assert.equal(ema.itemSamples,100);
 assert.deepEqual(ema.items,[{id:'sash',name:'きあいのタスキ',count:100,rate:100}]);
 assert.equal(saved.usage.matches,101,'historical totals are preserved privately');
 assert.equal(saved.usage.recent100.length,100);
 assert.deepEqual(createProfiles(saved).usage(),view);
});


test('recover 100 real old battles instead of showing only the 15 post-change battles',()=>{
 let saved;
 const db=createProfiles(null,snapshot=>saved=snapshot);
 const keys=Array.from({length:6},(_,i)=>String(i+1).repeat(64));
 const players=keys.map((key,i)=>db.register(key,'復元'+i));
 const party=(profile,ids)=>({profile,party:{ids,builds:Object.fromEntries(
  ids.map(id=>[id,{moves:[{name:'たいあたり'}],item:'sash'}]))}});
 for(let i=0;i<120;i++){
  const j=i%3*2;
  const state=startSequence(a.slice(0,3),b.slice(0,3)).at(-1).state;
  const match={id:'past-'+i,rated:true,
   players:[party(players[j],a),party(players[j+1],b)],
   selections:[a.slice(0,3),b.slice(0,3)],state};
  db.settle(match,0,{finishedAt:10000+i,reason:'対戦終了'});
 }
 const old=structuredClone(saved);
 old.usage.recent100=old.usage.recent100.slice(-15);
 assert.equal(old.usage.recent100.length,15);
 const restored=createProfiles(old);
 const recent=restored.usage(),ema=recent.characters.find(x=>x.id==='ema');
 assert.equal(recent.matches,100);
 assert.equal(recent.windowCollected,100);
 assert.equal(recent.since,10020);
 assert.equal(ema.itemSamples,100);
 assert.equal(ema.items.find(x=>x.id==='sash').count,85,'15 original games retain their real held items');
 assert.equal(old.usage.matches,120,'lifetime statistics stay unchanged');
 assert.equal(old.usage.recent100.length,100);
 assert.deepEqual(createProfiles(structuredClone(old)).usage(),recent);
});

