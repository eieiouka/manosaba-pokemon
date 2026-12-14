import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {makeTeam,startSequence,resolveSequence,damage} from '../src/battle.js';
const get=(id,name)=>{const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);assert(m,name);return m};
const action=index=>({kind:'move',index});
const play=(s,a,b)=>resolveSequence(s,action(a),()=>.5,{pvp:true,exactActions:true,opponentAction:action(b)}).at(-1).state;
const setup=(item=null,foe='noa',foeMoves=['まもる'])=>startSequence(['margo'],[foe],null,{pvp:true,playerBuilds:{margo:{item,moves:['ミストフィールド','サイコフィールド','まもる','さいみんじゅつ'].map(n=>get('margo',n))}},cpuBuilds:{[foe]:{item:null,moves:foeMoves.map(n=>get(foe,n))}}}).at(-1).state;
test('Margo learns both terrains, overwrites the previous terrain, extends duration with terrain extender',()=>{
 const a=play(setup(),0,0);assert.equal(a.mistyTerrain,4);assert.equal(a.psychicTerrain,0);
 const b=play(a,1,0);assert.equal(b.mistyTerrain,0);assert.equal(b.psychicTerrain,4);
 const c=play(setup('terrain'),0,0);assert.equal(c.mistyTerrain,7);
});
test('Misty Terrain blocks sleep and weakens Dragon attacks against grounded targets, but not Flying targets',()=>{
 const s=play(setup(),0,0);const a=s.teams[0][0],d=s.teams[1][0];
 const dragon={name:'dragon',type:'dragon',category:'physical',power:100,accuracy:100};
 const neutral={...d,types:['normal'],ability:null};assert(damage(a,neutral,dragon,100,false,false,s)<damage(a,neutral,dragon,100,false,false));
 const flying={...neutral,types:['flying']};assert.equal(damage(a,flying,dragon,100,false,false,s),damage(a,flying,dragon,100,false,false));
 const n=play(s,3,0);assert.equal(n.teams[1][0].status,null);assert(n.logs.some(l=>l.includes('ミストフィールドに守られた')));
});
test('Misty Terrain prevents Flame Orb activation but does not cure existing burn',()=>{
 const s=setup(null,'coco',['まもる']);s.teams[1][0].item='flameOrb';
 const n=play(s,0,0);assert.equal(n.teams[1][0].status,null);
 n.teams[1][0].status='burn';const next=play(n,2,0);assert.equal(next.teams[1][0].status,'burn');
});

test('Terrain grants follow psychic typing and explicit Misty Terrain and Meruru exceptions',()=>{
 for(const c of roster){
  const pool=learnableMoves(c);
  assert.equal(pool.some(m=>m.psychicTerrain),c.types.includes('psychic')||c.id==='meruru',c.id+' psychic');
  assert.equal(pool.some(m=>m.mistyTerrain),['margo','ema','noa','meruru'].includes(c.id),c.id+' misty');
 }
});
