// Non-production research: balanced 13-species roster search, zero forced preview picks.
import {roster} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence} from '../src/battle.js';
import {quickAction,transition,seededRandom,search} from '../src/ai.js';
const defs={
 ema:['ema','helmet',[32,0,32,2,0,0],[100,90,110,100,100,100],['あくのはどう','ドレインキッス','ちょうはつ','ムーンフォース']],
 sherry:['sherry','vest',[32,32,2,0,0,0],[100,110,100,90,100,100],['ゴリラパンチ','じゃれつく','じしん','かみなりパンチ']],
 hanna:['hanna','scarf',[2,32,0,0,0,32],[100,100,100,90,100,110],['とんぼがえり','イカサマ','パワーウィップ','フェアリーブレード']],
 hiro:['hiro','sitrus',[2,32,0,0,0,32],[100,110,100,90,100,100],['ひかきぼう','ステルスロック','とんぼがえり','ドラゴンクロー']],
 margo:['margo','terrain',[32,0,32,2,0,0],[100,90,110,100,100,100],['げんわくのこえ','イカサマ','バークアウト','すてゼリフ']],
 nanoka:['nanoka','dice',[2,32,0,0,0,32],[100,100,100,90,100,110],['シルバーバレット','かげぬい','はたきおとす','かげうち']],
 anan:['anan','blackSludge',[32,0,32,0,2,0],[100,90,110,100,100,100],['どくどく','なまける','ナイトヘッド','あやつりにんぎょう']],
 miria:['miria','psychicSeed',[32,0,32,0,2,0],[100,90,110,100,100,100],['いれかわり','めいそう','アシストパワー','あさのひかり']],
 noa:['noa','leftovers',[32,0,20,0,0,14],[100,90,110,100,100,100],['えきたいそうさ','ムーンフォース','あくび','クイックターン']],
 reia:['reia','orb',[2,32,0,0,0,32],[100,100,100,90,100,110],['きりさくレイピア','インファイト','じしん','ふいうち']],
 arisa:['arisa','toxicOrb',[2,32,0,0,0,32],[100,100,100,90,100,110],['すばやいはっか','からげんき','はたきおとす','インファイト']],
 coco:['coco','sash',[0,32,2,0,0,32],[100,100,100,90,100,110],['がむしゃら','まもる','ふいうち','でんじは']],
 meruru:['meruru','neverMeltIce',[2,0,0,32,0,32],[100,90,100,100,100,110],['ひょうけつ','フリーズドライ','シャドーボール','ドレインキッス']],
 yHiro:['hiro','sash',[1,32,1,0,0,32],[100,110,100,90,100,100],['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']],
 ySherry:['sherry','helmet',[31,32,0,0,0,3],[100,110,100,90,100,100],['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']],
 yNano:['nanoka','dice',[2,32,0,0,0,32],[100,100,100,90,100,110],['シルバーバレット','かげぬい','はたきおとす','かげうち']],
 yCoco:['coco','leftovers',[0,32,2,0,0,32],[100,110,100,100,90,100],['みがわり','がむしゃら','イカサマ','かげうち']],
 yNoa:['noa','specs',[31,0,8,24,0,3],[100,90,110,100,100,100],['えきたいそうさ','ハイドロポンプ','ムーンフォース','アクアジェット']],
 yAnan:['anan','blackSludge',[31,0,32,0,3,0],[100,90,110,100,100,100],['イカサマ','なまける','ヘドロウェーブ','まもる']],
 aNoa:['noa','leftovers',[32,0,32,2,0,0],[100,90,110,100,100,100],['えきたいそうさ','めいそう','ドレインキッス','みがわり']],
 aNanoka:['nanoka','helmet',[2,32,0,0,0,32],[100,100,100,90,100,110],['アイアンヘッド','かげぬい','つるぎのまい','かげうち']],
 aSherry:['sherry','vest',[32,32,2,0,0,0],[100,100,100,90,100,110],['ゴリラパンチ','じしん','じゃれつく','かみなりパンチ']],
 aHanna:['hanna','scarf',[2,32,0,0,0,32],[100,100,100,90,100,110],['とんぼがえり','イカサマ','パワーウィップ','フェアリーブレード']],
 aArisa:['arisa','toxicOrb',[2,32,0,0,0,32],[100,100,100,90,100,110],['すばやいはっか','からげんき','はたきおとす','インファイト']],
 aAnan:['anan','blackSludge',[32,0,32,0,2,0],[100,90,110,100,100,100],['どくどく','まもる','なまける','あやつりにんぎょう']],
 nNoa:['noa','helmet',[29,0,1,22,0,14],[100,90,100,110,100,100],['えきたいそうさ','ムーンフォース','あくび','アクアジェット']],
 nNanoka:['nanoka','dice',[32,2,0,0,0,32],[100,100,100,90,100,110],['シルバーバレット','つるぎのまい','かげぬい','かげうち']],
 nHanna:['hanna','orb',[1,32,1,0,0,32],[100,100,100,90,100,110],['リーフブレード','ふいうち','とんぼがえり','かみくだく']],
 nArisa:['arisa','toxicOrb',[1,32,1,0,0,32],[100,100,100,90,100,110],['すばやいはっか','からげんき','はたきおとす','インファイト']],
 nCoco:['coco','sash',[0,32,0,2,0,32],[100,100,90,100,100,110],['イカサマ','がむしゃら','かげうち','みがわり']],
 cSash:['coco','sash',[0,32,0,2,0,32],[100,100,100,90,100,110],['がむしゃら','まもる','ふいうち','でんじは']],
 cSash2:['coco','sash',[0,32,0,2,0,32],[100,100,90,100,100,110],['イカサマ','がむしゃら','かげうち','みがわり']],
 hScarf:['hiro','scarf',[2,32,0,0,0,32],[100,100,100,90,100,110],['ひかきぼう','ドラゴンクロー','とんぼがえり','インファイト']],
 hSitrus:['hiro','sitrus',[2,32,0,0,0,32],[100,100,100,90,100,110],['ひかきぼう','ステルスロック','とんぼがえり','ドラゴンクロー']],
 sOrb:['sherry','orb',[0,32,18,0,0,16],[100,110,100,90,100,100],['ゴリラパンチ','かみなりパンチ','じしん','じゃれつく']],
 hSash:['hanna','sash',[2,32,0,0,0,32],[100,100,100,90,100,110],['ふいうち','リーフブレード','かぜのやいば','つるぎのまい']],
 mMargo:['margo','sitrus',[32,0,32,2,0,0],[100,90,110,100,100,100],['げんわくのこえ','はたきおとす','ふいうち','ちょうはつ']],
 mMeruru:['meruru','neverMeltIce',[2,0,0,32,0,32],[100,90,100,100,100,110],['ひょうけつ','フリーズドライ','シャドーボール','ドレインキッス']],
};
const built={};
for(const [k,v] of Object.entries(defs)){
 const [id,item,points,nature,moveNames]=v;
 const species=roster.find(c=>c.id===id);
 const pool=expandLearnset(species,species.moves);
 const moves=moveNames.map(name=>{const m=pool.find(x=>x.name===name);if(!m)throw Error('Illegal '+k+' '+name);return m});
 if(points.reduce((a,b)=>a+b,0)>66)throw Error('Overflow '+k);
 built[k]={...species,item,points,nature,moves};
}
const groups=[
 {name:'yorkiey',rows:[
  [20,['yHiro','ySherry','yNano']],
  [11,['yHiro','ySherry','yCoco']],
  [10,['yHiro','ySherry','yNoa']],
  [3,['yHiro','yNano','yCoco']],
  [2,['yHiro','yNano','yNoa']],
  [1,['yHiro','ySherry','yAnan']] ]},
 {name:'arura',rows:[
  [5,['aHanna','aNoa','aNanoka']],
  [3,['aHanna','aSherry','aNoa']],
  [3,['aArisa','aNoa','aNanoka']],
  [2,['aHanna','aArisa','aSherry']],
  [1,['aAnan','aNoa','aNanoka']] ]},
 {name:'noamochi',rows:[
  [2,['nNoa','nNanoka','nHanna']],
  [2,['nArisa','nNoa','nNanoka']],
  [1,['nCoco','nNoa','nNanoka']] ]},
 {name:'coco_sash',rows:[
  [3,['cSash','ySherry','hSitrus']],
  [3,['cSash2','nNanoka','aArisa']],
  [2,['cSash','nNoa','aNanoka']],
  [2,['cSash2','aHanna','aNoa']] ]},
 {name:'diverse',rows:[
  [2,['hScarf','sOrb','aArisa']],
  [2,['hSitrus','nHanna','nNanoka']],
  [2,['aNoa','aAnan','aNanoka']],
  [2,['mMargo','aNoa','nNanoka']],
  [2,['hSash','hScarf','nNoa']],
  [1,['mMeruru','aHanna','aArisa']],
  [1,['nNoa','aSherry','aArisa']] ]}
];

const setups={
 '1_Sherry_Nano_Noa':['sherry','nanoka','noa'],
 '2_Sherry_Noa_Coco':['sherry','noa','coco'],
 '3_Hiro_Noa_Coco':['hiro','noa','coco'],
 '4_Sherry_Hiro_Reia':['sherry','hiro','reia'],
 '5_Hanna_Noa_Nano':['hanna','noa','nanoka'],
 '6_Arisa_Noa_Nano':['arisa','noa','nanoka'],
 '7_Noa_Reia_Coco':['noa','reia','coco'],
 '8_Noa_Nano_Coco':['noa','nanoka','coco'],
 '9_Sherry_Noa_Hanna':['sherry','noa','hanna'],
 '10_Sherry_Noa_Arisa':['sherry','noa','arisa']
};
const foes=[
 {name:'yorkiey_hsn',keys:['yHiro','ySherry','yNano']},
 {name:'yorkiey_hsc',keys:['yHiro','ySherry','yCoco']},
 {name:'yorkiey_hso',keys:['yHiro','ySherry','yNoa']},
 {name:'arura_hnn',keys:['aHanna','aNoa','aNanoka']},
 {name:'arura_ash',keys:['aArisa','aSherry','aHanna']},
 {name:'noamochi_ann',keys:['nArisa','nNoa','nNanoka']},
 {name:'sash_coco',keys:['cSash','aNanoka','aArisa']},
 {name:'diverse_heavy',keys:['hScarf','sOrb','aArisa']},
 {name:'diverse_defensive',keys:['aAnan','aNoa','aNanoka']},
 {name:'meruru',keys:['mMeruru','aHanna','aArisa']}
];
function draw(p,rng){let t=rng();for(let i=0;i<p.length;i++){t-=p[i];if(t<=0)return i;}return p.length-1}
function run(ours,opp,seed,flip,maxTurns=30){
 const own=ours.map(k=>built[k]),enemy=opp.map(k=>built[k]);
 const ids=own.map(c=>c.id),eids=enemy.map(c=>c.id);
 const myBuilds=Object.fromEntries(own.map(c=>[c.id,c])),eBuilds=Object.fromEntries(enemy.map(c=>[c.id,c]));
 const rng=seededRandom(seed);
 let s=startSequence(flip?eids:ids,flip?ids:eids,null,{playerBuilds:flip?eBuilds:myBuilds,cpuBuilds:flip?myBuilds:eBuilds}).at(-1).state;
 let rounds=0;
 for(;rounds<maxTurns&&s.winner===null;rounds++){
  const q=search(s,{depth:1,samples:1,rolloutTurns:0,iterations:24,rng});
  if(!q.row.length||!q.col.length)break;
  const next=transition(s,q.actions[0][draw(q.row,rng)],q.actions[1][draw(q.col,rng)],rng);
  if(next===s)break;s=next;
 }
 return {w:s.winner===(flip?1:0)?1:s.winner===null?0.5:0,turns:rounds};
}
const results=[];
for(const [name,our] of Object.entries(setups)){
 let wins=0,games=0,means=[];
 for(let j=0;j<foes.length;j++){
  const enemy=foes[j];let w=0;
  for(let seed=31;seed<=34;seed++)for(const flip of [false,true]){
   const r=run(our,enemy.keys,Math.imul(seed,1267)+17*j,flip);
   w+=r.w;
  }
  wins+=w;games+=8;
  means.push({opponent:enemy.name,rate:w/8});
 }
 const score=wins/games;
 results.push({name,our,score,means});
 console.log('EQUIL '+JSON.stringify({name,our,score,means}));
}
console.log('EQUIL_RANK '+JSON.stringify(results.sort((a,b)=>b.score-a.score).map(x=>({name:x.name,score:x.score,min:Math.min(...x.means.map(z=>z.rate))}))));
