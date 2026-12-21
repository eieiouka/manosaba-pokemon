import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {currentAbilityUsage} from '../src/ability-usage.js';
import {abilityOptions,normalizeLoadout,learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,makeTeam} from '../src/battle.js';

const move=(name,props={})=>({name,type:'normal',category:'physical',power:20,accuracy:100,pp:32,contact:false,...props});
const weak=move('テスト攻撃');
const calm=move('なまける',{category:'status',power:0,recover:true});
const protect=move('まもる',{category:'status',power:0,protect:true,priority:4});
const substitute=move('みがわり',{category:'status',power:0,substitute:true});
function battle({aMoves=[calm],dMoves=[weak],aItem=null,dItem=null,reserve=false}={}){
 return startSequence(reserve?['noa','arisa']:['arisa'],['noa'],null,{
  playerBuilds:{arisa:{moves:aMoves,item:aItem},...(reserve?{noa:{moves:[calm],item:null}}:{})},
  cpuBuilds:{noa:{moves:dMoves,item:dItem}},pvp:true
 }).at(-1).state;
}
const run=(s,{a={kind:'move',index:0},d={kind:'move',index:0},rng=()=>.99,fast=false}={})=>{
 const steps=resolveSequence(s,a,rng,{pvp:true,opponentAction:d,fast});
 assert.ok(steps.length);
 return {steps,state:steps.at(-1).state};
};
const arisa=s=>s.teams[0].find(c=>c.id==='arisa');
const stages=s=>[arisa(s).stages[1],arisa(s).stages[5]];
const defenses=s=>[arisa(s).stages[2],arisa(s).stages[4]];
const activations=steps=>steps.filter(x=>x.sound==='activate'&&x.ability?.ability==='さかうらみ').length;
test('Arisa only: saved old ability is replaced, Coco retains Yatsuatari',()=>{
 const a=roster.find(c=>c.id==='arisa'),c=roster.find(c=>c.id==='coco');
 assert.equal(a.ability,'さかうらみ');
 assert.equal(normalizeLoadout(a,{ability:'ぎゃくじょう'}).ability,'さかうらみ');
 assert.equal(makeTeam(['arisa'],{arisa:{ability:'ぎゃくじょう'}})[0].ability,'さかうらみ');
 assert.deepEqual(abilityOptions(a).map(x=>x.name),['さかうらみ']);
 assert.equal(normalizeLoadout(a,{ability:'やつあたり'}).ability,'さかうらみ');
 assert.equal(normalizeLoadout(a,{ability:'こんじょう'}).ability,'さかうらみ');
 assert.equal(c.ability,'やつあたり');
});
test('Renamed ability combines current and old-name public usage; retired abilities remain excluded',()=>{
 const row={id:'arisa',abilities:[{name:'ぎゃくじょう',count:3},{name:'さかうらみ',count:2},{name:'やつあたり',count:10}]};
 assert.equal(currentAbilityUsage(row).abilitySamples,5);
 assert.deepEqual(currentAbilityUsage(row).abilities,[{name:'さかうらみ',count:5,rate:100}]);
 assert.equal(row.abilities[0].name,'ぎゃくじょう');
});
test('every surviving direct hit triggers both stats and matching stat notices',()=>{
 const s=battle(),r=run(s);
 assert.deepEqual(stages(r.state),[1,1]);assert.deepEqual(defenses(r.state),[-1,-1]);
 assert.ok(arisa(r.state).hp<arisa(s).hp);
 assert.equal(activations(r.steps),1);
 assert.deepEqual(r.steps.filter(x=>x.statNotice&&x.ability?.ability==='さかうらみ').map(x=>[x.statNotice.stat,x.statNotice.delta]),[['攻撃',1],['素早さ',1],['防御',-1],['特防',-1]]);
 assert.deepEqual(stages(run(s,{fast:true}).state),[1,1]);
});
test('multi-hit: 5 hits give +5/+5, each stage individually capped at +6',()=>{
 const s=battle({dMoves:[move('ロックブラスト',{multiHit:'rock'})],dItem:'dice'});
 const r=run(s);
 assert.deepEqual(stages(r.state),[5,5]);assert.deepEqual(defenses(r.state),[-5,-5]);assert.equal(activations(r.steps),5);
 arisa(s).stages[1]=5;arisa(s).stages[5]=2;
 const next=run(s);
 assert.deepEqual(stages(next.state),[6,6]);
 assert.deepEqual(defenses(next.state),[-5,-5]);assert.equal(activations(next.steps),5);
});
test('poison, toxic, burn residual damage all trigger; merely becoming poisoned does not',()=>{
 for(const status of ['poison','toxic','burn']){
  const s=battle({dMoves:[calm]});arisa(s).status=status;
  assert.deepEqual(stages(run(s).state),[1,1]);
 }
 const s=battle({aItem:'toxicOrb',dMoves:[calm]});
 const first=run(s).state;assert.equal(arisa(first).status,'toxic');assert.deepEqual(stages(first),[0,0]);
 const second=run(first).state;assert.deepEqual(stages(second),[1,1]);
});
test('Rocky Helmet, Life Orb, recoil and toxic each trigger independently',()=>{
 const s=battle({aMoves:[move('反動技',{recoil:.25,contact:true})],dMoves:[calm],aItem:'orb',dItem:'helmet'});
 arisa(s).status='toxic';
 const r=run(s);assert.deepEqual(stages(r.state),[4,4]);assert.deepEqual(defenses(r.state),[-4,-4]);assert.equal(activations(r.steps),4);
});
test('black sludge damage and confusion self-hit both trigger',()=>{
 let s=battle({aItem:'blackSludge',dMoves:[calm]});
 assert.deepEqual(stages(run(s).state),[1,1]);
 s=battle({dMoves:[calm]});arisa(s).confusion=3;
 assert.deepEqual(stages(run(s,{rng:()=>.2}).state),[1,1]);
});
test('stealth rock and spikes each trigger on switch-in',()=>{
 const s=battle({reserve:true,dMoves:[calm]});
 s.stealthRock[0]=true;s.spikes[0]=1;
 const r=run(s,{a:{kind:'switch',index:1}});
 assert.deepEqual(stages(r.state),[2,2]);assert.equal(activations(r.steps),2);
});
test('sash: surviving at 1 HP boosts; fainting does not',()=>{
 const dMoves=[move('強い攻撃',{power:1000})];
 let s=battle({aItem:'sash',dMoves});
 let r=run(s);assert.equal(arisa(r.state).hp,1);assert.deepEqual(stages(r.state),[1,1]);
 s=battle({dMoves});r=run(s);
 assert.equal(arisa(r.state).hp,0);assert.deepEqual(stages(r.state),[0,0]);
});
test('Substitute absorbs damage, HP cost and Protect are not damage',()=>{
 let s=battle({aMoves:[substitute],dMoves:[weak]});
 let r=run(s);assert.deepEqual(stages(r.state),[0,0]);assert.ok(arisa(r.state).hp<arisa(s).hp);
 s=battle({aMoves:[protect],dMoves:[weak]});
 r=run(s);assert.deepEqual(stages(r.state),[0,0]);assert.equal(arisa(r.state).hp,arisa(s).hp);
});
test('Noa Unaware ignores Rage attack ranks, not the ability activation',()=>{
 const s=battle(),a=arisa(s),noa=s.teams[1][0];
 const kick=learnableMoves(a).find(m=>m.name==='サンダーキック');
 const base=damage(a,noa,kick,100);
 a.stages[1]=5;a.stages[5]=5;
 assert.equal(damage(a,noa,kick,100),base);
 assert.ok(damage(a,{...noa,ability:null},kick,100)>base);
});
test('Struggle recoil triggers damage-based boosts',()=>{
 const s=battle({aMoves:[weak],dMoves:[calm]});
 arisa(s).pp[0]=0;
 const r=run(s,{a:{kind:'move',index:-1}});
 assert.ok(arisa(r.state).hp<arisa(s).hp);assert.deepEqual(stages(r.state),[1,1]);
});
test('ability works on the opponent side too and emits correctly attributed stat notices',()=>{
 const s=startSequence(['noa'],['arisa'],null,{
  playerBuilds:{noa:{moves:[weak],item:null}},cpuBuilds:{arisa:{moves:[calm],item:null}},pvp:true
 }).at(-1).state;
 const r=run(s),target=r.state.teams[1][0];
 assert.equal(target.stages[1],1);assert.equal(target.stages[5],1);
 assert.ok(r.steps.some(x=>x.statNotice?.side===1&&x.ability?.ability==='さかうらみ'));
});

test('Rage applies each of the four stage caps independently',()=>{
 const s=battle({dMoves:[weak]});const a=arisa(s);
 a.stages[1]=6;a.stages[5]=5;a.stages[2]=-6;a.stages[4]=-5;
 const r=run(s);
 assert.deepEqual(stages(r.state),[6,6]);assert.deepEqual(defenses(r.state),[-6,-6]);
 assert.deepEqual(r.steps.filter(x=>x.ability?.ability==='さかうらみ'&&x.statNotice).map(x=>[x.statNotice.stat,x.statNotice.delta]),[['素早さ',1],['特防',-1]]);
});
test('non-Unaware consecutive hits get stronger when Rage lowers defense',()=>{
 const s=battle({dMoves:[move('ロックブラスト',{multiHit:'rock'})],dItem:'dice'});
 s.teams[1][0].ability=null;
 const r=run(s);const hpAt=r.steps.filter(x=>x.sound==='activate'&&x.ability?.ability==='さかうらみ').map(x=>arisa(x.state).hp);
 assert.equal(hpAt.length,5);
 const damage=hpAt.map((hp,i)=>(i===0?arisa(s).hp:hpAt[i-1])-hp);
 assert.ok(damage[4]>damage[0],JSON.stringify(damage));
});
