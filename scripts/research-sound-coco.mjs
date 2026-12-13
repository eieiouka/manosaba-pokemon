// Non-production research: balanced 13-species roster search, zero forced preview picks.
import {roster,effectiveness} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence} from '../src/battle.js';
import {quickAction,transition,seededRandom} from '../src/ai.js';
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

const coco=roster.find(c=>c.id==='coco');
for(const k of ['coco','nanoka','hiro','arisa','hanna','margo','anan','sherry','reia','ema','noa']){
 const c=roster.find(x=>x.id===k),pool=expandLearnset(c,c.moves);
 const voice=pool.filter(x=>x.soundMove);
 const sup=voice.filter(x=>effectiveness(x.type,coco.types)>1);
 const physical=pool.filter(x=>x.name==='バークアウト'||x.name==='むしのさざめき'||x.name==='シャドーボール');
 console.log('VOICE '+JSON.stringify({k,size:pool.length,sound:voice.map(x=>({name:x.name,type:x.type,cat:x.category,eff:effectiveness(x.type,coco.types)})),superEffective:sup.map(x=>x.name),specific:physical.map(x=>x.name)}));
}
