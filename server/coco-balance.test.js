import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,effectiveness} from '../src/data.js';
import {makeTeam,damage,rankedStat,startSequence,resolveSequence} from '../src/battle.js';
import {learnableMoves,normalizeLoadout,hasUnavailableSelection} from '../src/build-loadout.js';
import {BUILD_STORAGE_KEY,readSavedParty,saveParty,repairSavedParty,savedPartyNeedsUpdate,exportPartyBundle,importPartyBundle} from '../src/build-storage.js';
import {normalizeParty} from './index.js';
import {encodePartyBundle,decodePartyBundle} from './party-sync.js';

const coco=roster.find(c=>c.id==='coco');
const jolly=[100,100,100,90,100,110];
const action=index=>({kind:'move',index});
const getMove=(id,name)=>{
 const move=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);
 assert(move,`${id} must still learn ${name}`);
 return move;
};
const play=(state,index=0)=>resolveSequence(state,action(index),()=>0,{pvp:true,exactActions:true,opponentAction:action(0)});

test('Coco is Electric/Psychic with the requested defensive matchups and only its base Speed increased',()=>{
 assert.deepEqual(new Set(coco.types),new Set(['electric','psychic']));
 assert.deepEqual(coco.base,[73,81,64,48,69,101]);
 for(const [type,multiplier] of Object.entries({fairy:1,bug:2,steel:.5,ghost:2,dark:2,ground:2,fighting:.5})){
  assert.equal(effectiveness(type,coco.types),multiplier,type);
 }
 const trained=makeTeam(['coco'],{coco:{points:[32,0,2,0,0,32],nature:jolly}})[0];
 assert.deepEqual(trained.stats,[180,101,86,61,89,168]);
 assert.equal(rankedStat(trained,5),168);
});

test('Electric Coco is immune to both Thunder Wave and damaging-move paralysis in resolved turns',()=>{
 for(const name of ['でんじは','10まんボルト','のしかかり']){
  const state=startSequence(['coco'],['coco'],null,{
   pvp:true,
   playerBuilds:{coco:{ability:null,item:null,moves:[getMove('coco','せんりがん')]}},
   cpuBuilds:{coco:{ability:null,item:null,moves:[getMove('coco',name)]}}
  }).at(-1).state;
  const susceptible=structuredClone(state);
  susceptible.teams[0][0].types=['psychic','dark'];
  const immune=play(state).at(-1).state.teams[0][0];
  const affected=play(susceptible).at(-1).state.teams[0][0];
  assert(immune.hp>0,name);
  assert.equal(immune.status,null,name+' cannot paralyze an Electric target');
  assert.equal(affected.status,'paralysis',name+' must hit and trigger under the fixed roll');
 }
});

test('Coco retains physical Power Trip but no longer receives Dark STAB',()=>{
 const attacker=makeTeam(['coco'])[0],defender=makeTeam(['hiro'])[0];
 const move=getMove('coco','つけあがる');
 assert.equal(move.type,'dark');assert.equal(move.category,'physical');assert.equal(move.storedPower,true);
 attacker.stages[1]=2;attacker.stages[5]=2;
 // Four positive stages make 100 power; A202 against B107 gives 85 before STAB.
 assert.equal(damage(attacker,defender,move,100),85);
 assert.equal(damage({...attacker,types:['psychic','dark']},defender,move,100),127);
});

function memoryStorage(){
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
}
function legacyParty(moves){
 const ids=['coco','ema','sherry','hanna','hiro','noa'];
 return {
  ids,
  training:{coco:{points:[2,32,0,0,0,32],nature:jolly}},
  loadouts:Object.fromEntries(ids.map(id=>{
   const character=roster.find(c=>c.id===id);
   return [id,{ability:character.ability,item:id==='coco'?'leftovers':null,moves:id==='coco'?[...moves]:character.moves.map(m=>m.name)}];
  }))
 };
}

test('all previously learned Dark moves survive saved builds, repair, server normalization and cloud round trips',()=>{
 const oldDarkSets=[
  ['つけあがる','かみくだく','ふいうち','はたきおとす'],
  ['つじぎり','かみつく','イカサマ','じごくづき'],
  ['あくのはどう','バークアウト','ダークバースト','ちょうはつ']
 ];
 const storage=memoryStorage();
 for(const [index,moves] of oldDarkSets.entries()){
  const slot=index+1,key=slot===1?BUILD_STORAGE_KEY:BUILD_STORAGE_KEY+'-slot-'+slot;
  const raw=legacyParty(moves),serialized=JSON.stringify(raw);
  storage.setItem(key,serialized);
  assert.deepEqual(normalizeLoadout(coco,raw.loadouts.coco),raw.loadouts.coco);
  assert.equal(hasUnavailableSelection(raw),false);
  assert.equal(savedPartyNeedsUpdate(storage,slot),false);
  const repaired=repairSavedParty(storage,slot);
  assert.deepEqual(repaired.removed,[]);
  assert.equal(storage.getItem(key),serialized,'a type change must not erase legacy move slots');
  const saved=saveParty(repaired.party,storage,slot),restored=readSavedParty(storage,slot);
  assert.deepEqual(saved.loadouts.coco,raw.loadouts.coco);
  assert.deepEqual(restored.loadouts.coco,raw.loadouts.coco);
  assert.deepEqual(restored.training.coco,raw.training.coco);
  const normalized=normalizeParty(restored),member=makeTeam(['coco'],normalized.builds)[0];
  assert.deepEqual(member.moves.map(m=>m.name),moves);
  assert.deepEqual(new Set(member.types),new Set(['electric','psychic']));
  assert.equal(member.stats[5],168);
  assert.equal(member.item,'leftovers');assert.equal(member.ability,'きまぐれ');
  assert.equal(JSON.stringify(raw),serialized,'normalization must not mutate the input build');
 }
 const {packed}=encodePartyBundle(exportPartyBundle(storage));
 const bundle=decodePartyBundle({revision:1,packed}),otherDevice=memoryStorage();
 importPartyBundle(bundle,otherDevice);
 for(const [index,moves] of oldDarkSets.entries()){
  const restored=readSavedParty(otherDevice,index+1),raw=legacyParty(moves);
  assert.deepEqual(restored.loadouts.coco,raw.loadouts.coco);
  assert.deepEqual(restored.training.coco,raw.training.coco);
  assert.deepEqual(normalizeParty(restored).builds.coco.moves.map(m=>m.name),moves);
 }
});

for(const [hp,substituteHp,protectedHp] of [
 [180,[146,123,100,77,54,31],[157,134,111,88,65,42]],
 [179,[146,124,102,80,58,36,14],[157,135,113,91,69,47,25]],
 [178,[145,123,101,79,57,35,13],[156,134,112,90,68,46,24]],
 [177,[144,122,100,78,56,34,12],[155,133,111,89,67,45,23]]
])test(`HP ${hp} permits ${substituteHp.length} broken Substitutes when alternating Protect with only Leftovers recovery`,()=>{
 let state=startSequence(['coco'],['noa'],null,{
  pvp:true,
  playerBuilds:{coco:{points:[hp-148,0,2,0,0,32],nature:jolly,item:'leftovers',moves:[getMove('coco','みがわり'),getMove('coco','まもる')]}},
  cpuBuilds:{noa:{item:null,moves:[getMove('noa','ムーンフォース')]}}
 }).at(-1).state;
 assert.equal(state.teams[0][0].maxHp,hp);
 assert.deepEqual(state.teams[0][0].pp,[16,16]);
 assert.equal(state.teams[0][0].ability,'きまぐれ');
 const cost=Math.floor(hp/4);
 // Both actions are explicit. The zero RNG roll always lands Moonblast,
 // including through any evasion boost; each hit must break the new decoy.
 // Moody remains active, while Leftovers is the only source of HP recovery.
 for(let i=0;i<substituteHp.length;i++){
  assert(state.teams[0][0].hp>cost);
  const steps=play(state);
  assert(steps.some(step=>step.state.teams[0][0].subHp===cost),'Substitute is actually created');
  state=steps.at(-1).state;
  assert.equal(state.winner,null);
  assert.equal(state.teams[0][0].subHp,0,'the opponent breaks every Substitute');
  assert.equal(state.teams[0][0].hp,substituteHp[i],'only the Substitute cost and Leftovers affect body HP');
  state=play(state,1).at(-1).state;
  assert.equal(state.winner,null);
  assert.equal(state.teams[0][0].hp,protectedHp[i],'Protect buys exactly one more Leftovers recovery');
  assert.deepEqual(state.teams[0][0].pp,[15-i,15-i]);
 }
 const count=substituteHp.length;
 assert.equal(state.teams[0][0].substituteAttempts,count);
 assert(state.teams[0][0].hp<=cost);
 const failed=play(state);
 assert(failed.every(step=>step.state.teams[0][0].subHp===0),'the next Substitute fails for insufficient HP');
 const end=failed.at(-1).state;
 assert.equal(end.teams[0][0].substituteAttempts,count+1);
 assert.equal(end.teams[0][0].pp[0],15-count);
 assert.equal(end.teams[0][0].hp,0,'the unprotected body is then knocked out');
 assert.equal(end.winner,1);
});
