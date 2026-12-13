// Robustness study: current legal game mechanics, archived yorkiey build,
 // varied opponent selections/leads and explicit counterplay. Research-only.
import {roster, effectiveness} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence,makeTeam,damage,rankedStat,isTrapped} from '../src/battle.js';
import {quickAction,legalActions,transition,seededRandom,search} from '../src/ai.js';

const specs={
 margo:{id:'margo',points:[32,0,32,2,0,0],nature:[100,90,110,100,100,100],item:'terrain',moves:['イカサマ','ムーンフォース','すてゼリフ','トリックルーム']},
 noa:{id:'noa',points:[32,0,20,0,0,14],nature:[100,90,110,100,100,100],item:'leftovers',moves:['ムーンフォース','ねっとう','あくび','クイックターン']},
 nano:{id:'nanoka',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],item:'dice',moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 hiro:{id:'hiro',points:[1,32,1,0,0,32],nature:[100,110,100,90,100,100],item:'sash',moves:['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']},
 sherry:{id:'sherry',points:[31,32,0,0,0,3],nature:[100,110,100,90,100,100],item:'helmet',moves:['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']},
 foeNano:{id:'nanoka',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],item:'dice',moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 coco:{id:'coco',points:[0,32,2,0,0,32],nature:[100,110,100,100,90,100],item:'leftovers',moves:['みがわり','がむしゃら','イカサマ','かげうち']},
 foeNoa:{id:'noa',points:[31,0,8,24,0,3],nature:[100,90,110,100,100,100],item:'specs',moves:['えきたいそうさ','ハイドロポンプ','ムーンフォース','アクアジェット']},
 anan:{id:'anan',points:[31,0,32,0,3,0],nature:[100,90,110,100,100,100],item:'blackSludge',moves:['イカサマ','なまける','ヘドロウェーブ','まもる']}
};
const built=new Map();
for(const [key,c] of Object.entries(specs)){
 const src=roster.find(x=>x.id===c.id),learn=expandLearnset(src,src.moves);
 const moves=c.moves.map(name=>{const m=learn.find(z=>z.name===name);if(!m)throw Error('Move unavailable '+key+' '+name);return m});
 built.set(key,{...src,...c,moves});
}
const userKeys=['margo','noa','nano'];
const oppSets=[
 {name:'H/S/N',keys:['hiro','sherry','foeNano'],weight:20,leads:['hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','hiro','foeNano','foeNano','foeNano']},
 {name:'H/S/C',keys:['hiro','sherry','coco'],weight:11,leads:['hiro']},
 {name:'H/S/O',keys:['hiro','sherry','foeNoa'],weight:10,leads:['hiro']},
 {name:'H/N/C',keys:['hiro','foeNano','coco'],weight:3,leads:['hiro','hiro','foeNano']},
 {name:'H/N/O',keys:['hiro','foeNano','foeNoa'],weight:2,leads:['hiro','foeNano']},
 {name:'H/S/A',keys:['hiro','sherry','anan'],weight:1,leads:['hiro']},
];

function builtParty(keys){const o=keys.map(k=>built.get(k));return {ids:o.map(x=>x.id),builds:Object.fromEntries(o.map(x=>[x.id,x]))};}
function draw(p,rng){let t=rng();for(let i=0;i<p.length;i++){t-=p[i];if(t<=0)return i;}return p.length-1;}
function play(own,opp,seed,flip=false,maxTurns=35){
 const rng=seededRandom(seed),u=builtParty(own),v=builtParty(opp);
 let s=startSequence(flip?v.ids:u.ids,flip?u.ids:v.ids,null,{playerBuilds:flip?v.builds:u.builds,cpuBuilds:flip?u.builds:v.builds}).at(-1).state;
 let t=0;
 for(;t<maxTurns&&s.winner===null;t++){
  const q=search(s,{depth:1,samples:1,rolloutTurns:0,iterations:24,rng});
  if(!q.row.length||!q.col.length)break;
  const next=transition(s,q.actions[0][draw(q.row,rng)],q.actions[1][draw(q.col,rng)],rng);
  if(next===s)break;s=next;
 }
 const us=flip?1:0;
 return {w:s.winner===us?1:(s.winner===null?0.5:0),turns:t};
}
const originalMove=built.get('margo').moves[3];
const bark=expandLearnset(roster.find(c=>c.id==='margo'),roster.find(c=>c.id==='margo').moves).find(m=>m.name==='バークアウト');
if(!bark||!bark.soundMove)throw Error('Bark not legal sound move');
for(const variant of ['trickroom','barkout']){
 built.get('margo').moves[3]=variant==='barkout'?bark:originalMove;
for(const lead of userKeys){
 const own=[lead,...userKeys.filter(x=>x!==lead)];
 for(const row of oppSets.slice(0,3)){
  for(const enemyLead of row.leads.filter((x,i,a)=>a.indexOf(x)===i)){
   const foe=[enemyLead,...row.keys.filter(x=>x!==enemyLead)];
   let w=0,l=0,d=0,time=0;
   for(let k=1;k<=7;k++)for(const flip of [false,true]){
    const r=play(own,foe,k*10949+771,flip);
    if(r.w===1)w++;else if(r.w===0)l++;else d++;
    time+=r.turns;
   }
   console.log('SEARCH '+JSON.stringify({variant,lead,against:row.name,enemyLead,w,l,d,avgTurns:Math.round(time/14)}));
  }
 }
}

}
