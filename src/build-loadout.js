import {roster,items,types} from './data.js';
import {coreMoveOptions} from './cpu-core.js';

// 構築用の候補。現行の固定対戦とは分離して管理する。
const existing=name=>roster.flatMap(c=>c.moves).find(m=>m.name===name);
const extra=(name,type,category,power,accuracy,pp,description,other={})=>({name,type,category,power,accuracy,pp:Math.floor(pp*8/5),description,contact:category==='physical',...other});
// 第9世代の汎用TMと、旧世代の汎用技でチャンピオンズにもあるもの。
const common=[
 extra('たいあたり','normal','physical',40,100,35,'相手に体当たりして攻撃する。'),
 existing('まもる'),existing('みがわり'),existing('ねむる'),
 extra('ねごと','normal','status',0,100,10,'眠っている間だけ使える。自分が覚えている他の技からランダムに1つを出す。',{sleepTalk:true}),
 extra('こらえる','normal','status',0,100,10,'そのターン、ひんしになる攻撃を受けてもHPが1残る。まもるなどと連続で成功すると、次の成功率が1/3になる。',{endure:true,priority:4}),
 extra('からげんき','normal','physical',70,100,20,'自分がどく・もうどく・まひ・やけどなら威力が2倍になる。やけどによる物理ダメージ半減を無視する。',{facade:true}),
 extra('いびき','normal','special',50,100,15,'眠っている間だけ使える音技。30%の確率で相手をひるませる。',{snore:true,soundMove:true,flinchChance:30}),
 extra('りんしょう','normal','special',60,100,15,'音技なので身代わりを貫通する。ダブルバトルでは同じターンに味方が使うと連携して威力が上がる。',{round:true,soundMove:true})
];
const additions={
 ema:[extra('ムーンフォース','fairy','special',95,100,15,'30%の確率で相手の特攻を1段階下げる。',{lowerSpAChance:30})],
 hanna:[existing('とんぼがえり')],
 margo:[extra('ほろびのうた','normal','status',0,100,5,'場にいる双方は3ターン後にひんしになる。交代すると解除される。',{soundMove:true,perishSong:true}),extra('リフレクター','psychic','status',0,100,20,'5ターンの間、味方が受ける物理技のダメージを半減する。',{reflect:true}),extra('ひかりのかべ','psychic','status',0,100,30,'5ターンの間、味方が受ける特殊技のダメージを半減する。',{lightScreen:true})],
 miria:[extra('ちからをすいとる','grass','status',0,100,10,'相手の攻撃実数値に応じてHPを回復し、相手の攻撃を1段階下げる。',{strengthSap:true})],
 arisa:[existing('インファイト'),extra('フレアドライブ','fire','physical',120,100,15,'与えたダメージの1/3の反動を受ける。10%の確率で相手をやけどにする。',{recoil:1/3,burnChance:10})],
};
const moveTypeOrder=Object.keys(types);
const moveTypeRank=type=>{const i=moveTypeOrder.indexOf(type);return i<0?moveTypeOrder.length:i};
export function learnableMoves(character){
 return [...new Map([...character.moves,...common,...(additions[character.id]??[]),...(coreMoveOptions[character.id]??[])].filter(m=>m&&m.name!=='くろいきり'&&m.name!=='黒い霧'&&!m.haze).map(m=>[m.name,m])).values()].sort((a,b)=>moveTypeRank(a.type)-moveTypeRank(b.type));
}
export function abilityOptions(character){
 return [{name:character.ability,description:character.abilityDescription}];
}
export function itemOptions(){
 return [{id:null,name:'持ち物なし',description:'持ち物を持っていません。'},...Object.entries(items).map(([id,item])=>({id,...item}))];
}
const itemCategories=[
 {title:'木の実',ids:['chesto','sitrus']},
 {title:'半減木の実',ids:[]},
 {title:'こだわり系',ids:['scarf','specs','band']},
 {title:'技威力UP系',ids:['neverMeltIce','orb']},
 {title:'耐久・回復系',ids:['sash','leftovers','blackSludge','vest']},
 {title:'フィールド系',ids:['terrain','psychicSeed']},
 {title:'その他',ids:['dice','helmet']}
];
export function groupedItemOptions(){
 const groups=[{title:null,options:[]},...itemCategories.map(({title})=>({title,options:[]}))];
 for(const item of itemOptions()){
  if(item.id===null){groups[0].options.push(item);continue}
  const category=itemCategories.find(c=>c.title===item.category||c.ids.includes(item.id));
  groups.find(g=>g.title===(category?.title??'その他')).options.push(item);
 }
 return groups.filter(g=>g.options.length);
}
export function normalizeLoadout(character,custom){
 const pool=learnableMoves(character);let names=custom?.moves;
 if(Array.isArray(names))names=names.map(n=>n==='くろいきり'||n==='黒い霧'?null:n);
 if(character.id==='meruru'&&Array.isArray(names)&&names.includes('ぜったいれいど')){const replacement=['ふぶき','まもる','みがわり','ねむる','たいあたり'].find(n=>!names.includes(n)&&pool.some(m=>m.name===n));names=names.map(n=>n==='ぜったいれいど'?replacement??null:n);}
 if(character.id==='reia'&&Array.isArray(names))names=names.map(n=>n==='アンコール'?null:n);
 if(Array.isArray(names))names=names.map(n=>character.id==='anan'&&n==='つきのひかり'&&pool.some(m=>m.name==='なまける')?'なまける':character.id==='nanoka'&&n==='シャドークロー'&&pool.some(m=>m.name==='かげぬい')?'かげぬい':n);
 const ability=abilityOptions(character).find(a=>a.name===custom?.ability)?.name??character.ability;
 const learned=Array.isArray(names)?names.filter(n=>n!==null):[];
 const moves=Array.isArray(names)&&names.length===4&&learned.length>0&&new Set(learned).size===learned.length&&learned.every(n=>pool.some(m=>m.name===n))?names:['たいあたり',null,null,null];
 const item=Object.hasOwn(items,custom?.item)?custom.item:null;
 return {ability,moves:[...moves],item};
}
// The first holder in the team keeps an item; subsequent duplicate holders are cleared.
export function normalizeTeamLoadouts(ids,custom={}){
 const seen=new Set();
 return Object.fromEntries(ids.map(id=>{
  const loadout=normalizeLoadout(roster.find(c=>c.id===id),custom[id]);
  if(loadout.item!==null){if(seen.has(loadout.item))loadout.item=null;else seen.add(loadout.item)}
  return [id,loadout];
 }));
}
export function heldItemOwners(ids,loadouts,excludeId){
 const owners=new Map();
 for(const id of ids){if(id===excludeId)continue;const c=roster.find(x=>x.id===id);const item=normalizeLoadout(c,loadouts[id]).item;if(item!==null)owners.set(item,c.short)}
 return owners;
}
export function configuredMoves(character,loadout){
 const pool=learnableMoves(character);
 return normalizeLoadout(character,loadout).moves.map(name=>name===null?null:pool.find(m=>m.name===name));
}
