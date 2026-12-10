import {roster} from './data.js';

const base=id=>roster.find(c=>c.id===id);
const move=(name,type,category,power,pp,extra={})=>({name,type,category,power,accuracy:100,pp:Math.floor(pp*8/5),contact:category==='physical',...extra});
const existing=name=>roster.flatMap(c=>c.moves).find(m=>m.name===name);
export const cpuCoreIds=['sherry','hiro','noa'];
const cpuCoreRosterIds=['sherry','hiro','noa','nanoka','meruru','reia'];
// Use only the six publicly displayed species, never the player's actual
// three selections. Meruru is the priority matchup when both are present.
export function chooseCoreTeam(){return [...cpuCoreIds];}
// Alternate sets for this CPU core, leaving the standard builds available.
export const coreMoveOptions={
 anan:[move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'})],
 noa:[move('クイックターン','water','physical',60,20,{pivot:true,description:'攻撃した後、控えの魔法少女と交代する。'}),move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'}),existing('まもる'),move('マジカルシャイン','fairy','special',80,10,{description:'フェアリータイプの特殊攻撃。'})],
 nanoka:[move('アイアンヘッド','steel','physical',80,15,{flinchChance:30,description:'30%の確率で相手をひるませる。'}),existing('インファイト'),move('バレットパンチ','steel','physical',40,30,{priority:1,description:'優先度+1で先に攻撃する。'}),move('ステルスロック','rock','status',0,20,{stealthRock:true,description:'相手の場に岩を設置する。交代で出た相手にいわタイプ相性に応じたダメージを与える。'}),move('はたきおとす','dark','physical',65,20,{knockOff:true,description:'相手の持ち物を落とす。持ち物があれば威力が1.5倍になる。'}),existing('とんぼがえり')]
};
export const cpuCoreBuilds={
 coco:{points:[32,0,2,0,0,32],nature:[100,100,100,90,100,110],item:'leftovers'},
 anan:{points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],item:'helmet',moves:[base('anan').moves.find(m=>m.toxic),base('anan').moves.find(m=>m.yawn),base('anan').moves.find(m=>m.recover),base('anan').moves.find(m=>m.puppet)]},
 sherry:{points:[32,32,0,0,2,0],nature:[100,110,100,100,100,90],ivs:[31,31,31,31,31,0],item:'vest',moves:base('sherry').moves},
 hiro:{points:[32,32,0,0,2,0],nature:[100,110,100,90,100,100],item:'band',moves:base('hiro').moves},
 noa:{points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100],item:'specs',moves:[base('noa').moves.find(m=>m.liquidControl),base('noa').moves.find(m=>m.burnChance),coreMoveOptions.noa[3],coreMoveOptions.noa[0]]},
 nanoka:{points:[32,32,0,0,2,0],nature:[100,110,100,90,100,100],item:'dice',moves:[base('nanoka').moves.find(m=>m.multiHit==='silver'),coreMoveOptions.nanoka[1],move('しんそく','normal','physical',80,5,{priority:2,description:'優先度+2で先制攻撃する。'}),coreMoveOptions.nanoka[5]]}
};
export const isWallCoreTeam=team=>['anan','nanoka','noa'].every(id=>team.some(c=>c.id===id))&&team.some(c=>c.id==='nanoka'&&c.moves.some(m=>m.stealthRock));
export const isAntiCocoNanoka=c=>c?.id==='nanoka'&&c.item==='dice'&&c.moves.some(m=>m.multiHit==='silver')&&c.moves.some(m=>m.swordsDance);
function shuffle(list,rng){for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list;}
export function cpuCoreParty(rng=Math.random){
 const used=new Set();const ids=rng()<.4?cpuCoreRosterIds:shuffle(roster.map(c=>c.id),rng).slice(0,6);
 return shuffle(ids.map(id=>{const sets=cpuVariants(id), options=sets.filter(c=>!c.item||!used.has(c.item));const c=(rng()<.4&&options.includes(sets[0])?sets[0]:options[Math.floor(rng()*options.length)])??{...sets[0],item:null};if(c.item)used.add(c.item);return c;}),rng);
}
export function isCocoCoreTeam(team){
 const anan=team.some(c=>c.id==='anan'&&c.moves.some(m=>m.yawn)&&c.moves.some(m=>m.toxic)),noa=team.some(c=>c.id==='noa'&&c.moves.some(m=>m.yawn||m.liquidControl)&&c.moves.some(m=>m.pivot)),nanoka=team.some(c=>c.id==='nanoka'&&c.moves.some(m=>['しんそく','バレットパンチ'].includes(m.name)));
 return team.some(c=>c.id==='coco')&&(anan&&nanoka||noa&&(anan||nanoka));
}


// Alternative CPU sets. Keep original fixed core as one option, rather than
// modifying species defaults (used by older strategies and saved builds).
import {expandLearnset} from './expanded-moves.js';
export function cpuVariants(id){
 const c=base(id), baseline={...c,...cpuCoreBuilds[id]};
 const pool=expandLearnset(c,[...c.moves,...(coreMoveOptions[id]??[])]), byName=n=>pool.find(m=>m.name===n);
 const best=(cat,type,used)=>pool.filter(m=>m.category===cat&&(!type||m.type===type)&&!used.includes(m.name)&&!m.multiHit&&!m.sucker&&!m.storedPower&&!m.foulPlay&&!m.puppet&&!m.ignite).sort((a,b)=>b.power*b.accuracy*(b.selfDefenseDown?.9:1)-a.power*a.accuracy*(a.selfDefenseDown?.9:1))[0];
 const cat=c.base[1]>=c.base[3]?'physical':'special', atk=cat==='physical'?1:3;
 const build=(label,item,style,preferred=[])=>{
  let moves=[];const put=m=>{if(m&&moves.length<4&&!moves.some(x=>x.name===m.name)&&(item!=='vest'&&!['band','specs','scarf'].includes(item)||m.category!=='status'))moves.push(m)};
  preferred.forEach(n=>put(byName(n)));for(const type of c.types)put(best(cat,type,moves.map(m=>m.name)));
  while(moves.length<4){const m=best(cat,null,moves.map(m=>m.name));if(!m)break;put(m);}
  if(moves.length!==4)return null;
  const points=[0,0,0,0,0,0],nature=[100,100,100,100,100,100];points[atk]=32;points[style==='fast'?5:0]=32;points[style==='fast'?0:4]=2;nature[style==='fast'?5:atk]=110;nature[atk===1?3:1]=90;
  return {...c,moves,points,nature,item,variant:label};
 };
 const setup=cat==='physical'?'つるぎのまい':'めいそう';
 const special={sherry:['ゴリラパンチ','じゃれつく','マッハパンチ'],hiro:['ひかきぼう','インファイト','とんぼがえり'],noa:['えきたいそうさ','ねっとう','マジカルシャイン'],nanoka:['シルバーバレット','かげぬい','しんそく'],meruru:['フリーズドライ','れいとうビーム','こおりのつぶて'],reia:['きりさくレイピア','インファイト','つるぎのまい']};
 const signature=special[id]??c.moves.filter(m=>m.category!=='status').map(m=>m.name);
 return [{...baseline,variant:'基本型'},build('速攻型','scarf','fast',signature.filter(n=>byName(n)?.category!=='status')),build('火力型',cat==='physical'?'band':'specs','bulk',signature.filter(n=>byName(n)?.category!=='status')),build('積み型','sash','fast',[setup,...signature]),build('対面型','sitrus','bulk',[...signature,'まもる']),build('耐久型','leftovers','bulk',[...c.moves.filter(m=>m.recover||m.yawn||m.toxic||m.rest).map(m=>m.name).slice(0,2),'まもる',...signature])].filter(Boolean);
}
export function partyBuilds(party){return Object.fromEntries(party.map(c=>[c.id,c]));}
