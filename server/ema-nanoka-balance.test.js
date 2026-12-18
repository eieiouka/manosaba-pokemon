import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,abilityOptions,normalizeLoadout} from '../src/build-loadout.js';
import {startSequence,resolveSequence,accuracyChance} from '../src/battle.js';
const species=id=>roster.find(c=>c.id===id);
const get=(id,n)=>{const m=learnableMoves(species(id)).find(m=>m.name===n);assert(m,id+' '+n);return m};
const wait={name:'待機',type:'normal',category:'status',power:0,accuracy:100,pp:100,amnesia:true};
const build=(id,moves,ability=species(id).ability)=>({item:null,ability,moves:moves.map(m=>typeof m==='string'?get(id,m):m)});
const start=(id,moves,foe='sherry',foeMoves=[wait],ability=species(id).ability)=>startSequence([id,'noa'],[foe],null,{pvp:true,playerBuilds:{[id]:build(id,moves,ability)},cpuBuilds:{[foe]:build(foe,foeMoves)}}).at(-1).state;
const move=(index=0)=>({kind:'move',index});
const turn=(s,index=0,other=move(),rng=()=>.5)=>resolveSequence(s,move(index),rng,{pvp:true,exactActions:true,opponentAction:other}).at(-1).state;
const own=s=>s.teams[0][0],foe=s=>s.teams[1][0];
test('Ema stats and specified moves, Nanoka moves, Margo migrated ability and Hanna powder restrictions',()=>{
 assert.deepEqual(species('ema').base,[93,72,88,98,100,75]);
 for(const n of ['かげぶんしん','こうそくいどう','めいそう','あまえる'])get('ema',n);
 for(const n of ['かげぶんしん','くさわけ'])get('nanoka',n);
 for(const id of ['ema','nanoka'])assert(!learnableMoves(species(id)).some(m=>m.name==='ちいさくなる'));
 assert.deepEqual(abilityOptions(species('margo')).map(a=>a.name),['サイコメイカー']);
 assert.equal(normalizeLoadout(species('margo'),{ability:'いたずらごころ'}).ability,'サイコメイカー');
 assert.equal(start('margo',[wait]).psychicTerrain,5);
 assert(!learnableMoves(species('hanna')).some(m=>m.name==='ねむりごな'));
 assert(get('hanna','しびれごな').paralyze);
});
test('Evasion self-buffs work against Dark types with Prankster and cap at +6, driving hit chance and resetting on switch',()=>{
 // Minimize was retired from both learnsets; inject a +2 evasion move to retain engine coverage.
 const evasionBoost2={name:'テスト回避上昇',type:'normal',category:'status',power:0,accuracy:100,pp:10,evasionBoost:2};
 let s=start('ema',['かげぶんしん',evasionBoost2],'margo',[wait],'いたずらごころ');
 s=turn(s);assert.equal(own(s).evasionStage,1);
 s=turn(s,1);assert.equal(own(s).evasionStage,3);
 s=turn(s,1);s=turn(s,1);s=turn(s,1);assert.equal(own(s).evasionStage,6);
 assert.equal(accuracyChance({accuracy:100},foe(s),own(s),s),100/3);
 s=resolveSequence(s,{kind:'switch',index:1},()=>.5,{pvp:true,exactActions:true,opponentAction:move()}).at(-1).state;
 assert.equal(s.teams[0][0].evasionStage,0);
 s=start('nanoka',[evasionBoost2]);s=turn(s);assert.equal(own(s).evasionStage,2);
});
test('Trailblaze only raises speed on a successful hit',()=>{
 const t=get('nanoka','くさわけ');
 assert.equal(t.power,50);assert.equal(t.type,'grass');assert.equal(t.category,'physical');
 let s=start('nanoka',['くさわけ']);s=turn(s);assert.equal(own(s).stages[5],1);
 s=start('nanoka',['くさわけ']);foe(s).evasionStage=6;s=turn(s,0,move(),()=>.99);assert.equal(own(s).stages[5],0);
});
test('Charm lowers attack by two and respects caps, substitute and Protect',()=>{
 let s=start('ema',['あまえる']);s=turn(s);assert.equal(foe(s).stages[1],-2);
 s=turn(s);s=turn(s);s=turn(s);assert.equal(foe(s).stages[1],-6);
 s=start('ema',['あまえる']);foe(s).subHp=40;s=turn(s);assert.equal(foe(s).stages[1],0);
 s=start('ema',['あまえる'],'hiro',['まもる']);s=turn(s);assert.equal(foe(s).stages[1],0);
 s=start('ema',['あまえる'],'margo',[wait],'いたずらごころ');s=turn(s);assert.equal(foe(s).stages[1],0);
});
test('Coco Thunder Wave and Ema Agility and Calm Mind use existing battle effects',()=>{
 let s=start('coco',['でんじは']);s=turn(s);assert.equal(foe(s).status,'paralysis');
 s=start('ema',['こうそくいどう','めいそう']);s=turn(s);assert.equal(own(s).stages[5],2);s=turn(s,1);assert.equal(own(s).stages[3],1);assert.equal(own(s).stages[4],1);
});
