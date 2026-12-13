// Non-production research: balanced 13-species roster search, zero forced preview picks.
import {roster} from '../src/data.js';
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
const ids=['ema','sherry','hanna','hiro','margo','nanoka','anan','miria','noa','reia','arisa','coco','meruru'];
const scenarios=[];
for(const group of groups){
 const total=group.rows.reduce((s,r)=>s+r[0],0);
 for(const [weight,keys] of group.rows)scenarios.push({group:group.name,weight:weight/total/5,keys,builds:Object.fromEntries(keys.map(k=>[built[k].id,built[k]])),foeIds:keys.map(k=>built[k].id)});
}
let nMatches=0;
function run(ours,opp,seed,flip){
 const us=ours.map(id=>built[id]);
 const usIds=us.map(c=>c.id),ourBuilds=Object.fromEntries(us.map(c=>[c.id,c]));
 const rng=seededRandom(seed);
 let s=startSequence(flip?opp.foeIds:usIds,flip?usIds:opp.foeIds,null,{playerBuilds:flip?opp.builds:ourBuilds,cpuBuilds:flip?ourBuilds:opp.builds}).at(-1).state;
 let t=0;
 for(;t<30&&s.winner===null;t++){
  const a=quickAction(s,0),b=quickAction(s,1);
  if(!a||!b)break;
  const next=transition(s,a,b,rng);if(next===s)break;s=next;
 }
 nMatches++;
 return s.winner === null ? 0.5 : (s.winner === (flip ? 1 : 0) ? 1 : 0);
}
const combos=[];
for(let a=0;a<ids.length;a++)for(let b=a+1;b<ids.length;b++)for(let c=b+1;c<ids.length;c++)combos.push([ids[a],ids[b],ids[c]]);
const data=[];
for(let j=0;j<combos.length;j++){
 const keys=combos[j],perScenario=[],leads=[];
 for(let k=0;k<3;k++){
  const arranged=[keys[k],...keys.filter(x=>x!==keys[k])];
  const scores=[];
  for(let z=0;z<scenarios.length;z++){
   let wins=0;
   for(let seed=1;seed<=2;seed++)for(const flip of [false,true])wins+=run(arranged,scenarios[z],(Math.imul(seed,509)+Math.imul(z,1097)+5099)>>>0,flip);
   scores.push(wins/4);
  }
  const overall=scores.reduce((tot,v,i)=>tot+v*scenarios[i].weight,0);
  leads.push({lead:keys[k],overall,scores});
 }
 const best=leads.slice().sort((a,b)=>b.overall-a.overall)[0];
 data.push({keys,leads,best:best.lead,avg:best.overall});
 if((j+1)%35===0)console.log('PROGRESS '+JSON.stringify({done:j+1,total:combos.length,simulations:nMatches}));
}
const perComboScore=new Map();
for(const x of data)perComboScore.set(x.keys.join(','),x);
const pairC=(members)=>{const triples=[];for(let a=0;a<members.length;a++)for(let b=a+1;b<members.length;b++)for(let c=b+1;c<members.length;c++){const arr=[members[a],members[b],members[c]],k=arr.slice().sort((x,y)=>ids.indexOf(x)-ids.indexOf(y)).join(',');triples.push(perComboScore.get(k));}return triples};
let sextets=[];
for(let a=0;a<13;a++)for(let b=a+1;b<13;b++)for(let c=b+1;c<13;c++)for(let d=c+1;d<13;d++)for(let e=d+1;e<13;e++)for(let f=e+1;f<13;f++){
 const team=[ids[a],ids[b],ids[c],ids[d],ids[e],ids[f]],triples=pairC(team);
 const bestByGroup={};
 for(const g of groups){
  const rows=scenarios.map((s,i)=>({scenario:s,i})).filter(z=>z.scenario.group===g.name);
  let top=-1,chosen=null,lead=null;
  for(const trio of triples)for(const ld of trio.leads){
   const score=rows.reduce((v,z)=>v+ld.scores[z.i]*z.scenario.weight*5,0);
   if(score>top){top=score;chosen=trio.keys;lead=ld.lead;}
  }
  bestByGroup[g.name]={score:top,selection:chosen,lead};
 }
 const groupValues=Object.values(bestByGroup).map(x=>x.score);
 const avg=groupValues.reduce((a,b)=>a+b,0)/groupValues.length;
 const worst=Math.min(...groupValues);
 const overall=0.70*avg+0.30*worst;
 const common=triples.map(t=>({team:t.keys,mean:t.avg})).sort((a,b)=>b.mean-a.mean)[0];
 sextets.push({team,overall,avg,worst,bestByGroup,common});
}
sextets.sort((a,b)=>b.overall-a.overall);
data.sort((a,b)=>b.avg-a.avg);
console.log('TOP_TRIPLES '+JSON.stringify(data.slice(0,35).map(x=>({keys:x.keys,avg:+x.avg.toFixed(4),lead:x.best}))));
console.log('TOP_SIX '+JSON.stringify(sextets.slice(0,20).map(x=>({team:x.team,score:+x.overall.toFixed(4),average:+x.avg.toFixed(4),worst:+x.worst.toFixed(4),groups:Object.fromEntries(Object.entries(x.bestByGroup).map(([k,v])=>[k,{score:+v.score.toFixed(4),selection:v.selection,lead:v.lead}])),fixed:x.common}))));
console.log('DONE '+JSON.stringify({numTriples:data.length,numSix:sextets.length,numMatches:nMatches,scenarios:scenarios.length,baseSetups:Object.fromEntries(ids.map(id=>[id,{item:built[id].item,moves:built[id].moves.map(m=>m.name)}]))}));
