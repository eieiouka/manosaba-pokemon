// Read-only research: choose sixth roster slot while Hiro and Coco remain preview threats.
import {roster} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence} from '../src/battle.js';
import {quickAction,transition,seededRandom} from '../src/ai.js';

const variants={
 arisa:{id:'arisa',item:'toxicOrb',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['インファイト','すばやいはっか','はたきおとす','ちょうはつ']},
 margo:{id:'margo',item:'terrain',points:[32,0,32,2,0,0],nature:[100,90,110,100,100,100],moves:['イカサマ','ムーンフォース','すてゼリフ','トリックルーム']},
 noa:{id:'noa',item:'leftovers',points:[32,0,20,0,0,14],nature:[100,90,110,100,100,100],moves:['ムーンフォース','ねっとう','あくび','クイックターン']},
 ourHiro:{id:'hiro',item:'sash',points:[1,32,1,0,0,32],nature:[100,110,100,90,100,100],moves:['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']},
 ourCoco:{id:'coco',item:'brightPowder',points:[0,32,2,0,0,32],nature:[100,100,100,90,100,110],moves:['がむしゃら','でんじは','かげうち','イカサマ']},
 nanoka:{id:'nanoka',item:'dice',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 sherry:{id:'sherry',item:'vest',points:[31,32,0,0,3,0],nature:[100,110,100,90,100,100],moves:['ゴリラパンチ','かみなりパンチ','じしん','じゃれつく']},
 hanna:{id:'hanna',item:'band',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['パワーウィップ','はたきおとす','とんぼがえり','ブレイブバード']},
 anan:{id:'anan',item:'blackSludge',points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],moves:['ヘドロウェーブ','イカサマ','なまける','まもる']},
 meruru:{id:'meruru',item:'neverMeltIce',points:[2,0,0,32,0,32],nature:[100,90,100,100,100,110],moves:['ひょうけつ','フリーズドライ','シャドーボール','れいとうビーム']},
 reia:{id:'reia',item:'orb',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['きりさくレイピア','インファイト','じしん','ふいうち']},
 foeHiro:{id:'hiro',item:'sash',points:[1,32,1,0,0,32],nature:[100,110,100,90,100,100],moves:['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']},
 foeSherry:{id:'sherry',item:'helmet',points:[31,32,0,0,0,3],nature:[100,110,100,90,100,100],moves:['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']},
 foeNanoka:{id:'nanoka',item:'dice',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 foeCoco:{id:'coco',item:'leftovers',points:[0,32,2,0,0,32],nature:[100,110,100,100,90,100],moves:['みがわり','がむしゃら','イカサマ','かげうち']},
 foeNoa:{id:'noa',item:'specs',points:[31,0,8,24,0,3],nature:[100,90,110,100,100,100],moves:['えきたいそうさ','ハイドロポンプ','ムーンフォース','アクアジェット']},
 foeAnan:{id:'anan',item:'blackSludge',points:[31,0,32,0,3,0],nature:[100,90,110,100,100,100],moves:['イカサマ','なまける','ヘドロウェーブ','まもる']}
};
const cache=new Map();
function built(key){
 if(cache.has(key))return cache.get(key);
 const v=variants[key],c=roster.find(x=>x.id===v.id);if(!c||!v)throw Error('Unknown '+key);
 const pool=expandLearnset(c,c.moves);
 const moves=v.moves.map(name=>{const found=pool.find(x=>x.name===name);if(!found)throw Error('Not learnable '+key+' '+name);return found});
 const obj={...c,id:v.id,points:[...v.points],nature:[...v.nature],item:v.item,moves};cache.set(key,obj);return obj;
}
const foes={
 'ヒロ・シェリー・ナノカ':{keys:['foeHiro','foeSherry','foeNanoka'],weight:17},
 'ナノカ・シェリー・ヒロ':{keys:['foeNanoka','foeSherry','foeHiro'],weight:3},
 'ヒロ・シェリー・ココ':{keys:['foeHiro','foeSherry','foeCoco'],weight:11},
 'ヒロ・シェリー・ノア':{keys:['foeHiro','foeSherry','foeNoa'],weight:10},
 'ヒロ・ナノカ・ココ':{keys:['foeHiro','foeNanoka','foeCoco'],weight:2},
 'ナノカ・ヒロ・ココ':{keys:['foeNanoka','foeHiro','foeCoco'],weight:1},
 'ヒロ・ナノカ・ノア':{keys:['foeHiro','foeNanoka','foeNoa'],weight:1},
 'ナノカ・ヒロ・ノア':{keys:['foeNanoka','foeHiro','foeNoa'],weight:1},
 'ヒロ・シェリー・アンアン':{keys:['foeHiro','foeSherry','foeAnan'],weight:1}
};
function matchup(ownKeys,foeKeys,seed,flip=false){
 const own=ownKeys.map(built),enemy=foeKeys.map(built);
 const buildOwn=Object.fromEntries(own.map(c=>[c.id,c])),buildFoe=Object.fromEntries(enemy.map(c=>[c.id,c]));
 if(new Set(own.map(c=>c.id)).size!==3||new Set(own.map(c=>c.item)).size!==3)throw Error('Bad own selection');
 let s=startSequence(flip?enemy.map(c=>c.id):own.map(c=>c.id),flip?own.map(c=>c.id):enemy.map(c=>c.id),null,{playerBuilds:flip?buildFoe:buildOwn,cpuBuilds:flip?buildOwn:buildFoe}).at(-1).state;
 const rng=seededRandom(seed);let turn=0;
 for(;turn<48&&s.winner===null;turn++){
  const a=quickAction(s,0),b=quickAction(s,1);
  if(!a||!b)break;
  const next=transition(s,a,b,rng);
  if(next===s)break;s=next;
 }
 return s.winner===null?0.5:s.winner===(flip?1:0)?1:0;
}
const sixths=['nanoka','sherry','hanna','anan','meruru','reia'];
let best=[];
for(const sixth of sixths){
 const options=[['arisa','margo','noa'],['arisa','margo',sixth],['arisa','noa',sixth],['margo','noa',sixth]];
 const result=[];
 for(const set of options)for(const first of set){
  const own=[first,...set.filter(x=>x!==first)],scores={};
  let sum=0;
  for(const [label,{keys,weight}] of Object.entries(foes)){
   let wins=0;
   for(let seed=1;seed<=5;seed++)for(const flip of [false,true])wins+=matchup(own,keys,Math.imul(seed,1013)+137,flip);
   scores[label]=+(wins/10).toFixed(2);
   sum+=weight*wins/10;
  }
  result.push({selection:own,expected:Math.round(sum/47*1000)/10,worst:Math.round(Math.min(...Object.values(scores))*100),scores});
 }
 result.sort((a,b)=>b.expected-a.expected);
 best.push({sixth,top:result.slice(0,4),original:result.find(x=>x.selection.join(',')==='arisa,margo,noa')});
 console.log('SIXTH '+JSON.stringify({sixth,top:result.slice(0,4),original:result.find(x=>x.selection.join(',')==='arisa,margo,noa')}));
}
console.log('SIXTH_RANK '+JSON.stringify(best.sort((a,b)=>b.top[0].expected-a.top[0].expected).map(x=>({sixth:x.sixth,bestSelection:x.top[0].selection,bestScore:x.top[0].expected}))));
