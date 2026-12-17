import assert from 'node:assert/strict';
import {roster,items} from '../src/data.js';
import {learnableMoves,configuredMoves,normalizeLoadout} from '../src/build-loadout.js';
import {normalizeTraining} from '../src/training.js';
import {cpuVariants,cpuCoreParty,partyBuilds} from '../src/cpu-core.js';
import {startSequence} from '../src/battle.js';
import {quickAction,transition,seededRandom,chooseRoleSelection} from '../src/ai.js';

const ids=team=>team.map(c=>c.id);
const names=moves=>moves.map(m=>m.name);
const all=new Set();
for(const c of roster){
 const pool=learnableMoves(c),sets=cpuVariants(c.id);
 assert(pool.length>=4,c.id);
 assert.equal(new Set(names(pool)).size,pool.length);
 assert(names(c.moves).every(n=>names(pool).includes(n)));
 assert(c.types.every(t=>pool.some(m=>m.type===t&&m.category!=='status')));
 for(const m of pool){
  all.add(m.name);
  const chosen=[m,...pool.filter(n=>n!==m).slice(0,3)];
  assert.deepEqual(names(configuredMoves(c,{moves:names(chosen)})),names(chosen),c.id+' '+m.name);
 }
 assert.equal(sets.length,6);
 assert.equal(new Set(sets.map(v=>v.variant)).size,6);
 assert.equal(new Set(sets.map(v=>names(v.moves).sort().join('/'))).size,6);
 assert.equal(new Set(sets.map(v=>v.item)).size,6);
 for(const v of sets){
  assert.equal(v.moves.length,4);
  assert.equal(new Set(names(v.moves)).size,4);
  assert.deepEqual(v.moves,configuredMoves(c,{moves:names(v.moves)}));
  assert(v.moves.some(m=>m.category!=='status'));
  assert(Object.hasOwn(items,v.item));
  assert(!(items[v.item].choice||v.item==='vest')||v.moves.every(m=>m.category!=='status'));
  assert.deepEqual(normalizeTraining(c,v),{points:v.points,nature:v.nature});
 }
 console.log(c.id,pool.length,'moves',sets.length,'sets');
}
const ema=roster.find(c=>c.id==='ema'),emaPool=learnableMoves(ema);
const removed=["こんじょうアタック","おとあらし","エコーショット","かえんバースト","ねっとう","シャドーボール","イカサマ","かみくだく","バークアウト","メガトンキック","メガトンパンチ","フェアリーブレード"];
for(const n of removed)assert(!emaPool.some(m=>m.name===n),n);
for(const n of ["おんがえし","はどうだん","きあいだま","エナジーボール","ギガドレイン","10まんボルト","でんげきは","みずのはどう","なみのり"])assert(emaPool.some(m=>m.name===n),n);
assert.equal(emaPool.length,54);
 assert(emaPool.some(m=>m.name==='ミストフィールド'&&m.mistyTerrain));
assert(emaPool.filter(m=>m.category==='special').length>emaPool.filter(m=>m.category==='physical').length*2);
assert.equal(emaPool.find(m=>m.name==='れいとうビーム').freezeChance,10);
assert.deepEqual(normalizeLoadout(ema,{moves:['メガトンキック','メガトンパンチ','フェアリーブレード','まもる']}).moves,[null,null,null,'まもる']);
const witch=emaPool.find(m=>m.name==='まじょごろし');
 assert.equal(witch.power,40);
 assert.equal(witch.accuracy,95);
 assert.equal(witch.multiHit,'fainted');
 const nano=roster.find(c=>c.id==='nanoka');
 assert.equal(learnableMoves(nano).find(m=>m.name==='シルバーバレット').accuracy,95);
 const returnMove=emaPool.find(m=>m.name==='おんがえし');
assert.equal(returnMove.power,100);
assert.equal(returnMove.accuracy,100);
assert.equal(returnMove.category,'physical');
assert.deepEqual(normalizeLoadout(ema,{moves:['ねっとう','ムーンフォース','シャドーボール','まもる']}).moves,[null,'ムーンフォース',null,'まもる']);
const emaMove=n=>emaPool.find(m=>m.name===n);
assert.equal(emaMove('たいあたり').lowerAtkChance,undefined);
assert.equal(emaMove('ねんりき').confuseChance,10);
assert.equal(emaMove('ひのこ').burnChance,10);
assert.equal(emaMove('10まんボルト').paralysisChance,10);
assert.equal(emaMove('のしかかり').paralysisChance,30);
assert.equal(emaMove('サイコキネシス').lowerSpDChance,10);
assert.equal(emaMove('エナジーボール').lowerSpDChance,10);
assert.equal(emaMove('みずのはどう').confuseChance,20);
assert(roster.every(c=>learnableMoves(c).every(m=>!['ようせいのつばさ','チャームボイス','こんじょうアタック'].includes(m.name))));
assert.equal(emaMove('からげんき').facade,true);
assert.equal(emaMove('からげんき').power,70);
assert.deepEqual(normalizeLoadout(ema,{moves:['こんじょうアタック','ようせいのつばさ','チャームボイス','まもる']}).moves,['からげんき',null,null,'まもる']);
assert.equal(emaMove('マジカルシャイン').lowerSpAChance,undefined);
assert.equal(emaMove('なみのり').lowerAtkChance,undefined);
assert(roster.every(c=>learnableMoves(c).every(m=>!m.description?.includes('このゲーム独自の威力・効果設定'))));
const anan=roster.find(c=>c.id==='anan'),sherry=roster.find(c=>c.id==='sherry');
assert.deepEqual(anan.types,['poison','bug']);
assert(learnableMoves(anan).some(m=>m.name==='むしのさざめき'));
assert.equal(learnableMoves(anan).find(m=>m.name==='ナイトヘッド').fixedDamage,50);
assert(roster.every(c=>learnableMoves(c).every(m=>!['ゴーストインパクト','ゴーストラッシュ'].includes(m.name))));
assert(roster.filter(c=>c.id!=='anan').every(c=>learnableMoves(c).every(m=>m.name!=='ナイトヘッド')));
assert.deepEqual(normalizeLoadout(anan,{moves:['ゴーストインパクト','ゴーストラッシュ','ナイトヘッド','なまける']}).moves,[null,null,'ナイトヘッド','なまける']);
const sherryPool=learnableMoves(sherry);
assert(!sherryPool.some(m=>['ストーンエッジ','いわなだれ','きあいストレート','あしばらい','フェアリーブレード'].includes(m.name)));
assert.deepEqual(normalizeLoadout(sherry,{moves:['きあいストレート','あしばらい','フェアリーブレード','ゴリラパンチ']}).moves,[null,null,null,'ゴリラパンチ']);
assert.equal(sherryPool.find(m=>m.name==='がんせきふうじ').lowerSpeedChance,100);
assert(sherryPool.some(m=>m.name==='アイスパンチ'));assert(!sherryPool.some(m=>m.name==='かみなりパンチ'));
assert.deepEqual(normalizeLoadout(sherry,{moves:['ストーンエッジ','いわなだれ','ゴリラパンチ','じゃれつく']}).moves,[null,null,'ゴリラパンチ','じゃれつく']);
assert.equal(learnableMoves(anan).find(m=>m.name==='むしのはどう').lowerSpAChance,50);
assert.equal(learnableMoves(anan).find(m=>m.name==='むしのさざめき').lowerSpDChance,10);
assert(!sherryPool.some(m=>m.name==='かみなりパンチ'));
assert.equal(sherry.base[1],55);
const hannaPool=learnableMoves(roster.find(c=>c.id==='hanna'));
const hannaMove=n=>hannaPool.find(m=>m.name===n);
assert.equal(hannaMove('どくづき').poisonChance,30);
assert.equal(hannaMove('かみくだく').lowerDefChance,20);
assert.equal(hannaMove('かみつく').flinchChance,30);
assert.equal(hannaMove('ぼうふう').confuseChance,30);
assert.equal(hannaMove('エアステップ').flinchChance,20);
assert.equal(hannaMove('スカイアタック').flinchChance,10);
assert.equal(hannaMove('むしのやいば').lowerAtkChance,50);
const hiro=roster.find(c=>c.id==='hiro'),hiroPool=learnableMoves(hiro);
assert.deepEqual(hiro.types,['fire','dragon']);
assert(hiro.moves.some(m=>m.name==='ドラゴンクロー'));
for(const name of ['ひかきぼう','フレアドライブ','ニトロチャージ','ドラゴンクロー','ドラゴンダイブ','ドラゴンスイング','ワイドブレイカー','りゅうのはどう','りゅうのいぶき','ドラゴンバースト','りゅうのまい','インファイト'])assert(hiroPool.some(m=>m.name===name),name);
assert.equal(hiroPool.find(m=>m.name==='りゅうのいぶき').paralysisChance,30);
assert.equal(hiroPool.find(m=>m.name==='ワイドブレイカー').lowerAtkChance,100);
assert.deepEqual(normalizeLoadout(hiro,{moves:['マッハパンチ','ドラゴンクロー','ひかきぼう','とんぼがえり']}).moves,[null,'ドラゴンクロー','ひかきぼう','とんぼがえり']);
const arisa=roster.find(c=>c.id==='arisa'),arisaPool=learnableMoves(arisa);
assert(!arisaPool.some(m=>m.name==='ブレイブバード'));
assert.equal(arisaPool.find(m=>m.name==='とびはねる').paralysisChance,30);
assert.equal(arisaPool.find(m=>m.name==='とびはねる').bounce,true);
assert(roster.filter(c=>c.id!=='arisa').every(c=>learnableMoves(c).every(m=>m.name!=='とびはねる')));
for(const c of roster)for(const m of learnableMoves(c).filter(m=>m.name==='あしばらい'))assert.equal(m.lowerSpeedChance,100);
assert.deepEqual(normalizeLoadout(arisa,{moves:['ブレイブバード','とびはねる','まもる','みがわり']}).moves,[null,'とびはねる','まもる','みがわり']);
const nanoka=roster.find(c=>c.id==='nanoka');
const nanokaPool=learnableMoves(nanoka);
assert(!nanokaPool.some(m=>['かみなりパンチ','ゴーストインパクト','ゴーストラッシュ'].includes(m.name)));
assert.equal(nanokaPool.find(m=>m.name==='あしばらい').lowerSpeedChance,100);
assert.deepEqual(normalizeLoadout(nanoka,{moves:['かみなりパンチ','ゴーストインパクト','ゴーストラッシュ','かげぬい']}).moves,[null,null,null,'かげぬい']);
assert.equal(normalizeLoadout(nanoka,{moves:['シャドークロー','まもる','みがわり','ねむる']}).moves[0],'かげぬい');
console.log(all.size,'distinct moves');

// Sample both previews independently, without using the hidden selection or matchup.
// Test both random trios and the CPU selector. Swap sides with fresh rolls each time.
const summary=()=>({games:0,draws:0,timeouts:0,sideWins:[0,0],turns:0,species:{},variants:{}});
const pairs=Number(process.env.BATTLE_PAIRS??1300);
assert(Number.isSafeInteger(pairs)&&pairs>0);
const previewTeam=rng=>{
 const team=cpuCoreParty(rng);
 assert.equal(new Set(ids(team)).size,6);
 assert.equal(new Set(team.map(c=>c.item)).size,6);
 return team;
};
function battle(results,a,b,rng){
 let s=startSequence(ids(a),ids(b),null,{playerBuilds:partyBuilds(a),cpuBuilds:partyBuilds(b)}).at(-1).state;
 for(let turn=0;turn<120&&s.winner===null;turn++){
  const x=quickAction(s,0),y=quickAction(s,1);
  assert(x&&y);
  s=transition(s,x,y,rng);
  results.turns++;
  for(const c of s.teams.flat()){
   assert(Number.isFinite(c.hp)&&c.hp>=0&&c.hp<=c.maxHp);
   assert(c.pp.every((p,i)=>Number.isInteger(p)&&p>=0&&p<=c.moves[i].pp));
   assert(c.stages.every(k=>Number.isInteger(k)&&Math.abs(k)<=6));
  }
 }
 results.games++;
 if(s.winner===0||s.winner===1)results.sideWins[s.winner]++;
 else if(s.winner===null)results.timeouts++;
 else results.draws++;
 for(let side=0;side<2;side++)for(const c of s.teams[side]){
  for(const [table,key] of [[results.species,c.id],[results.variants,c.id+'/'+c.variant]]){
   const v=table[key]??={games:0,wins:0};
   v.games++;v.wins+=Number(s.winner===side);
  }
 }
}
function simulate(count,selection){
 const draw=seededRandom(0x1f342c17),results=summary();
 for(let i=0;i<count;i++){
  const left=previewTeam(draw),right=previewTeam(draw);
  const pick=(team,other)=>selection
   ? chooseRoleSelection(ids(other),team).map(id=>team.find(c=>c.id===id))
   : team.slice(0,3);
  const a=pick(left,right),b=pick(right,left);
  assert.equal(new Set(ids(a)).size,3);
  assert.equal(new Set(ids(b)).size,3);
  battle(results,a,b,seededRandom(draw()*2**32));
  battle(results,b,a,seededRandom(draw()*2**32));
 }
 console.log(selection?'CPU selection':'Random selection');
 console.log(JSON.stringify(results));
 return results;
}
const random=simulate(pairs,false);
if(pairs>=1300)assert.equal(Object.keys(random.variants).length,78);
const selected=simulate(Math.ceil(pairs/5),true);
// This fixed seed previously reproduced a perpetual Anan switch cycle.
if(pairs===1300)assert.equal(random.timeouts+selected.timeouts,0);

const getPool=id=>learnableMoves(roster.find(c=>c.id===id));
const meruru=roster.find(c=>c.id==='meruru');
assert(getPool('hanna').some(m=>m.name==='フェアリーブレード'));
assert.equal(getPool('meruru').find(m=>m.name==='ぜったいれいど').ohko,true);
assert.equal(normalizeLoadout(meruru,{moves:['ぜったいれいど','ふぶき','フリーズドライ','れいとうビーム']}).moves[0],'ぜったいれいど');
assert(getPool('coco').some(m=>m.name==='でんじは'&&m.paralyze&&m.accuracy===90));
assert(!getPool('coco').some(m=>['サンダーキック','ワイルドボルト'].includes(m.name)));
assert(!getPool('noa').some(m=>['リーフバースト','クラブハンマー','アクアテール'].includes(m.name)));
assert(roster.every(c=>!learnableMoves(c).some(m=>m.name==='おとあらし')));
for(const [id,names] of [['coco',['サンダーキック','ワイルドボルト','でんじは','おとあらし']],['noa',['リーフバースト','クラブハンマー','アクアテール','おとあらし']]]){
 const c=roster.find(c=>c.id===id);
 assert.deepEqual(normalizeLoadout(c,{moves:names}).moves,id==='coco'?[null,null,'でんじは',null]:[null,null,null,null]);
}

