import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {makeTeam,startSequence} from '../src/battle.js';
import {rankActions,quickAction,seededRandom,createSearchContext,search} from '../src/ai.js';
import {expertAction,expertFallback} from '../src/expert-cpu.js';

const get=(id,name)=>{
 const move=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);
 assert(move,id+' learns '+name);return move;
};
function position(id,names,foe='ema',opposing=['めいそう'],reserves=[]){
 const s=startSequence([id],[foe,...reserves],null,{
  playerBuilds:{[id]:{item:null,moves:names.map(n=>get(id,n))}},
  cpuBuilds:{[foe]:{item:null,moves:opposing.map(n=>get(foe,n))}}
 }).at(-1).state;
 // A healthy, passive target makes the value of setup rather than an immediate KO observable.
 s.teams[1][0].hp=s.teams[1][0].maxHp=500;
 return s;
}
const score=(s,name)=>rankActions(s,0).find(r=>r.action.kind==='move'&&s.teams[0][0].moves[r.action.index]?.name===name)?.score;
const selected=(s,action)=>action.kind==='move'?s.teams[0][0].moves[action.index]?.name:'switch';

test('CPU avoids terrain-blocked Rest, Yawn and sleep but still heals a floating user',()=>{
 const s=position('noa',['ねむる','あくび','ねっとう']);s.teams[0][0].hp=50;
 assert(score(s,'ねむる')>0);assert(score(s,'あくび')>0);
 s.electricTerrain=4;
 assert(score(s,'ねむる')<0);assert(score(s,'あくび')<0);
 assert.equal(selected(s,expertFallback(s,0)),'ねっとう');
 assert.equal(selected(s,expertAction(s,0,seededRandom(4),{samples:1,budget:Infinity,masked:true})),'ねっとう');
 const floating=position('hanna',['ねむる','リーフブレード']);floating.teams[0][0].hp=40;floating.electricTerrain=4;
 assert(score(floating,'ねむる')>0,'Levitate is not protected by Electric Terrain');
 floating.gravity=4;assert(score(floating,'ねむる')<0,'Gravity grounds the user');
 const sleep=position('margo',['さいみんじゅつ','イカサマ']);sleep.psychicTerrain=0;
 assert(score(sleep,'さいみんじゅつ')>0);sleep.electricTerrain=4;assert(score(sleep,'さいみんじゅつ')<0);
});

test('Anan does not force its old Yawn policy through Electric Terrain',()=>{
 const s=position('anan',['あくび','むしのていこう'],'nanoka',['つるぎのまい']);
 assert.equal(selected(s,quickAction(s,0)),'あくび');
 s.electricTerrain=4;
 assert.equal(selected(s,quickAction(s,0)),'むしのていこう');
});

test('CPU values available setup and stops repeating Bulk Up, Aqua Ring or Sticky Web',()=>{
 const bulk=position('arisa',['ビルドアップ','かわらわり']);
 assert(score(bulk,'ビルドアップ')>0);
 bulk.teams[0][0].stages[1]=bulk.teams[0][0].stages[2]=6;assert(score(bulk,'ビルドアップ')<0);
 const ring=position('noa',['アクアリング','ねっとう']);ring.teams[0][0].hp=Math.floor(ring.teams[0][0].maxHp*.7);
 assert(score(ring,'アクアリング')>0);ring.teams[0][0].aquaRing=true;assert(score(ring,'アクアリング')<0);
 const web=position('hanna',['ねばねばネット','リーフブレード'],'ema',['めいそう'],['hiro']);
 assert(score(web,'ねばねばネット')>0);web.stickyWeb[1]=true;assert(score(web,'ねばねばネット')<0);
 web.stickyWeb[1]=false;web.teams[1][1].hp=0;assert(score(web,'ねばねばネット')<0);
 const electric=position('coco',['エレキフィールド','10まんボルト']);
 assert(score(electric,'エレキフィールド')>0);electric.electricTerrain=3;assert(score(electric,'エレキフィールド')<0);
});

test('CPU uses a relevant defense drop and Roar to remove boosts, not a lone unboosted foe',()=>{
 const lowers=position('margo',['いやなおと','きんぞくおん','イカサマ']);
 assert(score(lowers,'いやなおと')>0);assert(score(lowers,'きんぞくおん')<0);
 lowers.teams[1][0].stages[2]=-6;assert(score(lowers,'いやなおと')<0);
 const eyes=position('noa',['つぶらなひとみ','ねっとう'],'hiro',['ひかきぼう']);
 assert(score(eyes,'つぶらなひとみ')<0,'Unaware already ignores the opposing attack stage');
 eyes.teams[0].push(...makeTeam(['ema'],{ema:{item:null}}));assert(score(eyes,'つぶらなひとみ')>0,'the drop can still protect a teammate');
 eyes.psychicTerrain=4;assert(score(eyes,'つぶらなひとみ')<0,'Psychic Terrain blocks the priority move');
 const roar=position('anan',['ほえる','むしのていこう'],'ema',['めいそう'],['hiro']);
 assert(score(roar,'ほえる')<0);roar.teams[1][0].stages[3]=4;assert(score(roar,'ほえる')>0);
 roar.teams[1][1].hp=0;assert(score(roar,'ほえる')<0);
});

test('CPU can deny an opponent ability and choice-locked repetition without repeating the debuff',()=>{
 const swap=position('miria',['スキルスワップ','シャドーボール'],'sherry',['じゃれつく']);
 swap.teams[0][0].hp=swap.teams[0][0].maxHp=600;
 assert(score(swap,'スキルスワップ')>0,'taking Huge Power reduces Sherry damage even on a special attacker');
 swap.teams[0][0].ability='ちからもち';assert(score(swap,'スキルスワップ')<0,'identical abilities do not help');
 const torment=position('coco',['いちゃもん','10まんボルト'],'hiro',['ひかきぼう']);
 torment.teams[0][0].hp=torment.teams[0][0].maxHp=600;
 const foe=torment.teams[1][0];foe.item='band';foe.lastMove=foe.lockedMove=0;
 assert(score(torment,'いちゃもん')>0);foe.torment=true;assert(score(torment,'いちゃもん')<0);
});

test('search cache distinguishes the new field, volatile and move-failure state',()=>{
 const s=position('coco',['10まんボルト']);
 const context=createSearchContext({seed:7});
 const variants=[()=>{},s=>{s.electricTerrain=4},s=>{s.stickyWeb[0]=true},s=>{s.teams[0][0].aquaRing=true},s=>{s.teams[0][0].torment=true},s=>{s.teams[0][0].previousMoveFailed=true},s=>{s.teams[0][0].originalAbility='ふゆう'}];
 for(const edit of variants){const state=structuredClone(s);edit(state);search(state,{context,depth:1,samples:1,rolloutTurns:0,iterations:1})}
 assert.equal(context.hits,0);assert.equal(context.cache.size,variants.length);
 search(s,{context,depth:1,samples:1,rolloutTurns:0,iterations:1});assert.equal(context.hits,1);
});
