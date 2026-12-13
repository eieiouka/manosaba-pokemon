// Non-production research: balanced 13-species roster search, zero forced preview picks.
import {roster} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence} from '../src/battle.js';
import {quickAction,legalActions,transition,seededRandom} from '../src/ai.js';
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

// Locked-in team selections from training seeds 1,2; evaluate on independent seeds 101-112.
const candidate={
 'A_ema':{team:['ema','sherry','nanoka','noa','reia','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['ema','noa','coco'],noamochi:['coco','sherry','noa'],coco_sash:['nanoka','ema','noa'],diverse:['noa','reia','coco']},
 'B_hiro':{team:['sherry','hiro','nanoka','noa','reia','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['sherry','hiro','reia'],noamochi:['coco','sherry','noa'],coco_sash:['hiro','noa','coco'],diverse:['noa','reia','coco']},
 'C_anan':{team:['sherry','nanoka','anan','noa','reia','coco'],
  yorkiey:['sherry','nanoka','anan'],arura:['coco','nanoka','noa'],noamochi:['coco','sherry','noa'],coco_sash:['noa','sherry','nanoka'],diverse:['noa','reia','coco']},
 'D_arisa':{team:['ema','sherry','noa','reia','arisa','coco'],
  yorkiey:['coco','ema','arisa'],arura:['ema','noa','coco'],noamochi:['coco','sherry','noa'],coco_sash:['ema','noa','arisa'],diverse:['noa','reia','coco']},
 'E_hanna':{team:['sherry','hanna','nanoka','noa','reia','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['coco','nanoka','noa'],noamochi:['coco','sherry','noa'],coco_sash:['noa','sherry','nanoka'],diverse:['noa','reia','coco']},
 'F_margo':{team:['sherry','margo','nanoka','noa','reia','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['coco','nanoka','noa'],noamochi:['coco','sherry','noa'],coco_sash:['noa','sherry','nanoka'],diverse:['noa','reia','coco']},
 'G_standard':{team:['sherry','hiro','hanna','nanoka','noa','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['hiro','sherry','noa'],noamochi:['coco','sherry','noa'],coco_sash:['hiro','noa','coco'],diverse:['hiro','nanoka','noa']},
 'H_anti_noa':{team:['sherry','hiro','nanoka','noa','anan','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['coco','nanoka','noa'],noamochi:['coco','sherry','noa'],coco_sash:['hiro','noa','coco'],diverse:['hiro','anan','noa']},
 'I_arisa':{team:['sherry','hiro','nanoka','noa','arisa','coco'],
  yorkiey:['sherry','nanoka','noa'],arura:['hiro','sherry','noa'],noamochi:['coco','sherry','noa'],coco_sash:['hiro','noa','coco'],diverse:['hiro','nanoka','noa']},
 'J_without_coco':{team:['sherry','hiro','nanoka','noa','anan','reia'],
  yorkiey:['sherry','nanoka','noa'],arura:['sherry','hiro','reia'],noamochi:['sherry','nanoka','noa'],coco_sash:['sherry','nanoka','noa'],diverse:['noa','reia','nanoka']},
 'K_without_noa':{team:['sherry','hiro','nanoka','anan','arisa','coco'],
  yorkiey:['sherry','nanoka','anan'],arura:['coco','anan','nanoka'],noamochi:['coco','sherry','nanoka'],coco_sash:['hiro','nanoka','coco'],diverse:['hiro','anan','nanoka']},
 'L_old':{team:['arisa','margo','noa','nanoka','hiro','coco'],
  yorkiey:['arisa','margo','noa'],arura:['arisa','margo','noa'],noamochi:['arisa','margo','noa'],coco_sash:['margo','noa','nanoka'],diverse:['margo','noa','nanoka']},
};
const allScenarios=[];
for(const g of groups){
 const total=g.rows.reduce((n,r)=>n+r[0],0);
 for(const [weight,keys] of g.rows)
  allScenarios.push({group:g.name,weight:weight/total,keys,
    ids:keys.map(k=>built[k].id),enemy:Object.fromEntries(keys.map(k=>[built[k].id,built[k]]))});
}
const stats={};let simulations=0;
function active(s,i){return s.teams[i][s.active[i]]}
function oppPolicy(s,side,mode){
 if(mode!=='counter')return quickAction(s,side);
 const own=active(s,side),enemy=active(s,1-side),team=s.teams[side];
 const legal=legalActions(s,side);
 const move=n=>legal.find(a=>a.kind==='move'&&own.moves[a.index]?.name===n);
 const sw=n=>legal.find(a=>a.kind==='switch'&&team[a.index]?.id===n);
 if(own.id!=='coco'&&enemy.id==='noa'){const a=sw('coco');if(a)return a;}
 if(own.id==='coco'){
  if(enemy.id==='nanoka')return move('イカサマ')??move('かげうち')??quickAction(s,side);
  if(enemy.id==='noa'||enemy.id==='margo'){
   if(own.hp>=2)return move('がむしゃら')??move('みがわり')??quickAction(s,side);
  }
  if(enemy.id==='sherry')return move('がむしゃら')??quickAction(s,side);
 }
 if(own.id==='nanoka'&&enemy.id==='noa')return move('かげぬい')??quickAction(s,side);
 return quickAction(s,side);
}
function run(own,scenario,seed,flip,mode){
 const team=own.map(k=>built[k]),ids=team.map(c=>c.id);
 const builds=Object.fromEntries(team.map(c=>[c.id,c]));
 const rng=seededRandom(seed);
 let s=startSequence(flip?scenario.ids:ids,flip?ids:scenario.ids,null,
  {playerBuilds:flip?scenario.enemy:builds,cpuBuilds:flip?builds:scenario.enemy}).at(-1).state;
 for(let t=0;t<40&&s.winner===null;t++){
  const ownSide=flip?1:0,oppSide=1-ownSide;
  const ours=quickAction(s,ownSide),opps=oppPolicy(s,oppSide,mode);
  if(!ours||!opps)break;
  const next=transition(s,flip?opps:ours,flip?ours:opps,rng);
  if(next===s)break;s=next;
 }
 simulations++;
 return s.winner===null?0.5:s.winner===(flip?1:0)?1:0;
}
for(const [name,c] of Object.entries(candidate)){
 if(new Set(c.team).size!==6||new Set(c.team.map(k=>built[k].item)).size!==6)throw Error('invalid team '+name);
 let groupScores=[],worst=1;
 for(const g of groups){
  const selection=c[g.name];
  if(selection.some(k=>!c.team.includes(k)))throw Error('invalid pick '+name+g.name);
  for(const mode of ['base','counter']){
   const scenarioRows=[];
   for(let i=0;i<allScenarios.length;i++){
    const sc=allScenarios[i];if(sc.group!==g.name)continue;
    let wins=0;
    for(let k=101;k<=108;k++)for(const flip of [false,true])
      wins+=run(selection,sc,Math.imul(k,4099)+Math.imul(i+1,139),flip,mode);
    scenarioRows.push({idx:i,weight:sc.weight,win:wins/16});
   }
   const avg=scenarioRows.reduce((sum,row)=>sum+row.weight*row.win,0);
   groupScores.push({group:g.name,mode,avg,selection,scenarios:scenarioRows});
   worst=Math.min(worst,avg);
  }
 }
 const normal=groupScores.filter(x=>x.mode==='base');
 const counter=groupScores.filter(x=>x.mode==='counter');
 const nAverage=normal.reduce((s,x)=>s+x.avg,0)/5;
 const cAverage=counter.reduce((s,x)=>s+x.avg,0)/5;
 const score=0.4*nAverage+0.4*cAverage+0.2*worst;
 stats[name]={score,normal:nAverage,counter:cAverage,worst,groups:groupScores.map(({group,mode,avg,selection})=>({group,mode,avg,selection}))};
 console.log('CANDIDATE '+JSON.stringify({name,team:c.team,...stats[name]}));
}
console.log('RANK '+JSON.stringify(Object.entries(stats).sort((a,b)=>b[1].score-a[1].score).map(([k,v])=>({team:k,score:v.score,avg:v.normal,adversarial:v.counter,worst:v.worst}))));
console.log('DONE '+JSON.stringify({simulations,scenarios:allScenarios.length,candidates:Object.keys(candidate).length,seedRange:'101–108'}));
