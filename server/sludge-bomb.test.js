import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence} from '../src/battle.js';
const get=(id,name)=>{const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);assert(m,name);return m};
const move=get('anan','ヘドロばくだん');
const action={kind:'move',index:0};
const setup=()=>startSequence(['anan'],['hiro'],null,{pvp:true,playerBuilds:{anan:{item:null,moves:[move]}},cpuBuilds:{hiro:{item:null,moves:[get('hiro','つるぎのまい')]}}}).at(-1).state;
const play=(s,r)=>resolveSequence(s,action,()=>r,{pvp:true,exactActions:true,opponentAction:action}).at(-1).state;
test('Sludge Bomb has 30 percent poison chance in all available learnsets',()=>{
 assert.equal(move.power,90);assert.equal(move.accuracy,100);assert.equal(move.poisonChance,30);
 for(const c of roster)for(const m of learnableMoves(c).filter(m=>m.name===move.name))assert.equal(m.poisonChance,30,c.id);
});
test('Sludge Bomb inflicts poison below 30 percent, not at the threshold',()=>{
 const n=play(setup(),.29);assert.equal(n.teams[1][0].status,'poison');
 assert(n.logs.some(x=>x.includes('どくを浴びた')));
 assert.equal(play(setup(),.30).teams[1][0].status,null);
});
test('Sludge Bomb respects poison immunity and Misty Terrain',()=>{
 const s=setup();s.mistyTerrain=5;
 assert.equal(play(s,.29).teams[1][0].status,null);
 for(const type of ['poison','steel']){const t=setup();t.teams[1][0].types=[type];assert.equal(play(t,.29).teams[1][0].status,null);}
});
