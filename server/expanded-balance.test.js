import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,items,types} from '../src/data.js';
import {learnableMoves,abilityOptions,normalizeLoadout} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,accuracyChance,isTrapped,hitLimit,deathCount,makeTeam} from '../src/battle.js';
const species=id=>roster.find(c=>c.id===id);
const get=(id,name)=>{const m=learnableMoves(species(id)).find(m=>m.name===name);assert(m,id+' '+name);return m};
const wait={name:'待機',type:'normal',category:'status',power:0,accuracy:100,pp:100,swordsDance:true};
const hit={name:'テスト攻撃',type:'normal',category:'physical',power:40,accuracy:100,pp:100};
const move=(index=0)=>({kind:'move',index});
const swap=index=>({kind:'switch',index});
function build(id,moves,extra={}){return {id,moves:moves.map(m=>typeof m==='string'?get(id,m):m),item:null,...extra}}
function start(a,b){return startSequence(a.map(c=>c.id),b.map(c=>c.id),null,{pvp:true,playerBuilds:Object.fromEntries(a.map(c=>[c.id,c])),cpuBuilds:Object.fromEntries(b.map(c=>[c.id,c]))}).at(-1).state}
function play(s,a=move(),b=move(),rng=()=>.5){const steps=resolveSequence(s,a,rng,{pvp:true,exactActions:true,opponentAction:b,replacements:s.pendingSwitch?.reason==='replacement'?Object.fromEntries(s.pendingSwitch.sides.map(side=>[side,side===0?a.index:b.index])):undefined});assert(steps.length);return steps.at(-1).state}
test('all requested grants and abilities are normalized, and balance targets match',()=>{
 for(const c of roster){const pool=learnableMoves(c);
  if(c.types.includes('psychic'))assert(pool.some(m=>m.name==='トリック'&&m.swapItems));
  if(c.types.includes('dark')||['hiro','reia'].includes(c.id))for(const n of ['すりかえ','どろぼう'])assert(pool.some(m=>m.name===n));
 }
 for(const [id,ms] of Object.entries({anan:['すりかえ','どくびし'],margo:['ワイドフォース','どくびし','アンコール'],reia:['からをやぶる','まきびし','ステルスロック'],coco:['からをやぶる'],arisa:['からをやぶる'],hiro:['ふいうち','まきびし'],sherry:['まきびし'],nanoka:['まきびし'],hanna:['しびれごな']}))for(const n of ms)get(id,n);
 for(const id of ['reia','ema'])assert(!learnableMoves(species(id)).some(m=>m.name==='アンコール'));
 assert.deepEqual(species('coco').base,[70,70,70,70,70,70]);assert(species('meruru').base[5]>species('nanoka').base[5]);
 for(const [id,options] of Object.entries({reia:['しせんゆうどう','じしんかじょう'],margo:['サイコメイカー'],ema:['まじょのあかし','いたずらごころ','ミストメーカー'],hanna:['ふゆう','グラスメーカー']})){assert.deepEqual(abilityOptions(species(id)).map(a=>a.name),options);for(const ability of options)assert.equal(normalizeLoadout(species(id),{ability}).ability,ability)}
 assert.equal(get('ema','まじょごろし').accuracy,95);assert.equal(get('nanoka','シルバーバレット').accuracy,95);
 assert.deepEqual(new Set(Object.values(items).filter(i=>i.resistType).map(i=>i.resistType)),new Set(Object.keys(types)));
});
test('terrain ability choices, replacement, duration, speed and expanding force',()=>{
 let s=start([build('margo',['ワイドフォース'],{ability:'サイコメイカー',item:'terrain'})],[build('hiro',[wait])]);assert.equal(s.psychicTerrain,8);const [a,d]=s.teams.map(t=>t[0]);assert(damage(a,d,a.moves[0],100,false,false,s)>damage(a,d,a.moves[0],100,false,false,{...s,psychicTerrain:0})*1.8);
 s=start([build('ema',[wait],{ability:'ミストメーカー'})],[build('hiro',[wait])]);assert.equal(s.mistyTerrain,5);
 s=start([build('ema',[wait])],[build('hiro',[wait])]);assert.equal(s.teams[0][0].stages[5],2);assert.equal(s.teams[0][0].stages[3],0);
 s=start([build('hanna',[wait],{ability:'グラスメーカー'})],[build('hiro',[wait])]);assert.equal(s.grassyTerrain,5);const c=s.teams[0][0];c.hp-=30;c.moves=[{...wait,recover:false}];const next=play(s);assert.equal(next.teams[0][0].hp,c.hp+Math.floor(c.maxHp/16));assert.equal(next.grassyTerrain,4);
});
test('Shell Smash stages, entry-only gaze and switching exemptions',()=>{
 let s=start([build('coco',[wait]),build('reia',['からをやぶる',wait])],[build('noa',[wait]),build('hiro',[wait])]);assert(!isTrapped(s,1));s=play(s,swap(1));assert(isTrapped(s,1));s=play(s);assert.deepEqual(s.teams[0][1].stages,[0,2,-1,2,-1,2]);for(let i=0;i<3;i++)s=play(s,move(1));assert(isTrapped(s,1));assert.equal(resolveSequence(s,move(1),()=>.5,{pvp:true,opponentAction:swap(1)}).length,0);
 s=play(s,swap(0));assert(!isTrapped(s,1));
 s=start([build('coco',[wait]),build('reia',[wait])],[build('nanoka',[wait]),build('hiro',[wait])]);s=play(s,swap(1));assert(!isTrapped(s,1));
 s=start([build('coco',[wait]),build('reia',[wait])],[build('noa',['クイックターン']),build('hiro',[wait])]);s=play(s,swap(1));assert.equal(s.pendingSwitch?.reason,'pivot');s=play(s,swap(1));assert.equal(s.active[1],1);assert(!isTrapped(s,1));
});
test('stacked Spikes and Toxic Spikes affect grounded switch-ins; poison types absorb',()=>{
 let s=start([build('hiro',['まきびし',wait]),build('margo',['どくびし',wait])],[build('noa',[wait]),build('ema',[wait]),build('anan',[wait])]);
 for(let i=0;i<4;i++)s=play(s);assert.equal(s.spikes[1],3);s=play(s,swap(1));
 for(let i=0;i<3;i++)s=play(s);assert.equal(s.toxicSpikes[1],2);
 const hp=s.teams[1][1].maxHp;s=play(s,move(1),swap(1));assert.equal(s.teams[1][1].status,'toxic');assert.equal(s.teams[1][1].hp,hp-Math.floor(hp/4)-Math.floor(hp/16));
 s=play(s,move(1),swap(2));assert.equal(s.toxicSpikes[1],0);assert.equal(s.teams[1][2].status,null);
});
test('trick, thief, balloon, lens, belt and resistance berries work',()=>{
 let s=start([build('coco',['トリック'],{item:'scarf'})],[build('hiro',[wait],{item:'helmet'})]);s=play(s);assert.equal(s.teams[0][0].item,'helmet');assert.equal(s.teams[1][0].item,'scarf');assert.equal(s.teams[0][0].lockedMove,null);
 s=start([build('hanna',['どろぼう'])],[build('hiro',[{...wait,recover:false}],{item:'leftovers'})]);s=play(s);assert.equal(s.teams[0][0].item,'leftovers');assert.equal(s.teams[1][0].item,null);
 const ground={...hit,type:'ground'};s=start([build('hiro',[ground,hit])],[build('coco',[{...wait,recover:false}],{item:'balloon'})]);const a=s.teams[0][0],d=s.teams[1][0];assert.equal(damage(a,d,ground,100,false,false,s),0);
 s=play(s);assert.equal(s.teams[1][0].item,'balloon');s=play(s,move(1));assert.equal(s.teams[1][0].item,null);
 const [x,y]=makeTeam(['hiro','hanna']);x.item='wideLens';assert.equal(accuracyChance({...hit,accuracy:80},x,y,{}),88);
 const fire={...hit,type:'fire',power:60};x.item=null;y.item=null;const base=damage(x,y,fire,100);
 x.item='expertBelt';assert(damage(x,y,fire,100)>base);
 x.item=null;y.item='occa';assert(Math.abs(damage(x,y,fire,100)*2-base)<=1);
 s=start([build('hiro',[fire])],[build('hanna',[{...wait,recover:false}],{item:'occa'})]);s=play(s);assert.equal(s.teams[1][0].item,null);
});
test('status, HP, PP and pinch berries activate; red card forces a legal reserve',()=>{
 let s=start([build('margo',['さいみんじゅつ'])],[build('hiro',[wait],{item:'lum'})]);s=play(s);assert.equal(s.teams[1][0].status,null);assert.equal(s.teams[1][0].item,null);
 s=start([build('hanna',['しびれごな'])],[build('hiro',[wait],{item:'cheri'})]);s=play(s);assert.equal(s.teams[1][0].status,null);assert.equal(s.teams[1][0].item,null);
 s=start([build('hiro',[{...wait,recover:false}],{item:'oran'})],[build('noa',[{...wait,recover:false}])]);s.teams[0][0].hp=20;s=play(s);assert.equal(s.teams[0][0].hp,30);assert.equal(s.teams[0][0].item,null);
 s=start([build('hiro',[hit],{item:'leppa'})],[build('noa',[wait])]);s.teams[0][0].pp[0]=1;s=play(s);assert.equal(s.teams[0][0].pp[0],10);assert.equal(s.teams[0][0].item,null);
 s=start([build('hiro',[{...wait,recover:false}],{item:'salac'})],[build('noa',[{...wait,recover:false}])]);s.teams[0][0].hp=1;s=play(s);assert.equal(s.teams[0][0].stages[5],1);
 s=start([build('hiro',[hit]),build('coco',[wait])],[build('noa',[wait],{item:'redCard'})]);s=play(s);assert.equal(s.active[0],1);assert.equal(s.teams[1][0].item,null);
});
test('Witch Kill counts a revived Hiro only while he is currently fainted',()=>{
 let s=start([build('hiro',[wait]),build('ema',['まじょごろし'])],[build('coco',[{...hit,power:1000}])]);
 s.teams[0][0].hp=1;s=play(s);assert.equal(s.teams[0][0].hp,1);assert.equal(s.teams[0][0].faintCount,1);assert.equal(deathCount(s),0);assert.equal(s.pendingSwitch.reason,'replacement');
 s=play(s,swap(1)); // force replacement after Hiro revives
 // switch back to Hiro; opponent attack faints him a second time
 s=play(s,swap(0));assert.equal(s.teams[0][0].hp,0);assert.equal(s.teams[0][0].faintCount,2);assert.equal(hitLimit(s,get('ema','まじょごろし')),1);
});

test('Reia Moxie triggers for direct KOs once, respects the rank cap and not residual KOs',()=>{
 const ability='じしんかじょう';
 let s=start([build('reia',[hit,wait],{ability}),build('coco',[wait])],[build('hiro',[wait],{ability:null}),build('noa',[wait]),build('ema',[wait])]);
 assert(!isTrapped(s,1));
 assert.equal(s.teams[0][0].abilityDescription,abilityOptions(species('reia')).find(a=>a.name===ability).description);
 s.teams[1][0].hp=1;s=play(s);assert.equal(s.teams[0][0].stages[1],1);assert(s.teams[0][0].revealedAbility);
 s=play(s,move(),swap(1));s.teams[1][1].hp=1;s=play(s);assert.equal(s.teams[0][0].stages[1],2);
 s=play(s,move(),swap(2));s.teams[1][2].hp=1;s.teams[0][0].stages[1]=6;s=play(s);assert.equal(s.teams[0][0].stages[1],6);
 s=start([build('reia',[wait],{ability})],[build('noa',[wait])]);s.teams[1][0].hp=1;s.teams[1][0].status='poison';s=play(s);assert.equal(s.teams[0][0].stages[1],2);assert.equal(s.teams[0][0].revealedAbility,false);
});

test('Reia has natural base values and is just below Nanoka at equal maximum Speed training',()=>{
 assert.deepEqual(species('reia').base,[84,106,87,59,84,121]);
 assert.equal(species('reia').base[5],species('nanoka').base[5]-1);
 const [r,n]=makeTeam(['reia','nanoka']);assert.equal(r.stats[5],n.stats[5]-1);
});
