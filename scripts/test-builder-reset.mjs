import {test} from 'node:test';
import {pendingReleases,markReleaseSeen} from '../src/release-notes.js';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {normalizeLoadout,configuredMoves,normalizeTeamLoadouts,learnableMoves} from '../src/build-loadout.js';
import {normalizeTraining} from '../src/training.js';
import {makeTeam} from '../src/battle.js';
import {normalizeParty} from '../server/index.js';
import {BUILD_STORAGE_KEY,createEmptyParty,readSavedParty,resetSavedParty,isPartyReady,savedPartyNeedsUpdate,repairSavedParty,saveParty,readActivePartySlot,setActivePartySlot,PARTY_SLOT_COUNT,readPartyName,savePartyName,PARTY_NAME_MAX_LENGTH} from '../src/build-storage.js';

const ids=roster.slice(0,6).map(c=>c.id);
const character=id=>roster.find(c=>c.id===id);
const moveNames=id=>character(id).moves.map(m=>m.name);
function memoryStorage(party){
 const entries=new Map();
 if(party!==undefined)entries.set(BUILD_STORAGE_KEY,JSON.stringify(party));
 return {
  getItem:key=>entries.get(key)??null,
  setItem:(key,value)=>entries.set(key,String(value)),
  removeItem:key=>entries.delete(key)
 };
}
function completeParty(){
 return {
  ids:[...ids],
  training:Object.fromEntries(ids.map(id=>[id,normalizeTraining(character(id))])),
  loadouts:Object.fromEntries(ids.map(id=>[id,{ability:character(id).ability,item:null,moves:moveNames(id)}]))
 };
}
function assertBlankCharacter(party,id){
 assert.deepEqual(party.loadouts[id].moves,[null,null,null,null],id+' moves');
 assert.equal(party.loadouts[id].item,null,id+' item');
 assert.deepEqual(party.training[id].points,[0,0,0,0,0,0],id+' training points');
 assert.deepEqual(party.training[id].nature,[100,100,100,100,100,100],id+' nature');
}

test('new and reset builders start with an empty party and independent blank settings for every character',()=>{
 const empty=createEmptyParty();
 assert.deepEqual(empty.ids,[]);
 assert.equal(isPartyReady(empty),false);
 for(const c of roster)assertBlankCharacter(empty,c.id);
 empty.loadouts.ema.moves[0]='まもる';
 empty.training.ema.points[0]=32;
 assertBlankCharacter(empty,'sherry');
 assertBlankCharacter(createEmptyParty(),'ema');
 const loaded=readSavedParty(memoryStorage());
 assert.deepEqual(loaded.ids,[]);
 for(const c of roster)assertBlankCharacter(loaded,c.id);
});

test('explicit empty move slots survive normalization, adding a move and saving then reading again',()=>{
 const c=character('ema');
 let loadout=normalizeLoadout(c,{moves:[null,null,null,null],item:null});
 assert.deepEqual(loadout.moves,[null,null,null,null]);
 assert(configuredMoves(c,loadout).every(m=>!m));
 loadout=normalizeLoadout(c,{...loadout,moves:[null,null,'ムーンフォース',null]});
 assert.deepEqual(loadout.moves,[null,null,'ムーンフォース',null]);
 const configured=configuredMoves(c,loadout);
 assert.equal(configured.length,4);
 assert.equal(configured[2].name,'ムーンフォース');
 assert(!configured[0]&&!configured[1]&&!configured[3]);
 const storage=memoryStorage({ids:['ema'],loadouts:{ema:loadout},training:{ema:{points:[0,0,0,0,0,0],nature:[100,100,100,100,100,100]}}});
 assert.deepEqual(readSavedParty(storage).loadouts.ema.moves,loadout.moves);
 assert.equal(isPartyReady(readSavedParty(storage)),false);
});

test('reading an existing saved party preserves customized moves, items, training and member order',()=>{
 const saved=completeParty();
 saved.ids.reverse();
 saved.loadouts.ema={ability:character('ema').ability,item:'specs',moves:['ムーンフォース','まもる','みがわり','ねむる']};
 saved.training.ema={points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]};
 const storage=memoryStorage(saved),raw=storage.getItem(BUILD_STORAGE_KEY);
 const loaded=readSavedParty(storage);
 assert.deepEqual(loaded.ids,saved.ids);
 for(const id of ids){
  assert.deepEqual(loaded.loadouts[id],saved.loadouts[id]);
  assert.deepEqual(loaded.training[id],saved.training[id]);
 }
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),raw);
 assert.equal(isPartyReady(loaded),true);
 assertBlankCharacter(loaded,'coco');
});

test('legacy saved member lists retain their previous default moves and training until reset',()=>{
 for(const legacy of [[...ids],{ids:[...ids],loadouts:{},training:{}}]){
  const storage=memoryStorage(legacy),loaded=readSavedParty(storage);
  assert.deepEqual(loaded.ids,ids);
  for(const id of ids){
   assert.deepEqual(loaded.loadouts[id].moves,moveNames(id));
   assert.deepEqual(loaded.training[id],normalizeTraining(character(id)));
   assert.equal(loaded.loadouts[id].item,null);
  }
  assert.equal(isPartyReady(loaded),true);
  resetSavedParty(storage);
  for(const c of roster)assertBlankCharacter(readSavedParty(storage),c.id);
 }
});

test('only selected teammates participate in duplicate item normalization',()=>{
 const selected=['sherry','hanna','hiro','margo','nanoka','coco'];
 const loadouts=Object.fromEntries(['ema',...selected].map(id=>[id,{item:['ema','sherry','hanna'].includes(id)?'sash':null,moves:moveNames(id)}]));
 const loaded=readSavedParty(memoryStorage({ids:selected,loadouts}));
 assert.equal(loaded.loadouts.sherry.item,'sash');
 assert.equal(loaded.loadouts.hanna.item,null);
});

test('reset removes the saved build and all remembered choices without removing unrelated profile data',()=>{
 const saved=completeParty();
 saved.loadouts.ema.item='specs';
 saved.loadouts.coco={item:'leftovers',moves:moveNames('coco'),ability:character('coco').ability};
 const storage=memoryStorage(saved);
 storage.setItem('unrelated-profile','keep-profile-and-rank');
 const reset=resetSavedParty(storage);
 assert.deepEqual(reset.ids,[]);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),null);
 assert.equal(storage.getItem('unrelated-profile'),'keep-profile-and-rank');
 for(const c of roster)assertBlankCharacter(reset,c.id);
 const reloaded=readSavedParty(storage);
 assert.deepEqual(reloaded.ids,[]);
 for(const c of roster)assertBlankCharacter(reloaded,c.id);
 const readded=normalizeTeamLoadouts(['ema','coco'],reloaded.loadouts);
 assert.deepEqual(readded.ema.moves,[null,null,null,null]);
 assert.deepEqual(readded.coco.moves,[null,null,null,null]);
 assert.equal(readded.ema.item,null);
 assert.equal(readded.coco.item,null);
 const rebuilt=completeParty();
 storage.setItem(BUILD_STORAGE_KEY,JSON.stringify(rebuilt));
 const afterSave=readSavedParty(storage);
 assert.equal(isPartyReady(afterSave),true);
 assertBlankCharacter(afterSave,'coco');
});

test('failed storage deletion leaves the original saved party intact',()=>{
 const storage=memoryStorage(completeParty()),before=storage.getItem(BUILD_STORAGE_KEY);
 storage.removeItem=()=>{throw new Error('storage deletion denied')};
 assert.throws(()=>resetSavedParty(storage),/storage deletion denied/);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),before);
 assert.equal(isPartyReady(readSavedParty(storage)),true);
});

test('a ready party needs six distinct known members with four distinct learned moves each',()=>{
 const ready=completeParty();
 assert.equal(isPartyReady(ready),true);
 assert.equal(isPartyReady({...ready,ids:ready.ids.slice(0,5)}),false);
 assert.equal(isPartyReady({...ready,ids:[...ready.ids.slice(0,5),ready.ids[0]]}),false);
 assert.equal(isPartyReady({...ready,ids:[...ready.ids.slice(0,5),'missing-character']}),false);
 for(const moves of [[null,null,null,null],['まもる',null,null,null],['まもる','まもる','みがわり','ねむる'],['unknown-move','まもる','みがわり','ねむる']]){
  const incomplete=structuredClone(ready);
  incomplete.loadouts.ema.moves=moves;
  assert.equal(isPartyReady(incomplete),false,JSON.stringify(moves));
 }
 const missing=structuredClone(ready);delete missing.loadouts.ema;
 assert.equal(isPartyReady(missing),false);
});

test('online battle validation rejects explicit empty move slots and accepts a completed rebuilt party',()=>{
 const ready=completeParty();
 assert.doesNotThrow(()=>normalizeParty(ready));
 for(const moves of [[null,null,null,null],[...moveNames('ema').slice(0,3),null]]){
  const incomplete=structuredClone(ready);incomplete.loadouts.ema.moves=moves;
  assert.throws(()=>normalizeParty(incomplete));
 }
});

test('reset and builder edits do not mutate the roster or CPU default battle moves',()=>{
 const original=structuredClone(roster);
 const empty=resetSavedParty(memoryStorage(completeParty()));
 empty.loadouts.ema.moves[0]='まもる';
 empty.training.ema.points[0]=32;
 assert.deepEqual(roster,original);
 const cpu=makeTeam(roster.map(c=>c.id));
 for(const c of cpu){
  const expected=original.find(x=>x.id===c.id);
  assert.deepEqual(c.moves.map(m=>m.name),expected.moves.map(m=>m.name));
  assert.equal(c.item,expected.item);
  assert.deepEqual(c.points,expected.points);
 }
});

test('each character preserves legal slots and blanks only removed or invalid moves after an update',()=>{
 for(const c of roster){
  const [a,b,d]=learnableMoves(c).filter(m=>!m.ohko).slice(0,3).map(m=>m.name);
  const names=[a,'削除された技（旧版）',b,d];
  const custom={moves:names,item:'sash',ability:c.ability};
  const loaded=normalizeLoadout(c,custom);
  assert.deepEqual(loaded.moves,[a,null,b,d],c.id);
  assert.equal(loaded.item,'sash');
  assert.deepEqual(configuredMoves(c,loaded).map(m=>m?.name??null),loaded.moves);
  assert.deepEqual(normalizeLoadout(c,{moves:[a,b]}).moves,[a,b,null,null]);
  assert.deepEqual(normalizeLoadout(c,{moves:[a,b,a,d]}).moves,[a,b,null,d]);
 }
});
test('updates preserve party order, training, items and legal move names without rewriting storage',()=>{
 const saved=completeParty();saved.ids.reverse();
 saved.loadouts.ema={ability:character('ema').ability,item:'specs',moves:['ムーンフォース','おとあらし','みがわり','ねむる']};
 saved.training.ema={points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100]};
 const storage=memoryStorage(saved),raw=storage.getItem(BUILD_STORAGE_KEY);
 const loaded=readSavedParty(storage);
 assert.deepEqual(loaded.ids,saved.ids);
 assert.deepEqual(loaded.training.ema,saved.training.ema);
 assert.equal(loaded.loadouts.ema.item,'specs');
 assert.deepEqual(loaded.loadouts.ema.moves,['ムーンフォース',null,'みがわり','ねむる']);
 assert.equal(configuredMoves(character('ema'),loaded.loadouts.ema)[0].lowerSpAChance,30);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),raw);
 assert.equal(isPartyReady(loaded),false);
 assert.deepEqual(readSavedParty(storage).loadouts.ema.moves,loaded.loadouts.ema.moves);
 loaded.loadouts.ema.moves[1]='まもる';
 loaded.loadouts.coco={item:'leftovers',ability:character('coco').ability,moves:['がむしゃら','でんじは','まもる','みがわり']};
 loaded.training.coco={points:[32,0,0,0,2,32],nature:[100,90,100,100,100,110]};
 saveParty(loaded,storage);
 const restored=readSavedParty(storage);
 assert.deepEqual(restored.ids,saved.ids);
 assert.deepEqual(restored.loadouts.coco,loaded.loadouts.coco);
 assert.deepEqual(restored.training.coco,loaded.training.coco);
 assert(isPartyReady(restored));
});

test('save and restore incomplete teams without permitting battle entry',()=>{
 const storage=memoryStorage();
 for(const count of [0,1,3,5,6]){
  const party=createEmptyParty();
  party.ids=ids.slice(0,count);
  const id=ids[0],c=character(id);
  const name=learnableMoves(c)[0].name;
  party.loadouts[id]={ability:c.ability,item:'sash',moves:[null,name,null,null]};
  party.training[id]={points:[32,0,0,0,0,0],nature:[100,100,100,100,100,100]};
  assert.doesNotThrow(()=>saveParty(party,storage));
  const restored=readSavedParty(storage);
  assert.deepEqual(restored.ids,party.ids);
  assert.deepEqual(restored.training[id],party.training[id]);
  assert.deepEqual(restored.loadouts[id],party.loadouts[id]);
  assert.equal(isPartyReady(restored),false);
  assert.throws(()=>normalizeParty(restored));
 }
 const before=storage.getItem(BUILD_STORAGE_KEY);
 assert.throws(()=>saveParty({ids:[ids[0],ids[0]]},storage));
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),before);
 saveParty(completeParty(),storage);
 assert.equal(isPartyReady(readSavedParty(storage)),true);
});

test('nine independent party slots keep legacy slot one and restore active selection',()=>{
 const storage=memoryStorage(completeParty());
 const legacy=storage.getItem(BUILD_STORAGE_KEY);
 assert.equal(PARTY_SLOT_COUNT,9);
 assert.equal(readActivePartySlot(storage),1);
 assert.equal(isPartyReady(readSavedParty(storage)),true);
 setActivePartySlot(2,storage);
 assert.deepEqual(readSavedParty(storage).ids,[]);
 const two=createEmptyParty();
 two.ids=['ema'];
 two.training.ema.points[0]=32;
 two.loadouts.ema.item='sash';
 two.loadouts.ema.moves[0]=learnableMoves(character('ema'))[0].name;
 saveParty(two,storage);
 setActivePartySlot(3,storage);
 const three=createEmptyParty();three.ids=['sherry'];saveParty(three,storage);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),legacy);
 assert.deepEqual(readSavedParty(storage).ids,['sherry']);
 assert.deepEqual(readSavedParty(storage,2),saveParty(two,storage,2));
 assert.equal(readActivePartySlot(storage),3);
 setActivePartySlot(2,storage);
 assert.deepEqual(readSavedParty(storage).ids,['ema']);
 assert.equal(readSavedParty(storage).training.ema.points[0],32);
 assert.equal(readSavedParty(storage).loadouts.ema.item,'sash');
 resetSavedParty(storage);
 assert.deepEqual(readSavedParty(storage).ids,[]);
 assert.equal(isPartyReady(readSavedParty(storage,1)),true);
 assert.deepEqual(readSavedParty(storage,3).ids,['sherry']);
 for(let slot=4;slot<=9;slot++){
  setActivePartySlot(slot,storage);
  assert.deepEqual(readSavedParty(storage).ids,[]);
  const draft=createEmptyParty();draft.ids=[roster[slot-1].id];
  saveParty(draft,storage);
 }
 for(let slot=4;slot<=9;slot++)assert.deepEqual(readSavedParty(storage,slot).ids,[roster[slot-1].id]);
 setActivePartySlot(2,storage);
 assert.throws(()=>setActivePartySlot(10,storage));
 assert.equal(readActivePartySlot(storage),2);
});

test('party names default to numbered slots, persist independently and do not alter builds',()=>{
 const storage=memoryStorage(completeParty());
 const legacy=storage.getItem(BUILD_STORAGE_KEY);
 for(let n=1;n<=9;n++)assert.equal(readPartyName(n,storage),`構築${n}`);
 assert.equal(savePartyName(1,'  ナノカ軸  ',storage),'ナノカ軸');
 savePartyName(9,'雨パ',storage);
 assert.equal(readPartyName(1,storage),'ナノカ軸');
 assert.equal(readPartyName(9,storage),'雨パ');
 assert.equal(readPartyName(2,storage),'構築2');
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),legacy);
 setActivePartySlot(9,storage);
 saveParty(createEmptyParty(),storage);
 resetSavedParty(storage);
 assert.equal(readPartyName(9,storage),'雨パ');
 assert.equal(savePartyName(9,'  ',storage),'構築9');
 assert.equal(Array.from(savePartyName(3,'あ'.repeat(30),storage)).length,PARTY_NAME_MAX_LENGTH);
 assert.throws(()=>savePartyName(10,'invalid',storage));
 assert.equal(readPartyName(1,storage),'ナノカ軸');
});

test('update notice is shown once per release and preserves saved builds',()=>{
 const releases=[{id:3},{id:2},{id:1}],storage=memoryStorage(completeParty());
 const before=storage.getItem(BUILD_STORAGE_KEY);
 assert.deepEqual(pendingReleases(storage,releases).map(r=>r.id),[3]);
 assert.equal(markReleaseSeen(storage,3),true);
 assert.deepEqual(pendingReleases(storage,releases),[]);
 assert.deepEqual(pendingReleases(storage,[{id:5},{id:4},...releases]).map(r=>r.id),[5,4]);
 markReleaseSeen(storage,2);
 assert.deepEqual(pendingReleases(storage,releases),[]);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),before);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.deepEqual(pendingReleases(blocked,releases).map(r=>r.id),[3]);
 assert.equal(markReleaseSeen(blocked,3),false);
});

test('update prompt detects removed saved selections without changing storage',()=>{
 const party=completeParty(),id=party.ids[0],storage=memoryStorage(party);
 assert.equal(savedPartyNeedsUpdate(storage),false);
 party.loadouts[id].moves[0]=null;storage.setItem(BUILD_STORAGE_KEY,JSON.stringify(party));
 assert.equal(savedPartyNeedsUpdate(storage),false);
 party.loadouts[id].moves[0]='廃止された技';storage.setItem(BUILD_STORAGE_KEY,JSON.stringify(party));
 const before=storage.getItem(BUILD_STORAGE_KEY);
 assert.equal(savedPartyNeedsUpdate(storage),true);
 assert.equal(storage.getItem(BUILD_STORAGE_KEY),before);
 assert.equal(readSavedParty(storage).loadouts[id].moves[0],null);
 party.ids[0]='removed-character';storage.setItem(BUILD_STORAGE_KEY,JSON.stringify(party));
 assert.equal(savedPartyNeedsUpdate(storage),true);
});

test('retired moves are removed once, leaving a playable saved party with other choices unchanged',()=>{
 const party=completeParty(),id=party.ids[0];
 const retained=party.loadouts[id].moves.slice(1);
 party.loadouts[id].moves[0]='廃止された技';party.loadouts[id].item='specs';
 const storage=memoryStorage(party);
 const result=repairSavedParty(storage);
 assert.deepEqual(result.removed.map(x=>[x.character,x.move]),[[character(id).name,'廃止された技']]);
 assert.deepEqual(result.party.loadouts[id].moves,[null,...retained]);
 assert.equal(result.party.loadouts[id].item,'specs');
 assert.deepEqual(result.party.training[id],party.training[id]);
 assert.equal(isPartyReady(result.party),true);
 assert.equal(isPartyReady(readSavedParty(storage)),true);
 assert.equal(repairSavedParty(storage).removed.length,0);
 assert.equal(normalizeParty(result.party).builds[id].moves.length,3);
 const state=makeTeam([id],normalizeParty(result.party).builds)[0];
 assert.equal(state.pp.length,3);
 const unrelated=structuredClone(result.party);unrelated.loadouts[id].moves[1]=null;
 assert.equal(isPartyReady(unrelated),false);
});
