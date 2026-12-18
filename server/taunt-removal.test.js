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
