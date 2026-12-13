import {roster, effectiveness} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {makeTeam,startSequence,resolveSequence,damage,rankedStat} from '../src/battle.js';
const cfg={
 noa:{id:'noa',points:[32,0,20,0,0,14],nature:[100,90,110,100,100,100],item:'leftovers',moves:['ムーンフォース','ねっとう','あくび','クイックターン']},
 nanoka:{id:'nanoka',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],item:'dice',moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 margo:{id:'margo',points:[32,0,32,2,0,0],nature:[100,90,110,100,100,100],item:'terrain',moves:['イカサマ','ムーンフォース','すてゼリフ','トリックルーム']},
 arisa:{id:'arisa',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],item:'toxicOrb',moves:['インファイト','すばやいはっか','はたきおとす','ちょうはつ']},
 coco:{id:'coco',points:[0,32,2,0,0,32],nature:[100,110,100,100,90,100],item:'leftovers',moves:['みがわり','がむしゃら','イカサマ','かげうち']}
};
const built=Object.fromEntries(Object.entries(cfg).map(([k,c])=>{
 const base=roster.find(z=>z.id===c.id),pool=expandLearnset(base,base.moves);
 const ms=c.moves.map(n=>{const m=pool.find(x=>x.name===n);if(!m)throw Error('No move '+c.id+' '+n);return m});
 return [k,{...base,...c,moves:ms}];
}));
const names=['noa','nanoka','margo','arisa','coco'];
const team=makeTeam(names,Object.fromEntries(names.map(k=>[k,built[k]])));
for(const a of team){console.log('STAT '+JSON.stringify({name:a.id,hp:a.hp,def:a.stats[2],speed:rankedStat(a,5)}))}
const field=(psychicTerrain=0)=>({teams:[team.slice(0,4),[team[4]]],active:[0,0],psychicTerrain,gravity:0,trickRoom:0});
for(const k of names.slice(0,4)){
 const a=team.find(c=>c.id===k),d=team.find(c=>c.id==='coco');
 const moveRows=a.moves.map(m=>({move:m.name,type:m.type,eff:effectiveness(m.type,d.types),damage:damage(a,d,m,100,false,false,field())}));
 console.log('HIT '+JSON.stringify({id:a.id,moves:moveRows}));
}
for(const terrain of [0,6]){
 for(const switchId of ['nanoka','margo','arisa']){
  for(const foeMove of ['みがわり','がむしゃら','イカサマ','かげうち']){
   const own=['noa',switchId,...['nanoka','margo','arisa'].filter(x=>x!==switchId).slice(0,1)];
   const ownBuilt=Object.fromEntries(own.map(k=>[k,built[k]]));
   const foe=['coco','arisa','margo'],foeBuilt=Object.fromEntries(foe.map(k=>[k,built[k]]));
   let s=startSequence(own,foe,null,{playerBuilds:ownBuilt,cpuBuilds:foeBuilt,pvp:true}).at(-1).state;
   s.psychicTerrain=terrain;
   const i=s.teams[1][0].moves.findIndex(x=>x.name===foeMove);
   const n=resolveSequence(s,{kind:'switch',index:1},()=>.51,{opponentAction:{kind:'move',index:i},pvp:true});
   if(!n.length){console.log('INVALID '+JSON.stringify({switchId,foeMove}));continue}
   const t=n.at(-1).state;
   console.log('SWAP '+JSON.stringify({terrain,into:switchId,foeMove,newHP:t.teams[0][1].hp,newMax:t.teams[0][1].maxHp,cocoHP:t.teams[1][0].hp,subCoco:t.teams[1][0].subHp,psy:t.psychicTerrain,logs:t.logs.slice(-6)}));
  }
 }
}
