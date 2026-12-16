import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,damageRange,rankedStat,canUseMove} from '../src/battle.js';

const get=(id,name)=>{const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);assert(m,id+' '+name);return m};
const idle={...get('ema','こうそくいどう'),pp:200};
const move=index=>({kind:'move',index});
const swap=index=>({kind:'switch',index});
const member=(id,names=[],other={})=>({id,ability:null,item:null,moves:[...names.map(name=>get(id,name)),idle],...other});
const lead=(s,side)=>s.teams[side][s.active[side]];
function fixture(players,enemies){
 const builds=rows=>Object.fromEntries(rows.map(c=>[c.id,c]));
 const s=startSequence(players.map(c=>c.id),enemies.map(c=>c.id),null,{pvp:true,playerBuilds:builds(players),cpuBuilds:builds(enemies)}).at(-1).state;
 for(const c of s.teams.flat()){c.hp=c.maxHp=1000;c.stats[5]=1}
 lead(s,0).stats[5]=1000;
 return s;
}
function play(s,action=move(0),opponentAction=move(lead(s,1).moves.length-1),rng=()=>.5,options={}){
 const steps=resolveSequence(s,action,rng,{pvp:true,opponentAction,...options});
 assert(steps.length,'legal action must produce a state');return steps.at(-1).state;
}

test('Electric Surge and Electric Terrain replace other fields, last five/eight turns and preserve the status ability choice',()=>{
 for(const item of [null,'terrain']){
  let s=fixture([member('coco',[],{ability:'エレキメーカー',item})],[member('ema')]);
  assert.equal(s.electricTerrain,item?8:5);
  assert.equal(lead(s,0).ability,'エレキメーカー');assert(lead(s,0).revealedAbility);
  for(let i=0;i<(item?8:5);i++)s=play(s);
  assert.equal(s.electricTerrain,0);
 }
 let s=fixture([member('coco',['エレキフィールド'])],[member('margo',[],{ability:'サイコメイカー'})]);
 assert.equal(s.psychicTerrain,5);s=play(s);
 assert.equal(s.electricTerrain,4);assert.equal(s.psychicTerrain,0);assert.equal(s.mistyTerrain,0);assert.equal(s.grassyTerrain,0);
 s=fixture([member('coco',[],{ability:'やつあたり'})],[member('ema')]);assert.equal(s.electricTerrain,0);
});

test('Electric Terrain boosts only grounded electric attackers and coexists with burn damage',()=>{
 const s=fixture([member('coco',['ほっぺすりすり'],{ability:'やつあたり'})],[member('ema')]);
 const a=lead(s,0),d=lead(s,1),m=a.moves[0];s.electricTerrain=5;
 for(const status of [null,'burn']){
  a.status=status;
  assert.equal(damage(a,d,m,100,false,false,s),damage(a,d,{...m,power:26},100,false,false,{...s,electricTerrain:0}));
  for(const floating of [{item:'balloon'},{ability:'ふゆう'},{types:['flying']}]){
   assert.equal(damage({...a,...floating},d,m,100,false,false,s),damage({...a,...floating},d,m,100,false,false,{...s,electricTerrain:0}));
  }
 }
 const next=play(s);assert.equal(lead(next,0).hp,1000-Math.floor(1000/16));
});

test('Electric Terrain prevents new sleep and Yawn only on grounded targets without curing existing sleep',()=>{
 for(const name of ['さいみんじゅつ','あくび']){
  for(const floating of [false,true]){
   const s=fixture([member('anan',[name])],[member('ema',[],{item:floating?'balloon':null})]);s.electricTerrain=5;
   const next=play(s),d=lead(next,1);
   assert.equal(name==='あくび'?d.drowsy>0:d.status==='sleep',floating,name+' floating='+floating);
  }
 }
 const s=fixture([member('coco',['エレキフィールド'])],[member('ema')]);lead(s,1).status='sleep';lead(s,1).sleepTurns=2;
 const next=play(s);assert.equal(lead(next,1).status,'sleep');assert.equal(lead(next,1).sleepTurns,1);
});

test('Sticky Web remains on one side and lowers grounded switch-ins once per entry',()=>{
 let s=fixture([member('hanna',['ねばねばネット'])],[member('ema'),member('coco'),member('hanna',[],{ability:'ふゆう'})]);
 s=play(s);assert.deepEqual(s.stickyWeb,[false,true]);assert.equal(lead(s,1).stages[5],2);
 s=play(s,move(1),swap(1));assert.equal(lead(s,1).stages[5],-1);
 s=play(s,move(1),swap(2));assert.equal(lead(s,1).stages[5],0);
 s=play(s,move(1),swap(1));assert.equal(lead(s,1).stages[5],-1);
 assert.equal(damageRange(s,lead(s,0),lead(s,1),get('hanna','ねばねばネット')).label,'失敗');
});

test('Flail uses the six HP-dependent powers including each rounding boundary',()=>{
 const s=fixture([member('coco',['じたばた'])],[member('ema')]),a=lead(s,0),d=lead(s,1),m=a.moves[0];a.maxHp=480;
 for(const [hp,power] of [[1,200],[19,200],[20,150],[49,150],[50,100],[99,100],[100,80],[169,80],[170,40],[329,40],[330,20],[480,20]]){
  a.hp=hp;assert.equal(damage(a,d,m),damage(a,d,{...m,flail:false,power}),'HP '+hp);
 }
});

test('Bulk Up raises Attack and Defense, while the three new status debuffs use their own ranks',()=>{
 let s=fixture([member('arisa',['ビルドアップ'])],[member('ema')]);s=play(s);
 assert.deepEqual(lead(s,0).stages,[0,1,1,0,0,0]);assert.equal(lead(s,0).previousMoveFailed,false);
 lead(s,0).stages[1]=6;lead(s,0).stages[2]=5;s=play(s);assert.equal(lead(s,0).stages[2],6);assert.equal(lead(s,0).previousMoveFailed,false);
 s=play(s);assert.equal(lead(s,0).previousMoveFailed,true);
 for(const [id,name,index,delta] of [['margo','いやなおと',2,-2],['margo','きんぞくおん',4,-2],['noa','つぶらなひとみ',1,-1]]){
  s=fixture([member(id,[name])],[member('ema')]);lead(s,0).stats[5]=1;lead(s,1).stats[5]=1000;
  s=play(s);assert.equal(lead(s,1).stages[index],delta,name);
  if(name==='つぶらなひとみ')assert(s.logs.findIndex(t=>t.includes('のつぶらなひとみ！'))<s.logs.findIndex(t=>t.includes('のこうそくいどう！')));
 }
});

test('Icicle Crash flinches without contact, and Nuzzle always paralyzes a susceptible target',()=>{
 let s=fixture([member('hanna',['つららおとし'])],[member('nanoka',[],{ability:'げんし',item:'helmet'})]);
 const pp=lead(s,1).pp[0];s=play(s,move(0),move(0),()=>.1);
 assert(lead(s,1).hp<1000);assert.equal(lead(s,1).pp[0],pp);assert.equal(lead(s,0).hp,1000);
 s=fixture([member('coco',['ほっぺすりすり'])],[member('ema')]);s=play(s);assert.equal(lead(s,1).status,'paralysis');
 for(const options of [{subHp:1000},{types:['ground']},{types:['electric']}]){
  s=fixture([member('coco',['ほっぺすりすり'])],[member('ema')]);Object.assign(lead(s,1),options);s=play(s);assert.equal(lead(s,1).status,null);
 }
});

test('Spirit Break and Struggle Bug lower Special Attack only through a direct hit',()=>{
 for(const [id,name] of [['ema','ソウルクラッシュ'],['anan','むしのていこう']])for(const subHp of [0,1000]){
  let s=fixture([member(id,[name])],[member('hiro')]);lead(s,1).subHp=subHp;s=play(s);
  assert.equal(lead(s,1).stages[3],subHp?0:-1,name+' substitute '+subHp);
 }
});

test('Rock Blast and Bullet Seed share the established multihit and Loaded Dice behavior without contact',()=>{
 for(const name of ['ロックブラスト','タネマシンガン'])for(const [item,hits] of [[null,3],['dice',5]]){
  let s=fixture([member('nanoka',[name],{item})],[member('coco',[],{item:'helmet'})]);s=play(s);
  assert(s.logs.includes(hits+'回当たった！'));assert(lead(s,1).hp<1000);assert.equal(lead(s,0).hp,1000);
 }
});

test('Bitter Blade heals half the actual HP lost, capped by a nearly-fainted target',()=>{
 let s=fixture([member('reia',['むねんのつるぎ'])],[member('ema'),member('hiro')]);lead(s,0).hp=20;lead(s,1).hp=10;
 s=play(s);assert.equal(lead(s,0).hp,25);assert.equal(lead(s,1).hp,0);
});

test('Aqua Ring heals each end of turn, stacks with Leftovers, clears on normal switch and passes with Baton Pass',()=>{
 let s=fixture([member('noa',['アクアリング'],{item:'leftovers'}),member('ema')],[member('hiro')]);lead(s,0).hp=100;
 s=play(s);assert.equal(lead(s,0).hp,224);assert(lead(s,0).aquaRing);
 s=play(s,swap(1));assert.equal(s.teams[0][0].aquaRing,false);assert.equal(lead(s,0).aquaRing,false);
 s=fixture([member('arisa',['バトンタッチ']),member('noa')],[member('hiro')]);lead(s,0).aquaRing=true;s.teams[0][1].hp=100;
 s=play(s);assert.equal(s.pendingSwitch.reason,'baton');
 s=play(s,swap(1));assert(lead(s,0).aquaRing);assert.equal(lead(s,0).hp,162);assert.equal(s.teams[0][0].aquaRing,false);
});

test('Skill Swap changes active damage abilities immediately and restores the configured ability on leaving',()=>{
 let s=fixture([member('miria',['スキルスワップ'],{ability:'むこせい'}),member('ema')],[member('sherry',[],{ability:'ちからもち'}),member('hiro')]);
 const originalAttack=rankedStat(lead(s,0),1),targetAttack=rankedStat(lead(s,1),1);
 s=play(s);assert.equal(lead(s,0).ability,'ちからもち');assert.equal(rankedStat(lead(s,0),1),originalAttack*2);assert.equal(rankedStat(lead(s,1),1),targetAttack/2);
 assert(lead(s,0).revealedAbility&&lead(s,1).revealedAbility);
 s=play(s,swap(1),swap(1));assert.equal(s.teams[0][0].ability,'むこせい');assert.equal(s.teams[1][0].ability,'ちからもち');
 assert(!Object.hasOwn(s.teams[0][0],'originalAbility'));
});

test('Torment and a choice lock alternate the locked move with Struggle and clear on switching',()=>{
 let s=fixture([member('coco',['いちゃもん'])],[member('hiro',['ドラゴンクロー'],{item:'band'}),member('ema')]);
 s=play(s,move(0),move(0));assert(lead(s,1).torment);assert.equal(lead(s,1).lockedMove,0);
 assert.equal(canUseMove(lead(s,1),0),false);assert.equal(canUseMove(lead(s,1),-1),true);
 s=play(s,move(1),move(-1));assert.equal(canUseMove(lead(s,1),0),true);
 s=play(s,move(1),move(0));assert.equal(canUseMove(lead(s,1),0),false);
 s=play(s,move(1),swap(1));assert.equal(s.teams[1][0].torment,false);
});

test('Torment with Encore still has a legal Struggle instead of a turn that cannot advance',()=>{
 let s=fixture([member('coco',['いちゃもん'])],[member('arisa',['ビルドアップ'])]);
 lead(s,1).lastMove=0;lead(s,1).encoreMove=0;lead(s,1).encoreTurns=3;
 s=play(s,move(0),move(0));assert.equal(canUseMove(lead(s,1),-1),true);
 s=play(s,move(1),move(-1));assert.equal(s.turn,3);assert(s.logs.some(t=>t.includes('のわるあがき！')));
});

test('Stomping Tantrum and Temper Flare double only after the preceding turn failed and reset after a successful move',()=>{
 let s=fixture([member('arisa',['じだんだ','やけっぱち','ビルドアップ'])],[member('hanna',[],{ability:'ふゆう'})]);
 s=play(s);assert.equal(lead(s,0).previousMoveFailed,true);
 const a=lead(s,0),d=lead(s,1),m=a.moves[1],expected=damage(a,d,{...m,failurePower:false,power:150},93,false,false,s);
 const before=d.hp;s=play(s,move(1));assert.equal(before-lead(s,1).hp,expected);assert.equal(lead(s,0).previousMoveFailed,false);
 s=play(s,move(2));assert.equal(lead(s,0).previousMoveFailed,false);
 const after=lead(s,0);assert.equal(damage(after,lead(s,1),m),damage(after,lead(s,1),{...m,failurePower:false}));
});

test('The failure boost remembers misses, Protect, flinching, paralysis, sleep, freeze and failed recovery',()=>{
 const miss={...get('arisa','じだんだ'),accuracy:0};
 for(const reason of ['miss','protect','paralysis','sleep','freeze','recover','flinch']){
  let s=fixture([member('arisa',['やけっぱち'])],[member('ema')]);
  let rng=()=>.5,foe=move(0);
  if(reason==='miss'){lead(s,0).moves.unshift(miss);lead(s,0).pp.unshift(16)}
  if(reason==='protect'){lead(s,1).moves.unshift(get('ema','まもる'));lead(s,1).pp.unshift(16)}
  if(reason==='paralysis'){lead(s,0).status='paralysis';rng=()=>.1}
  if(reason==='sleep'){lead(s,0).status='sleep';lead(s,0).sleepTurns=2}
  if(reason==='freeze'){lead(s,0).status='freeze';lead(s,0).freezeBlocks=0}
  if(reason==='recover'){lead(s,0).moves.unshift(get('ema','あさのひかり'));lead(s,0).pp.unshift(8)}
  if(reason==='flinch'){lead(s,1).moves.unshift(get('arisa','ねこだまし'));lead(s,1).pp.unshift(16);rng=()=>.1}
  s=play(s,move(0),foe,rng);assert.equal(lead(s,0).previousMoveFailed,true,reason);
  const a=lead(s,0),d=lead(s,1),m=get('arisa','やけっぱち');
  assert.equal(damage(a,d,m),damage(a,d,{...m,failurePower:false,power:150}),reason);
 }
});

test('New field and move outcome state has the same result in search simulations without mutating the input',()=>{
 let s=fixture([member('arisa',['じだんだ'])],[member('hanna',[],{ability:'ふゆう'})]);
 const before=structuredClone(s),live=play(s),fast=play(s,move(0),move(0),()=>.5,{fast:true});
 assert.deepEqual({...fast,logs:[]},{...live,logs:[]});assert.deepEqual(s,before);
 s=fixture([member('hanna',['ねばねばネット'])],[member('ema')]);
 const untouched=structuredClone(s);play(s,move(0),move(0),()=>.5,{fast:true});assert.deepEqual(s,untouched);
});
