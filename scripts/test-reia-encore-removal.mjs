import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,normalizeLoadout,configuredMoves} from '../src/build-loadout.js';
import {makeTeam} from '../src/battle.js';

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
