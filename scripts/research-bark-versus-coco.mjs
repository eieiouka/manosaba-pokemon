import {roster} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence,resolveSequence,damage,rankedStat} from '../src/battle.js';
const config={
 margo:{id:'margo',item:'terrain',points:[32,0,32,2,0,0],nature:[100,90,110,100,100,100],moves:['イカサマ','ムーンフォース','すてゼリフ','バークアウト']},
 nanoka:{id:'nanoka',item:'dice',points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 noa:{id:'noa',item:'leftovers',points:[32,0,20,0,0,14],nature:[100,90,110,100,100,100],moves:['ムーンフォース','ねっとう','あくび','クイックターン']},
 coco:{id:'coco',item:'leftovers',points:[0,32,2,0,0,32],nature:[100,110,100,100,90,100],moves:['みがわり','がむしゃら','イカサマ','かげうち']},
 sherry:{id:'sherry',item:'helmet',points:[31,32,0,0,0,3],nature:[100,110,100,90,100,100],moves:['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']},
 hiro:{id:'hiro',item:'sash',points:[1,32,1,0,0,32],nature:[100,110,100,90,100,100],moves:['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']}
};
const builds={};
for(const [k,c] of Object.entries(config)){
 const species=roster.find(s=>s.id===c.id),pool=expandLearnset(species,species.moves);
 const moves=c.moves.map(name=>{const m=pool.find(m=>m.name===name);if(!m)throw Error('ILLEGAL '+k+' '+name);return m});
 builds[k]={...species,...c,moves};
 console.log('MOVESET '+JSON.stringify({id:k,moves:moves.map(m=>({name:m.name,type:m.type,sound:!!m.soundMove,category:m.category,accuracy:m.accuracy}))}));
}
const own={margo:builds.margo,nanoka:builds.nanoka,noa:builds.noa},foe={coco:builds.coco,sherry:builds.sherry,hiro:builds.hiro};
function match(a,b){
 return startSequence(a,b,null,{playerBuilds:own,cpuBuilds:foe,pvp:true}).at(-1).state;
}
function act(s,name){return s.teams[0][s.active[0]].moves.findIndex(x=>x.name===name)}
function opponent(s,name){return s.teams[1][s.active[1]].moves.findIndex(x=>x.name===name)}
function round(s,m,other){
 const r=resolveSequence(s,{kind:'move',index:act(s,m)},()=>.5,{opponentAction:{kind:'move',index:opponent(s,other)},pvp:true,exactActions:true});
 if(!r.length)throw Error('No step for '+m+'/'+other);
 const n=r.at(-1).state;
 console.log('ROUND '+JSON.stringify({m,other,us:{id:n.teams[0][n.active[0]].id,hp:n.teams[0][n.active[0]].hp},coco:{hp:n.teams[1][n.active[1]].hp,subHp:n.teams[1][n.active[1]].subHp,pp:n.teams[1][n.active[1]].pp},turn:n.turn,logs:n.logs.slice(-8)}));
 return n;
}
for(const strategy of ['みがわり','がむしゃら','イカサマ','かげうち']){
 let s=match(['margo','nanoka','noa'],['coco','sherry','hiro']);
 console.log('START '+JSON.stringify({strategy,terrain:s.psychicTerrain,speeds:[rankedStat(s.teams[0][0],5),rankedStat(s.teams[1][0],5)],cocoHp:s.teams[1][0].hp}));
 round(s,'バークアウト',strategy);
}
let s=match(['nanoka','margo','noa'],['coco','sherry','hiro']);
s.teams[1][0].hp=2;s.teams[1][0].subHp=1;
for(let i=0;i<4;i++){s=round(s,'かげぬい','みがわり');if(s.winner!==null)break}
