import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,abilityOptions,normalizeLoadout,removeRetiredMoves,hasUnavailableSelection} from '../src/build-loadout.js';
import {cpuVariants} from '../src/cpu-core.js';
import {normalizeParty} from './index.js';

const species=id=>roster.find(c=>c.id===id);
const get=(id,name)=>{
 const found=learnableMoves(species(id)).find(m=>m.name===name);
 assert(found,id+' learns '+name);
 return found;
};
const grants={
 hanna:['つららおとし','じたばた','ねばねばネット'],
 arisa:['ビルドアップ','やけっぱち','じだんだ'],
 coco:['エレキフィールド','ほっぺすりすり','じたばた','いちゃもん'],
 anan:['じたばた','むしのていこう','ほえる'],
 noa:['じたばた','つぶらなひとみ','アクアリング','おきみやげ'],
 ema:['ソウルクラッシュ'],sherry:['からてわり'],margo:['いやなおと','きんぞくおん'],
 nanoka:['ロックブラスト','タネマシンガン'],miria:['スキルスワップ'],reia:['むねんのつるぎ']
};

test('all 25 requested grants can be saved and submitted in a legal PvP party',()=>{
 for(const [id,names] of Object.entries(grants))for(const name of names){
  const c=species(id),pool=learnableMoves(c),moves=[name,...pool.filter(m=>m.name!==name).slice(0,3).map(m=>m.name)];
  get(id,name);
  assert.deepEqual(normalizeLoadout(c,{moves}).moves,moves,id+' '+name);
  const party={ids:[id,...roster.filter(c=>c.id!==id).slice(0,5).map(c=>c.id)],loadouts:{[id]:{moves,item:null}}};
  assert.deepEqual(normalizeParty(party).builds[id].moves.map(m=>m.name),moves,id+' '+name);
 }
 for(const c of roster){
  const names=learnableMoves(c).map(m=>m.name);
  assert.equal(new Set(names).size,names.length,c.id+' has no duplicate move slots');
 }
});

test('new attacks retain their power, accuracy, maximum PP and contact rules',()=>{
 const cases=[
  ['hanna','つららおとし','ice','physical',85,90,16,false],
  ['coco','ほっぺすりすり','electric','physical',20,100,32,true],
  ['ema','ソウルクラッシュ','fairy','physical',75,100,24,true],
  ['sherry','からてわり','fighting','physical',75,100,24,true],
  ['nanoka','ロックブラスト','rock','physical',25,90,16,false],
  ['nanoka','タネマシンガン','grass','physical',25,100,48,false],
  ['anan','むしのていこう','bug','special',50,100,32,false],
  ['reia','むねんのつるぎ','fire','physical',90,100,16,true],
  ['arisa','やけっぱち','fire','physical',75,100,16,true],
  ['arisa','じだんだ','ground','physical',75,100,16,true]
 ];
 for(const [id,name,...expected] of cases){
  const m=get(id,name);
  assert.deepEqual([m.type,m.category,m.power,m.accuracy,m.pp,m.contact],expected,name);
 }
 for(const name of ['いやなおと','きんぞくおん']){
  const m=get('margo',name);
  assert.equal(m.category,'status');assert.equal(m.accuracy,85);assert.equal(m.pp,64);assert(m.soundMove);
 }
 assert.equal(get('hanna','つららおとし').flinchChance,30);
 assert.equal(get('noa','つぶらなひとみ').priority,1);
 assert.equal(get('anan','ほえる').priority,-6);
});

test('only Anan loses Foul Play and saved parties keep the other slots, item and training',()=>{
 assert(!learnableMoves(species('anan')).some(m=>m.name==='イカサマ'||m.foulPlay));
 const inheritedFoulPlay=get('margo','イカサマ');
 assert(!learnableMoves({...species('anan'),moves:[inheritedFoulPlay,...species('anan').moves]}).some(m=>m.name==='イカサマ'));
 for(const id of ['hanna','hiro','margo','nanoka','reia','arisa','coco'])get(id,'イカサマ');
 const saved={ids:['anan','coco','margo','noa','hanna','miria'],training:{anan:{points:[32,0,32,0,2,0]}},loadouts:{anan:{ability:'せんのう',item:'blackSludge',moves:['どくどく','イカサマ','なまける','あやつりにんぎょう']}}};
 assert(hasUnavailableSelection(saved));
 const {party,removed}=removeRetiredMoves(saved);
 assert.deepEqual(removed,[{id:'anan',character:'夏目アンアン',move:'イカサマ',slot:1}]);
 assert.deepEqual(party.loadouts.anan.moves,['どくどく',null,'なまける','あやつりにんぎょう']);
 assert.equal(party.loadouts.anan.item,'blackSludge');assert.deepEqual(party.training,saved.training);
 assert.deepEqual(party.updateRemovedSlots.anan,[1]);assert(!hasUnavailableSelection(party));
 assert.deepEqual(saved.loadouts.anan.moves,['どくどく','イカサマ','なまける','あやつりにんぎょう']);
 for(const raw of [saved,party]){
  const prepared=normalizeParty(raw).builds.anan;
  assert.deepEqual(prepared.moves.map(m=>m.name),['どくどく','なまける','あやつりにんぎょう']);
  assert.equal(prepared.item,'blackSludge');assert.equal(prepared.ability,'せんのう');
 }
 assert.equal(removeRetiredMoves(party).removed.length,0);
});

test('Coco keeps Yatsuatari as default and can submit Electric Surge as its second ability',()=>{
 const c=species('coco');
 assert.equal(c.ability,'やつあたり');
 assert.deepEqual(abilityOptions(c).map(a=>a.name),['やつあたり','エレキメーカー']);
 assert.equal(normalizeLoadout(c).ability,'やつあたり');
 for(const ability of ['やつあたり','エレキメーカー']){
  const moves=['エレキフィールド','ほっぺすりすり','じたばた','いちゃもん'];
  assert.equal(normalizeLoadout(c,{ability,moves}).ability,ability);
  const party={ids:['coco','anan','margo','noa','hanna','miria'],loadouts:{coco:{ability,moves,item:'terrain'}}};
  const normalized=normalizeParty(party).builds.coco;
  assert.equal(normalized.ability,ability);assert.deepEqual(normalized.moves.map(m=>m.name),moves);
 }
 for(const c of roster.filter(c=>c.id!=='coco'))assert(!abilityOptions(c).some(a=>a.name==='エレキメーカー'));
});

test('all CPU variants keep four distinct legal moves after Anan Foul Play retires',()=>{
 for(const c of roster){
  const allowed=new Map(learnableMoves(c).map(m=>[m.name,m]));
  for(const variant of cpuVariants(c.id)){
   const label=c.id+' '+variant.variant;
   assert.equal(variant.moves.length,4,label);
   assert(variant.moves.every(m=>m&&allowed.has(m.name)),label+' has no missing or retired move');
   assert.equal(new Set(variant.moves.map(m=>m.name)).size,4,label);
   for(const m of variant.moves)assert.deepEqual(m,allowed.get(m.name),label+' '+m.name);
  }
 }
 const support=cpuVariants('anan').find(v=>v.variant==='挑発と妨害');
 assert.deepEqual(support.moves.map(m=>m.name),['ちょうはつ','どくどく','ヘドロばくだん','むしのていこう']);
});

test('Margo lowers only the intended defensive base stats',()=>{
 assert.deepEqual(species('margo').base,[95,58,90,67,85,44]);
 assert.deepEqual(species('margo').points,[32,0,32,0,2,0]);
 assert.deepEqual(species('margo').ivs,[31,31,31,31,31,0]);
 assert.equal(species('margo').ability,'サイコメイカー');
});
