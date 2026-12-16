import {test} from 'node:test';
import assert from 'node:assert/strict';
import {view,allowedActions} from './index.js';
import {startSequence,resolveSequence,damageRange} from '../src/battle.js';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {publicPosition} from '../src/public-position.js';
import {onlineDamageRange} from '../src/online-damage.js';

const get=(id,name)=>learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);
const command=index=>({kind:'move',index});
const wait=get('noa','めいそう');
function fixture(){
 return startSequence(['coco','hanna'],['noa','hiro'],null,{
  playerBuilds:{coco:{item:null,moves:[get('coco','ほっぺすりすり'),get('coco','いちゃもん')]},hanna:{item:null}},
  cpuBuilds:{noa:{item:null,moves:[wait,get('noa','アクアリング')]},hiro:{item:null}}
 }).at(-1).state;
}
function match(state){
 return {id:'move-batch-view',state,result:null,rated:false,revision:1,selections:[[],[]],actions:[null,null],
  players:state.teams.map((team,i)=>({profile:{nickname:'test-'+i,rating:1000,wins:0,losses:0,draws:0},party:{ids:team.map(c=>c.id)},code:''}))};
}

test('PvP current state and playback expose new visible effects without private build fields',()=>{
 const s=fixture(),enemy=s.teams[1][0];
 s.electricTerrain=4;s.stickyWeb=[true,false];enemy.torment=true;enemy.aquaRing=true;
 enemy.originalAbility='てんねん';enemy.originalAbilityDescription='public exchange history';
 const m=match(s);m.animation={id:1,steps:[{state:s,delay:0}]};
 for(const side of [0,1]){
  const projected=view(m,side);
  for(const b of [projected.battle,projected.animation.frames[0].battle]){
   assert.equal(b.electricTerrain,4);assert.deepEqual(b.stickyWeb,[true,false]);
   if(side===0){assert.equal(b.enemy.torment,true);assert.equal(b.enemy.aquaRing,true);}
   for(const key of ['stats','moveset','points','nature','pp','originalAbility','originalAbilityDescription'])assert.equal(b.enemy[key],undefined,key);
  }
 }
 const first=view(m,0),second=view(m,1);
 assert.deepEqual(first.battle.own,s.teams[0]);assert.deepEqual(second.battle.own,s.teams[1]);
});

test('online electric damage preview uses the same terrain multiplier as CPU battles',()=>{
 const s=fixture(),a=s.teams[0][0],d=s.teams[1][0],move=a.moves[0];
 const dry=onlineDamageRange(view(match(s),0),move);
 s.electricTerrain=5;
 const wet=onlineDamageRange(view(match(s),0),move);
 assert.deepEqual(wet,damageRange(s,a,d,move));
 assert(wet.min>dry.min);assert(wet.max>dry.max);
 a.ability='ふゆう';
 assert.deepEqual(onlineDamageRange(view(match(s),0),move),dry,'an airborne attacker receives no electric boost');
});

test('the public CPU position retains observed new effects and only disclosed ability exchange history',()=>{
 const s=fixture(),foe=s.teams[0][0];
 s.electricTerrain=3;s.stickyWeb=[false,true];
 Object.assign(foe,{torment:true,aquaRing:true,previousMoveFailed:true,moveFailedThisTurn:false});
 const p=publicPosition(s,1),seen=p.teams[0][0];
 assert.equal(p.electricTerrain,3);assert.deepEqual(p.stickyWeb,[false,true]);
 for(const key of ['torment','aquaRing','previousMoveFailed','moveFailedThisTurn'])assert.equal(seen[key],foe[key]);
 assert.equal(seen.originalAbility,undefined);
 foe.originalAbility='PRIVATE';foe.originalAbilityDescription='PRIVATE';
 assert.deepEqual(publicPosition(s,1),p,'unrevealed starting abilities remain private');
 Object.assign(foe,{revealedAbility:true,ability:'てんねん',abilityDescription:'new public ability',originalAbility:'やつあたり',originalAbilityDescription:'original public ability'});
 const swapped=publicPosition(s,1).teams[0][0];
 assert.equal(swapped.ability,'てんねん');assert.equal(swapped.abilityDescription,'new public ability');
 assert.equal(swapped.originalAbility,'やつあたり');assert.equal(swapped.originalAbilityDescription,'original public ability');
});

test('PvP legal actions honor Torment and choice lock together without exposing opponent commands',()=>{
 const s=fixture(),a=s.teams[0][0];
 Object.assign(a,{torment:true,lastMove:0,item:'band',lockedMove:0});
 const m=match(s),actions=allowedActions(m,0);
 assert(actions.some(x=>x.kind==='move'&&x.index===-1),'Struggle remains available');
 assert(!actions.some(x=>x.kind==='move'&&x.index===0));
 assert(!actions.some(x=>x.kind==='move'&&x.index===1));
 assert(actions.some(x=>x.kind==='switch'));
 m.actions[1]=command(1);
 assert.equal(view(m,0).battle.pendingSwitch,undefined);
});

test('Skill Swap restoration survives the public CPU projection',()=>{
 let s=startSequence(['miria','noa'],['coco','hiro'],null,{
  playerBuilds:{miria:{item:null,moves:[get('miria','スキルスワップ')]},noa:{item:null}},
  cpuBuilds:{coco:{item:null,ability:'エレキメーカー',moves:[wait]},hiro:{item:null}}
 }).at(-1).state;
 s=resolveSequence(s,command(0),()=>.5,{pvp:true,opponentAction:command(0)}).at(-1).state;
 assert.equal(s.teams[0][0].ability,'エレキメーカー');
 const p=publicPosition(s,1);
 const next=resolveSequence(p,{kind:'switch',index:1},()=>.5,{pvp:true,opponentAction:command(0)}).at(-1).state;
 assert.equal(next.teams[0][0].ability,'むこせい');
 assert.equal(next.teams[0][0].originalAbility,undefined);
});
