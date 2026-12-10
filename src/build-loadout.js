import {roster,items} from './data.js';
import {expandLearnset,emaRemovedMoves,retiredMoves,sherryRemovedMoves,nanokaRemovedMoves,arisaRemovedMoves} from './expanded-moves.js';

// 人間とCPUの構築で同じ技データを参照する。
const existing=name=>roster.flatMap(c=>c.moves).find(m=>m.name===name);
const extra=(name,type,category,power,accuracy,pp,description,other={})=>({name,type,category,power,accuracy,pp:Math.floor(pp*8/5),description,contact:category==='physical',...other});
const move=(name,type,category,power,pp,extra={})=>({name,type,category,power,accuracy:100,pp:Math.floor(pp*8/5),contact:category==='physical',...extra});
export const coreMoveOptions={
 anan:[move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'})],
 noa:[move('クイックターン','water','physical',60,20,{pivot:true,description:'攻撃した後、控えの魔法少女と交代する。'}),move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'}),existing('まもる'),move('マジカルシャイン','fairy','special',80,10,{description:'フェアリータイプの特殊攻撃。'})],
 nanoka:[move('アイアンヘッド','steel','physical',80,15,{flinchChance:30,description:'30%の確率で相手をひるませる。'}),existing('インファイト'),move('バレットパンチ','steel','physical',40,30,{priority:1,description:'優先度+1で先に攻撃する。'}),move('ステルスロック','rock','status',0,20,{stealthRock:true,description:'相手の場に岩を設置する。交代で出た相手にいわタイプ相性に応じたダメージを与える。'}),move('はたきおとす','dark','physical',65,20,{knockOff:true,description:'相手の持ち物を落とす。持ち物があれば威力が1.5倍になる。'}),existing('とんぼがえり')]
};
const common=['まもる','みがわり','ねむる'];
const additions={
 ema:[extra('ムーンフォース','fairy','special',95,100,15,'30%の確率で相手の特攻を1段階下げる。',{lowerSpAChance:30})],
 hanna:[existing('とんぼがえり')],
 margo:[extra('ほろびのうた','normal','status',0,100,5,'場にいる双方は3ターン後にひんしになる。交代すると解除される。',{soundMove:true,perishSong:true}),extra('リフレクター','psychic','status',0,100,20,'5ターンの間、味方が受ける物理技のダメージを半減する。',{reflect:true}),extra('ひかりのかべ','psychic','status',0,100,30,'5ターンの間、味方が受ける特殊技のダメージを半減する。',{lightScreen:true})],
 miria:[extra('ちからをすいとる','grass','status',0,100,10,'相手の攻撃実数値に応じてHPを回復し、相手の攻撃を1段階下げる。',{strengthSap:true})],
 arisa:[existing('インファイト'),extra('フレアドライブ','fire','physical',120,100,15,'与えたダメージの1/3の反動を受ける。10%の確率で相手をやけどにする。',{recoil:1/3,burnChance:10})],
};
export function learnableMoves(character){
 return expandLearnset(character,[...new Map([...character.moves,...common.map(existing),...(additions[character.id]??[]),...(coreMoveOptions[character.id]??[])].filter(m=>m&&m.name!=='くろいきり'&&m.name!=='黒い霧'&&!m.haze).map(m=>[m.name,m])).values()]);
}
export function abilityOptions(character){
 return [{name:character.ability,description:character.abilityDescription}];
}
export function itemOptions(){
 return [{id:null,name:'持ち物なし',description:'持ち物を持っていません。'},...Object.entries(items).map(([id,item])=>({id,...item}))];
}
export function normalizeLoadout(character,custom){
 const pool=learnableMoves(character);let names=custom?.moves;
 if(Array.isArray(names))names=names.map(n=>n==='くろいきり'||n==='黒い霧'?null:n);
 if(character.id==='meruru'&&Array.isArray(names)&&names.includes('ぜったいれいど')){const replacement=['ふぶき','まもる','みがわり','ねむる','たいあたり'].find(n=>!names.includes(n)&&pool.some(m=>m.name===n));names=names.map(n=>n==='ぜったいれいど'?replacement??null:n);}
 if(character.id==='reia'&&Array.isArray(names)&&names.includes('アンコール')){const replacement=['たいあたり','まもる','みがわり','ねむる'].find(n=>!names.includes(n)&&pool.some(m=>m.name===n));names=names.map(n=>n==='アンコール'?replacement:n);}
 if(Array.isArray(names))names=names.map(n=>character.id==='anan'&&n==='つきのひかり'&&pool.some(m=>m.name==='なまける')?'なまける':character.id==='nanoka'&&n==='シャドークロー'&&pool.some(m=>m.name==='かげぬい')?'かげぬい':n);
 if(Array.isArray(names)){
  names=names.map(n=>n==='こんじょうアタック'?'からげんき':retiredMoves.has(n)?null:n);
  if(character.id==='ema')names=names.map(n=>emaRemovedMoves.has(n)?null:n);
  if(character.id==='sherry')names=names.map(n=>sherryRemovedMoves.has(n)?null:n);
  if(character.id==='nanoka')names=names.map(n=>nanokaRemovedMoves.has(n)?null:n);
  if(character.id==='arisa')names=names.map(n=>arisaRemovedMoves.has(n)?null:n);
  // Anan's new Bug type changes the automatically generated coverage list.
  // Keep the legal slots of any previously saved build.
  if(character.id==='anan'||character.id==='hiro')names=names.map(n=>n!==null&&!pool.some(m=>m.name===n)?null:n);
  // A legacy renamed slot may already coexist with the new move name.
  const seen=new Set();names=names.map(n=>{if(n===null)return null;if(seen.has(n))return null;seen.add(n);return n});
 }
 const ability=abilityOptions(character).find(a=>a.name===custom?.ability)?.name??character.ability;
 const chosen=Array.isArray(names)?names.filter(n=>n!==null):[];
 const moves=Array.isArray(names)&&names.length===4&&new Set(chosen).size===chosen.length&&names.every(n=>n===null||pool.some(m=>m.name===n))?names:character.moves.map(m=>m.name);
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
