import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,normalizeLoadout,configuredMoves,removeRetiredMoves} from '../src/build-loadout.js';
import {makeTeam} from '../src/battle.js';
import {pendingReleases,markReleaseSeen,RELEASES} from '../src/release-notes.js';

const reia=roster.find(c=>c.id==='reia');
assert(!reia.moves.some(m=>m.encore||m.name==='アンコール'));
assert(!learnableMoves(reia).some(m=>m.encore||m.name==='アンコール'));
for(const moves of [
 ['きりさくレイピア','インファイト','つるぎのまい','アンコール'],
 ['きりさくレイピア','たいあたり','つるぎのまい','アンコール']
]){
 const custom={moves,item:'orb',ability:reia.ability};
 const normalized=normalizeLoadout(reia,custom);
 assert.equal(normalized.moves.length,4);
 assert.deepEqual(normalized.moves.slice(0,3),moves.slice(0,3));
 assert(!normalized.moves.includes('アンコール'));
 assert.equal(normalized.item,custom.item);
 assert(!configuredMoves(reia,normalized).filter(Boolean).some(m=>m.encore));
}
assert(!makeTeam(['reia'])[0].moves.some(m=>m.encore));
console.log('Reia Encore removed from default and learnable moves; existing builds preserved.');

assert(learnableMoves(roster.find(c=>c.id==='margo')).some(m=>m.name==='アンコール'));
assert(!learnableMoves(roster.find(c=>c.id==='ema')).some(m=>m.name==='アンコール'));
const original={ids:['reia'],loadouts:{reia:{moves:['きりさくレイピア','アンコール','つるぎのまい','インファイト'],item:'orb',ability:reia.ability}},training:{reia:[2,32,0,0,0,32]}};
const {party,removed}=removeRetiredMoves(original);
assert.deepEqual(party.loadouts.reia.moves,['きりさくレイピア',null,'つるぎのまい','インファイト']);
assert.deepEqual(party.updateRemovedSlots.reia,[1]);
assert.deepEqual(party.training,original.training);
assert.equal(party.loadouts.reia.item,original.loadouts.reia.item);
assert.equal(party.loadouts.reia.ability,original.loadouts.reia.ability);
assert.deepEqual(removed.map(x=>[x.id,x.move,x.slot]),[['reia','アンコール',1]]);
const values=new Map();const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
markReleaseSeen(storage,49);
assert.match(RELEASES.find(r=>r.id===50).changes.join(' '),/蓮見レイアから「アンコール」を削除/);
assert(pendingReleases(storage).some(r=>r.id===50));
markReleaseSeen(storage,RELEASES[0].id);assert.deepEqual(pendingReleases(storage),[]);
console.log('Other Encore users, saved slot cleanup and one-time release notice verified.');
