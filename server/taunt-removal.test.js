import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,normalizeLoadout,removeRetiredMoves,hasUnavailableSelection} from '../src/build-loadout.js';
import {cpuVariants} from '../src/cpu-core.js';
import {normalizeParty} from './index.js';

const species=id=>roster.find(c=>c.id===id);

test('Taunt is retired only for Reia and Ema and CPU sets remain legal',()=>{
 const taunt=learnableMoves(species('hiro')).find(m=>m.taunt);
 assert(taunt);
 for(const id of ['reia','ema']){
  const c=species(id);
  assert(!learnableMoves(c).some(m=>m.taunt||m.name==='ちょうはつ'));
  assert(!learnableMoves({...c,moves:[...c.moves,taunt]}).some(m=>m.taunt||m.name==='ちょうはつ'));
  for(const v of cpuVariants(id)){
   assert.equal(v.moves.length,4);
   assert(v.moves.every(m=>m&&!m.taunt));
  }
 }
 for(const id of ['sherry','hiro','margo','nanoka','anan','noa','arisa','coco'])
  assert(learnableMoves(species(id)).some(m=>m.taunt),id);
});

test('Retired Taunt slots are cleared without changing the rest of the stored party',()=>{
 const ids=['reia','ema','hiro','sherry','noa','coco'];
 const loadouts=Object.fromEntries(ids.map(id=>[id,{moves:species(id).moves.map(m=>m.name),item:null,ability:species(id).ability}]));
 loadouts.reia.moves[1]='ちょうはつ';
 loadouts.ema.moves[2]='ちょうはつ';
 loadouts.reia.item='orb';
 loadouts.ema.item='scarf';
 const raw={ids,loadouts,training:{reia:{points:[2,32,0,0,0,32]},ema:{points:[2,0,0,32,0,32]}}};
 assert(hasUnavailableSelection(raw));
 const {party,removed}=removeRetiredMoves(raw);
 assert.deepEqual(removed.map(({id,slot,move})=>[id,slot,move]),[['reia',1,'ちょうはつ'],['ema',2,'ちょうはつ']]);
 assert.deepEqual(party.training,raw.training);
 for(const [id,slot] of [['reia',1],['ema',2]]){
  const expected=[...raw.loadouts[id].moves];expected[slot]=null;
  assert.deepEqual(normalizeLoadout(species(id),raw.loadouts[id]).moves,expected);
  assert.deepEqual(party.loadouts[id],{...raw.loadouts[id],moves:expected});
  assert.deepEqual(normalizeParty(raw).builds[id].moves.map(m=>m.name),expected.filter(Boolean));
 }
 assert(!hasUnavailableSelection(party));
 assert.equal(removeRetiredMoves(party).removed.length,0);
});

test('Ema loses Encore but Margo keeps it; saved slots and CPU sets remain legal',()=>{
 const ema=species('ema'),encore=learnableMoves(species('margo')).find(m=>m.encore);
 assert(encore);
 const isEncore=m=>m.encore||m.name==='アンコール';
 assert(!learnableMoves(ema).some(isEncore));
 assert(!learnableMoves({...ema,moves:[...ema.moves,encore]}).some(isEncore));
 for(const v of cpuVariants('ema'))assert(v.moves.length===4&&v.moves.every(m=>m&&!isEncore(m)));
 const ids=['ema','reia','hiro','sherry','noa','coco'];
 const loadouts=Object.fromEntries(ids.map(id=>[id,{moves:species(id).moves.map(m=>m.name),item:null,ability:species(id).ability}]));
 loadouts.ema={...loadouts.ema,item:'scarf',moves:['まじょごろし','アンコール','ちょうはつ','ムーンフォース']};
 const raw={ids,loadouts,training:{ema:{points:[2,0,0,32,0,32]}}};
 const {party,removed}=removeRetiredMoves(raw);
 assert.deepEqual(removed.map(x=>[x.id,x.move,x.slot]),[['ema','アンコール',1],['ema','ちょうはつ',2]]);
 assert.deepEqual(party.loadouts.ema,{...raw.loadouts.ema,moves:['まじょごろし',null,null,'ムーンフォース']});
 assert.deepEqual(party.training,raw.training);
 assert.deepEqual(normalizeParty(raw).builds.ema.moves.map(m=>m.name),['まじょごろし','ムーンフォース']);
});

test('Ema loses Yawn and Thunder Wave only; retired slots are cleared and CPU sets remain legal',()=>{
 const ema=species('ema'),retired=['あくび','でんじは'];
 const yawn=learnableMoves(species('noa')).find(m=>m.name==='あくび');
 const thunderWave=learnableMoves(species('coco')).find(m=>m.name==='でんじは');
 assert(yawn&&thunderWave);
 for(const id of ['margo','anan','miria','noa'])assert(learnableMoves(species(id)).some(m=>m.name==='あくび'));
 assert(!learnableMoves(ema).some(m=>retired.includes(m.name)));
 assert(!learnableMoves({...ema,moves:[...ema.moves,yawn,thunderWave]}).some(m=>retired.includes(m.name)));
 for(const v of cpuVariants('ema'))assert(v.moves.length===4&&v.moves.every(m=>m&&!retired.includes(m.name)));
 const ids=['ema','reia','hiro','sherry','noa','coco'];
 const loadouts=Object.fromEntries(ids.map(id=>[id,{moves:species(id).moves.map(m=>m.name),item:null,ability:species(id).ability}]));
 loadouts.ema={...loadouts.ema,item:'scarf',moves:['あくび','まじょごろし','でんじは','ムーンフォース']};
 const raw={ids,loadouts,training:{ema:{points:[2,0,0,32,0,32]}}};
 assert(hasUnavailableSelection(raw));
 const {party,removed}=removeRetiredMoves(raw);
 assert.deepEqual(removed.map(x=>[x.id,x.move,x.slot]),[['ema','あくび',0],['ema','でんじは',2]]);
 assert.deepEqual(party.loadouts.ema,{...raw.loadouts.ema,moves:[null,'まじょごろし',null,'ムーンフォース']});
 assert.deepEqual(party.training,raw.training);
 assert.deepEqual(normalizeParty(raw).builds.ema.moves.map(m=>m.name),['まじょごろし','ムーンフォース']);
 assert(!hasUnavailableSelection(party));
});
