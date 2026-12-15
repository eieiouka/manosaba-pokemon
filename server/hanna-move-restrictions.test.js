import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {hannaForbiddenMove} from '../src/expanded-moves.js';
import {learnableMoves,normalizeLoadout,removeRetiredMoves,hasUnavailableSelection} from '../src/build-loadout.js';
import {normalizeParty} from './index.js';

test('Hanna loses every positive-priority and other powder move, including Sucker Punch, Shadow Sneak and Protect',()=>{
 const hanna=roster.find(c=>c.id==='hanna');
 const moves=learnableMoves(hanna);
 assert(moves.length>20);
 assert(moves.every(m=>!hannaForbiddenMove(m)), 'no forbidden move can enter Hanna learnset');
 for(const name of ['ふいうち','かげうち','でんこうせっか','マッハパンチ','ねこだまし','まもる','ねむりごな']){
  assert(!moves.some(m=>m.name===name),name+' must not be learnable');
 }
 assert(moves.some(m=>m.name==='ブレイブバード'),'Brave Bird must remain');
 assert(moves.some(m=>m.name==='こうごうせい'),'non-powder support remains');
 assert(moves.some(m=>m.name==='リーフブレード'),'signature normal attacks remain');
 assert.deepEqual(normalizeLoadout(hanna,{moves:['ねむりごな','しびれごな','かげうち','まもる']}).moves,[null,'しびれごな',null,null]);
});

test('other characters keep their own priority moves',()=>{
 const sherry=roster.find(c=>c.id==='sherry');
 const hiro=roster.find(c=>c.id==='hiro');
 assert(learnableMoves(sherry).some(m=>m.name==='マッハパンチ'));
 assert(learnableMoves(hiro).some(m=>m.name==='でんこうせっか'));
});

test('existing Hanna party loses only retired slots and remains server-playable',()=>{
 const raw={ids:['hanna','sherry','ema','hiro','margo','nanoka'],loadouts:{
  hanna:{item:'sash',moves:['ねむりごな','しびれごな','かげうち','ブレイブバード']}
 }};
 assert.equal(hasUnavailableSelection(raw),true);
 const {party,removed}=removeRetiredMoves(raw);
 assert.deepEqual(removed.map(m=>m.move),['ねむりごな','かげうち']);
 assert.deepEqual(party.loadouts.hanna.moves,[null,'しびれごな',null,'ブレイブバード']);
 assert.deepEqual([...party.updateRemovedSlots.hanna].sort(),[0,2]);
 assert.equal(hasUnavailableSelection(party),false);
 const prepared=normalizeParty(party);
 assert.deepEqual(prepared.builds.hanna.moves.map(m=>m.name),['しびれごな','ブレイブバード']);
 assert.equal(prepared.builds.hanna.item,'sash');
 const direct=normalizeParty(raw);
 assert.deepEqual(direct.builds.hanna.moves.map(m=>m.name),['しびれごな','ブレイブバード']);
});

