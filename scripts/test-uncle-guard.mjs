import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {abilityOptions,normalizeLoadout} from '../src/build-loadout.js';
import {startSequence,resolveSequence,guaranteedKO,damage} from '../src/battle.js';
import {publicPosition} from '../src/public-position.js';

const guard='おじさんのかご';
const move=(props={})=>({name:'テスト攻撃',type:'normal',category:'physical',power:1000,accuracy:100,pp:32,contact:false,...props});
const heavy=move();
const weak=move({power:10});
const passive=move({name:'つるぎのまい',category:'status',power:0,swordsDance:true});
const protect=move({name:'まもる',category:'status',power:0,protect:true,priority:4});
function battle({aMoves=[passive],dMoves=[heavy],aItem=null,dItem=null,reserve=false,ability=guard}={}){
 return startSequence(reserve?['miria','hanna']:['miria'],['noa'],null,{
  playerBuilds:{miria:{ability,moves:aMoves,item:aItem},hanna:{moves:[passive],item:null}},
  cpuBuilds:{noa:{moves:dMoves,item:dItem}},pvp:true
 }).at(-1).state;
}
const miria=s=>s.teams[0][0],foe=s=>s.teams[1][0];
const half=c=>Math.ceil(c.maxHp/2);
const run=(s,{a={kind:'move',index:0},d={kind:'move',index:0},rng=()=>.99,fast=false}={})=>{
 const steps=resolveSequence(s,a,rng,{pvp:true,opponentAction:d,fast});
 assert.ok(steps.length);
 return {steps,state:steps.at(-1).state};
};
const activations=steps=>steps.filter(x=>x.sound==='activate'&&x.ability?.ability===guard).length;

test('Miria can select the new ability; existing builds retain Mukosei',()=>{
 const c=roster.find(c=>c.id==='miria');
 assert.deepEqual(abilityOptions(c).map(a=>a.name),['むこせい',guard]);
 assert.equal(normalizeLoadout(c,{ability:guard}).ability,guard);
 assert.equal(normalizeLoadout(c,{ability:'むこせい'}).ability,'むこせい');
 assert.equal(normalizeLoadout(c,{}).ability,'むこせい');
 assert.ok(roster.filter(c=>c.id!=='miria').every(c=>!abilityOptions(c).some(a=>a.name===guard)));
});
test('A lethal direct attack stops at half, only once; odd HP rounds up',()=>{
 const s=battle();miria(s).hp=miria(s).maxHp=171;
 assert.equal(guaranteedKO(s,foe(s),miria(s),heavy),false);
 const r=run(s);assert.equal(miria(r.state).hp,86);assert.equal(miria(r.state).uncleGuardUsed,true);
 assert.equal(activations(r.steps),1);assert.equal(miria(r.state).revealedAbility,true);
 const first=r.state.logs.findIndex(l=>l==='A：佐伯ミリアは、おじさんのかごで攻撃を耐えた！');
 assert.ok(first>=0);assert.equal(r.state.logs[first+1],'おじさんは死んでしまった！');
 assert.equal(guaranteedKO(r.state,foe(r.state),miria(r.state),heavy),true);
 const next=run(r.state);assert.equal(miria(next.state).hp,0);assert.equal(activations(next.steps),0);
 assert.equal(miria(run(s,{fast:true}).state).hp,86);
});
test('Weak attacks do not use the guard; nonlethal threshold crossing does',()=>{
 let s=battle({dMoves:[weak]});
 const once=run(s).state;assert.ok(miria(once).hp<miria(s).hp);assert.equal(miria(once).uncleGuardUsed,false);
 s=battle({dMoves:[move({fixedDamage:20})]});miria(s).hp=half(miria(s))+10;
 const r=run(s);assert.equal(miria(r.state).hp,half(miria(s)));assert.equal(activations(r.steps),1);
});
test('Exact half is safe; the next hit can trigger without healing or damage',()=>{
 const s=battle({dMoves:[move({fixedDamage:10})]});miria(s).hp=half(miria(s))+10;
 const first=run(s);assert.equal(miria(first.state).hp,half(miria(s)));assert.equal(activations(first.steps),0);
 const next=run(first.state);assert.equal(miria(next.state).hp,half(miria(s)));assert.equal(activations(next.steps),1);
});
test('Multi-hit attacks stop on the crossing hit; secondary effects still apply',()=>{
 const s=battle({dMoves:[move({multiHit:'rock',fixedDamage:30,lowerAtkChance:100,paralysisChance:100,contact:true})],aItem:'helmet',dItem:'dice'});
 const expected=Math.ceil((miria(s).hp-half(miria(s))+1)/30);
 assert.ok(expected<5);
 const r=run(s);assert.equal(miria(r.state).hp,half(miria(s)));assert.equal(activations(r.steps),1);
 assert.ok(r.state.logs.some(l=>l.includes(expected+'回当たった')));
 assert.equal(miria(r.state).status,'paralysis');
 // Swords Dance happens on the same turn, so the debuff remains reflected.
 assert.equal(miria(r.state).stages[1],1);
 assert.equal(foe(r.state).hp,foe(s).hp-expected*Math.floor(foe(s).maxHp/6));
});
test('Sash does not activate when the guard stops the attack',()=>{
 const s=battle({aItem:'sash'});
 const r=run(s);assert.equal(miria(r.state).hp,half(miria(s)));assert.equal(miria(r.state).item,'sash');
});
test('Indirect damage and being below half never activate or heal',()=>{
 let s=battle({dMoves:[passive]});miria(s).hp=half(miria(s));miria(s).status='poison';
 const r=run(s);assert.ok(miria(r.state).hp<half(miria(s)));assert.equal(miria(r.state).uncleGuardUsed,false);
 s=battle();miria(s).hp=half(miria(s))-1;assert.equal(miria(run(s).state).hp,0);
 s=battle({reserve:true,dMoves:[passive]});s.active[0]=1;s.stealthRock[0]=true;miria(s).hp=half(miria(s))+1;
 const entry=run(s,{a:{kind:'switch',index:0}}).state;
 assert.ok(miria(entry).hp<half(miria(s)));assert.equal(miria(entry).uncleGuardUsed,false);
});
test('Guard remains consumed on switching out and back in, even after healing',()=>{
 const s=battle({reserve:true,dMoves:[heavy,passive]});
 let t=run(s).state;
 t=run(t,{a:{kind:'switch',index:1},d:{kind:'move',index:1}}).state;
 t=run(t,{a:{kind:'switch',index:0},d:{kind:'move',index:1}}).state;
 miria(t).hp=miria(t).maxHp;
 assert.equal(miria(t).uncleGuardUsed,true);assert.equal(miria(run(t).state).hp,0);
});
test('Substitute, Protect and misses leave the guard unused',()=>{
 let s=battle();miria(s).subHp=20;let r=run(s);
 assert.equal(miria(r.state).hp,miria(s).hp);assert.equal(miria(r.state).uncleGuardUsed,false);
 s=battle({aMoves:[protect]});r=run(s);assert.equal(miria(r.state).hp,miria(s).hp);assert.equal(miria(r.state).uncleGuardUsed,false);
 s=battle({dMoves:[move({accuracy:1})]});r=run(s);assert.equal(miria(r.state).hp,miria(s).hp);assert.equal(miria(r.state).uncleGuardUsed,false);
});
test('Instant KO attack also stops at half; damage caused by recoil still uses actual HP lost',()=>{
 let s=battle({dMoves:[move({ohko:true})]});let r=run(s,{rng:()=>.05});assert.equal(miria(r.state).hp,half(miria(s)));
 s=battle({dMoves:[move({recoil:.5})]});r=run(s);
 assert.equal(foe(r.state).hp,foe(s).hp-Math.round((miria(s).hp-half(miria(s)))*.5));
});
test('CPU public position does not leak the ability before a reveal, remembers its use',()=>{
 const s=battle();let estimated=publicPosition(s,1).teams[0][0];
 assert.equal(estimated.ability,'むこせい');assert.equal(estimated.uncleGuardUsed,false);
 const r=run(s);estimated=publicPosition(r.state,1).teams[0][0];
 assert.equal(estimated.ability,guard);assert.equal(estimated.uncleGuardUsed,true);
});
