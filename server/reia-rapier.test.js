import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,configuredMoves} from '../src/build-loadout.js';
import {damage,damageRange,hitLimit,minimumHits,expectedHits,startSequence,resolveSequence} from '../src/battle.js';
const species=roster.find(c=>c.id==='reia');
const rapier=learnableMoves(species).find(m=>m.name==='きりさくレイピア');
const wait={name:'待機',type:'normal',category:'status',power:0,accuracy:100,pp:100,amnesia:true};
const action={kind:'move',index:0};
const fixture=(item=null)=>startSequence(['reia'],['margo'],null,{pvp:true,playerBuilds:{reia:{item:null,moves:[rapier]}},cpuBuilds:{margo:{item,ability:null,moves:[wait]}}}).at(-1).state;
const play=s=>resolveSequence(s,action,()=>.5,{exactActions:true,pvp:true,opponentAction:action}).at(-1).state;
test('Rapier is an unchanged steel move ID with power 70, exactly two hits, no stat penalty',()=>{
 assert.equal(rapier.power,70);assert.equal(rapier.type,'steel');assert.equal(rapier.category,'physical');assert.equal(rapier.accuracy,100);assert.equal(rapier.pp,8);assert.equal(rapier.contact,true);
 assert(!rapier.selfDefenseDown);
 assert.equal(configuredMoves(species,{moves:['きりさくレイピア']})[0].power,70);
 const s=fixture(),[a,d]=s.teams.map(t=>t[0]);assert.equal(hitLimit(s,rapier),2);assert.equal(expectedHits(s,a,rapier),2);assert.equal(minimumHits(s,a,rapier),2);
 const dealt=damage(a,d,rapier,93,false,false,s);assert(d.hp>dealt*2);
 const n=play(s);assert.equal(n.teams[1][0].hp,d.hp-2*dealt);assert.equal(n.teams[0][0].pp[0],rapier.pp-1);
 assert.equal(n.teams[0][0].stages[2],0);assert.equal(n.teams[0][0].stages[4],0);assert(n.logs.some(x=>x.includes('2回当たった')));
});
test('the two hits can break a substitute, and bypass a full-HP Focus Sash',()=>{
 let s=fixture();let [a,d]=s.teams.map(t=>t[0]);d.subHp=1;const dealt=damage(a,d,rapier,93,false,false,s);let n=play(s);
 assert.equal(n.teams[1][0].subHp,0);assert.equal(n.teams[1][0].hp,d.hp-dealt);
 s=fixture('sash');[a,d]=s.teams.map(t=>t[0]);d.hp=d.maxHp=d.stats[0]=1;n=play(s);
 assert.equal(n.teams[1][0].hp,0);assert(n.logs.some(x=>x.includes('2回当たった')));
});
test('damage preview includes both rapier hits for online and CPU battles',()=>{
 const s=fixture(),[a,d]=s.teams.map(t=>t[0]);
 const two=damageRange(s,a,d,rapier),single=damageRange(s,a,d,{...rapier,multiHit:undefined});
 assert(two.min>=single.min*2);assert(two.max>=single.max*2);
});
