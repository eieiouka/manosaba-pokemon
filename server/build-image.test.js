import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildImageEntries,buildImageSize} from '../src/build-image.js';
import {createEmptyParty} from '../src/build-storage.js';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';

test('image exports the current unsaved draft and all training and nature values',()=>{
 const party=createEmptyParty(),c=roster[0];
 party.ids=[c.id,roster[1].id];
 const moves=learnableMoves(c).slice(0,4).map(m=>m.name);
 party.loadouts[c.id]={ability:c.ability,item:'sash',moves};
 party.training[c.id]={points:[32,0,2,0,0,32],nature:[100,90,100,100,100,110]};
 const before=structuredClone(party),entries=buildImageEntries(party);
 assert.equal(entries.length,6);assert.equal(entries[0].name,c.name);
 assert.equal(entries[0].item,'きあいのタスキ');
 assert.equal(entries[0].ability,c.ability);
 assert.deepEqual(entries[0].moves.map(m=>m.name),moves);
 assert.deepEqual(entries[0].points,[32,0,2,0,0,32]);
 assert.deepEqual(entries[0].nature,[100,90,100,100,100,110]);
 assert.deepEqual(entries[1].moves,[null,null,null,null]);
 assert.equal(entries[2],null);assert.deepEqual(party,before);
 assert.deepEqual(buildImageSize(true),{width:3200,height:1800});
 assert.deepEqual(buildImageSize(false),{width:3000,height:2000});
});
