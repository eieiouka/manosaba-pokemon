// Robustness study: current legal game mechanics, archived yorkiey build,
 // varied opponent selections/leads and explicit counterplay. Research-only.
import {roster, effectiveness} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence,makeTeam,damage,rankedStat,isTrapped} from '../src/battle.js';
import {quickAction,legalActions,transition,seededRandom} from '../src/ai.js';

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
const stat=(a,i)=>rankedStat(a,i);
const field={gravity:0,trickRoom:0,psychicTerrain:0,teams:[[],[]],active:[0,0]};
for(const uk of userKeys){
 const a=makeTeam([built.get(uk).id],{[built.get(uk).id]:built.get(uk)})[0];
 console.log('STATS '+JSON.stringify({side:'ours',who:uk,id:a.id,hp:a.hp,att:stat(a,1),def:stat(a,2),spA:stat(a,3),spD:stat(a,4),spe:stat(a,5)}));
 for(const fk of ['hiro','sherry','foeNano','coco','foeNoa','anan']){
  const b=makeTeam([built.get(fk).id],{[built.get(fk).id]:built.get(fk)})[0];
  const vals=a.moves.filter(m=>m.category!=='status').map(m=>({
   name:m.name,type:m.type,eff:effectiveness(m.type,b.types),
   min:damage(a,b,m,85,false,stat(a,5)<stat(b,5),field),
   max:damage(a,b,m,100,false,stat(a,5)<stat(b,5),field),
   targetHP:b.hp,priority:m.priority??0
  }));
  const threats=b.moves.filter(m=>m.category!=='status').map(m=>({
   name:m.name,min:damage(b,a,m,85,false,stat(b,5)<stat(a,5),field),
   max:damage(b,a,m,100,false,stat(b,5)<stat(a,5),field),
   priority:m.priority??0
  }));
  console.log('FACE '+JSON.stringify({ours:uk,foe:fk,oursSpe:stat(a,5),foeSpe:stat(b,5),ourMoves:vals,oppThreats:threats}));
 }
}
function build(keys){
 const c=keys.map(k=>built.get(k)),ids=c.map(z=>z.id);
 return {ids,builds:Object.fromEntries(c.map(z=>[z.id,z]))};
}
const select=(lead,ids)=>[lead,...ids.filter(k=>k!==lead)];
const ownOptions=userKeys.map(k=>select(k,userKeys));
const allFoeOptions=oppSets.flatMap(row=>row.leads.map(k=>({
 name:row.name,weight:row.weight/row.leads.length,keys:select(k,row.keys)
})));
function current(s,side){return s.teams[side][s.active[side]];}
function actionName(s,side,a){if(!a)return'-';const c=current(s,side);return a.kind==='switch'?'switch:'+s.teams[side][a.index]?.id:c.moves[a.index]?.name}
function choice(s,side,rule){
 let a=quickAction(s,side),us=current(s,side),them=current(s,1-side),other=s.teams[side];
 const actions=legalActions(s,side),sw=id=>actions.find(x=>x.kind==='switch'&&other[x.index].id===id);
 const mv=name=>actions.find(x=>x.kind==='move'&&us.moves[x.index]?.name===name);
 if(rule==='base')return a;
 if(rule==='ourSmart2'){
  if(us.id==='margo'&&them.id==='hiro'){const z=sw('noa');if(z)return z;}
  if(us.id==='noa'&&them.id==='nanoka'){const z=sw('margo');if(z&&other[z.index].hp>120)return z;}
  if(us.id==='margo'&&them.id==='noa'){const z=sw('nanoka');if(z&&other[z.index].hp>90)return z;}
  if(us.id==='noa'&&them.id==='noa'){const z=sw('nanoka');if(z&&other[z.index].hp>90)return z;}
  if(us.id==='nanoka'&&them.id==='sherry'){const z=sw('noa');if(z&&other[z.index].hp>110)return z;}
 }
 if(rule==='ourSmart'||rule==='ourSmart2'){
  if(us.id==='noa'&&them.id==='coco'){const z=sw('nanoka');if(z)return z;}
  if(us.id==='margo'&&them.id==='sherry'){const z=sw('noa');if(z)return z;}
  if(us.id==='nanoka'&&them.id==='hiro'){const z=sw('noa');if(z)return z;}
  if(us.id==='nanoka'&&them.id==='coco'){const z=mv('かげぬい');if(z)return z;}
  if(us.id==='noa'&&them.id==='sherry'){const z=mv('ムーンフォース');if(z)return z;}
  if(us.id==='margo'&&them.id==='coco'&&them.subHp===0){const z=mv('イカサマ');if(z)return z;}
 }
 if(rule==='oppCoco'){
  if(us.id!=='coco'&&them.id==='noa'){const z=sw('coco');if(z)return z;}
  if(us.id==='coco'&&them.id==='noa'){const z=mv('がむしゃら');if(z)return z;}
  if(us.id==='coco'&&them.id==='nanoka'){const z=mv('イカサマ');if(z)return z;}
  if(us.id==='sherry'&&them.id==='margo'){const z=mv('じゃれつく');if(z)return z;}
  if(us.id==='hiro'&&them.id==='nanoka'){const z=mv('ひかきぼう');if(z)return z;}
  if(us.id==='noa'&&them.id==='margo'){const z=mv('ムーンフォース');if(z)return z;}
 }
 return a;
}
function run(own,foe,seed,flip,scenario){
 const a=build(own),b=build(foe);let s=startSequence(
  flip?b.ids:a.ids,flip?a.ids:b.ids,null,
  {playerBuilds:flip?b.builds:a.builds,cpuBuilds:flip?a.builds:b.builds,pvp:false}
 ).at(-1).state;
 const rng=seededRandom(seed),usSide=flip?1:0,oppSide=1-usSide;
 let turns=0,actionsTrace=[];
 for(;turns<40&&s.winner===null;turns++){
  let ours=choice(s,usSide,scenario==='base'?'base':scenario.startsWith('adaptive')?'ourSmart2':'ourSmart');
  let opposing=choice(s,oppSide,['counter','adaptiveCounter'].includes(scenario)?'oppCoco':'base');
  if(!ours||!opposing)break;
  const x=usSide===0?ours:opposing,y=usSide===0?opposing:ours;
  if(actionsTrace.length<6)actionsTrace.push({turn:s.turn,own:current(s,usSide).id,enemy:current(s,oppSide).id,usMove:actionName(s,usSide,ours),foeMove:actionName(s,oppSide,opposing)});
  const t=transition(s,x,y,rng);
  if(t===s)break;s=t;
 }
 return {won:s.winner===usSide?1:(s.winner===null?0.5:0),turns,trace:actionsTrace,remaining:s.teams.map(t=>t.map(c=>[c.id,c.hp,c.maxHp]))};
}
for(const scenario of ['base','smart','counter','adaptive','adaptiveCounter']){
 const totals=[];
 for(const own of ownOptions){
  for(const row of allFoeOptions){
   let w=0,l=0,d=0,tw=0,firstLoss=null;
   for(let seed=1;seed<=16;seed++)for(const flip of [false,true]){
    const z=run(own,row.keys,Math.imul(seed,2179)+61,flip,scenario);
    if(z.won===1)w++;else if(z.won===0)l++;else d++;
    tw+=z.turns;
    if(!firstLoss&&z.won===0)firstLoss={seed,flip,trace:z.trace,remaining:z.remaining};
   }
   totals.push({scenario,ourLead:own[0],match:row.name,foeLead:row.keys[0],weight:row.weight,w,l,d,turns:Math.round(tw/32),firstLoss});
  }
 }
 console.log('MATCHUPS '+JSON.stringify(totals.map(({firstLoss,...rest})=>rest)));
 const byOwn=ownOptions.map(a=>{
  const rows=totals.filter(r=>r.ourLead===a[0]);
  return {lead:a[0],overallWeighted:Math.round(100*rows.reduce((s,r)=>s+r.weight*(r.w+.5*r.d)/32,0)/47*10)/10,
  groups:oppSets.map(o=>{const selected=rows.filter(r=>r.match===o.name);const n=selected.reduce((sum,r)=>sum+r.weight*(r.w+.5*r.d)/32,0);return {set:o.name,win:Math.round(100*n/o.weight)};})};
 });
 console.log('SUMMARY '+JSON.stringify({scenario,byOwn}));
 const losses=totals.filter(r=>r.firstLoss).map(r=>({lead:r.ourLead,foe:r.match+' '+r.foeLead,example:r.firstLoss})).slice(0,15);
 console.log('LOSSES '+JSON.stringify({scenario,examples:losses}));
}
