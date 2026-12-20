import {roster,items,selfThawMoves} from './data.js';
import {expandLearnset} from './expanded-moves.js';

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
const fakeOut=extra('ねこだまし','normal','physical',40,100,10,'優先度+3。場に出た最初のターンだけ成功し、命中すると相手をひるませる。',{priority:3,fakeOut:true,flinchChance:100});
const additions={
 hiro:[extra('げきりん','dragon','physical',120,100,10,'2～3ターン連続で攻撃する。その間は技変更や交代ができず、攻撃終了後に混乱する。',{rampage:true})],
 coco:[existing('なまける'),fakeOut,extra('せんりがん','psychic','status',0,100,10,'優先度+4。そのターン、相手の技から身を守り、相手の持ち物を確認する。まもると連続して使うと成功率が下がる。',{protect:true,priority:4,revealItem:true,contact:false}),extra('つじぎり','dark','physical',70,100,15,'急所に当たりやすい。',{critStage:1}),extra('アクロバット','flying','physical',55,100,15,'持ち物を持っていないと威力が2倍になる。',{acrobatics:true})],
 ema:[extra('ムーンフォース','fairy','special',95,100,15,'30%の確率で相手の特攻を1段階下げる。',{lowerSpAChance:30})],
 hanna:[existing('とんぼがえり')],
 margo:[extra('サイコフィールド','psychic','status',0,100,10,'5ターンの間、地面にいる魔法少女への先制技を防ぎ、地面にいる魔法少女のエスパー技の威力を1.3倍にする。',{psychicTerrain:true}),extra('ミストフィールド','fairy','status',0,100,10,'5ターンの間、地面にいる魔法少女は新たな状態異常・混乱にならず、受けるドラゴン技の威力が半分になる。',{mistyTerrain:true}),extra('かげうち','ghost','physical',40,100,30,'優先度+1で先に攻撃する。',{priority:1}),extra('ふいうち','dark','physical',70,100,5,'優先度+1。相手が攻撃技を選んだときだけ成功する。',{priority:1,sucker:true}),extra('ステルスロック','rock','status',0,100,20,'相手の場に岩を設置する。交代で出た相手にいわタイプ相性に応じたダメージを与える。',{stealthRock:true}),extra('マジックルーム','psychic','status',0,100,10,'5ターンの間、双方の持ち物の効果がなくなる。再使用すると解除される。',{magicRoom:true}),extra('おきみやげ','dark','status',0,100,10,'自分がひんしになり、相手の攻撃と特攻を2段階ずつ下げる。',{memento:true}),extra('ほろびのうた','normal','status',0,100,5,'場にいる双方は3ターン後にひんしになる。交代すると解除される。',{soundMove:true,perishSong:true}),extra('リフレクター','psychic','status',0,100,20,'5ターンの間、味方が受ける物理技のダメージを半減する。',{reflect:true}),extra('ひかりのかべ','psychic','status',0,100,30,'5ターンの間、味方が受ける特殊技のダメージを半減する。',{lightScreen:true})],
 miria:[extra('ちからをすいとる','grass','status',0,100,10,'相手の攻撃実数値に応じてHPを回復し、相手の攻撃を1段階下げる。',{strengthSap:true})],
 arisa:[fakeOut,existing('インファイト'),extra('フレアドライブ','fire','physical',120,100,15,'与えたダメージの1/3の反動を受ける。10%の確率で相手をやけどにする。',{recoil:1/3,burnChance:10})],
};
const requestedGrants=[
 [c=>c.id==='ema',coreMoveOptions.nanoka.find(m=>m.knockOff)],
 [c=>c.id==='ema',existing('あさのひかり')],
 [c=>c.id==='ema',extra('でんじは','electric','status',0,90,20,'相手をまひ状態にする。じめん・でんきタイプには無効。',{paralyze:true})],
 [c=>['ema','nanoka'].includes(c.id),extra('かげぶんしん','normal','status',0,100,15,'自分の回避率を1段階上げる。',{evasionBoost:1})],
 [c=>c.id==='nanoka',extra('くさわけ','grass','physical',50,100,20,'命中すると自分の素早さを1段階上げる。',{selfSpeedUp:true})],
 [c=>c.id==='ema',extra('こうそくいどう','psychic','status',0,100,30,'自分の素早さを2段階上げる。',{agility:true})],
 [c=>c.id==='ema',extra('あまえる','fairy','status',0,100,20,'相手の攻撃を2段階下げる。',{charm:true})],
 [c=>c.types.includes('psychic'),extra('トリック','psychic','status',0,100,10,'自分と相手の持ち物を入れ替える。',{swapItems:true})],
 [c=>c.types.includes('dark')||['hiro','reia','anan'].includes(c.id),extra('すりかえ','dark','status',0,100,10,'自分と相手の持ち物を入れ替える。',{swapItems:true})],
 [c=>c.types.includes('dark')||['hiro','reia'].includes(c.id),extra('どろぼう','dark','physical',60,100,25,'自分が持ち物を持たないとき、相手の持ち物を奪う。',{stealItem:true})],
 [c=>['coco','arisa'].includes(c.id),extra('からをやぶる','normal','status',0,100,15,'防御・特防を1段階下げ、攻撃・特攻・素早さを2段階上げる。',{shellSmash:true})],
 [c=>c.id==='hiro',extra('ふいうち','dark','physical',70,100,5,'優先度+1。相手が攻撃技を選んだときだけ成功する。',{priority:1,sucker:true})],
 [c=>c.id==='margo',extra('ワイドフォース','psychic','special',80,100,10,'サイコフィールド中、地面にいる自分が使うと威力が1.5倍になる。',{expandingForce:true})],
 [c=>['margo','anan'].includes(c.id),extra('どくびし','poison','status',0,100,20,'相手の場に毒の針を設置。地面にいる相手は交代時にどく、2層でもうどくになる。',{toxicSpikes:true})],
 [c=>['sherry','hiro','nanoka','reia'].includes(c.id),extra('まきびし','ground','status',0,100,20,'相手の場に針を最大3層設置。地面にいる相手に交代時ダメージ。',{spikes:true})],
 [c=>c.id==='reia',additions.margo.find(m=>m.stealthRock)],
 [c=>['ema','margo'].includes(c.id),extra('アンコール','normal','status',0,100,5,'相手が最後に使った技を3ターン固定する。',{encore:true})],
 [c=>c.id==='hanna',extra('しびれごな','grass','status',0,75,30,'相手をまひさせる。くさ・でんきタイプには無効。',{paralyze:true,powder:true})],
 [c=>c.id==='hanna',extra('つららおとし','ice','physical',85,90,10,'30%の確率で相手をひるませる。非接触技。',{flinchChance:30,contact:false})],
 [c=>c.id==='arisa',extra('ビルドアップ','fighting','status',0,100,20,'自分の攻撃と防御を1段階ずつ上げる。',{bulkUp:true})],
 [c=>c.id==='coco',extra('エレキフィールド','electric','status',0,100,10,'5ターンの間、地面にいる魔法少女のでんき技の威力を1.3倍にし、新たに眠ることを防ぐ。',{electricTerrain:true})],
 [c=>c.id==='coco',extra('ほっぺすりすり','electric','physical',20,100,20,'命中すると相手をまひさせる。でんきタイプはまひしない。',{paralysisChance:100})],
 [c=>['hanna','coco','anan','noa'].includes(c.id),extra('じたばた','normal','physical',20,100,15,'自分の残りHPが少ないほど威力が上がる。威力20～200。',{flail:true})],
 [c=>c.id==='ema',extra('ソウルクラッシュ','fairy','physical',75,100,15,'相手の特攻を1段階下げる。',{lowerSpA:true})],
 [c=>c.id==='sherry',extra('からてわり','fighting','physical',75,100,15,'相手側のリフレクター・ひかりのかべを壊してから攻撃する。',{brickBreak:true})],
 [c=>c.id==='hanna',extra('ねばねばネット','bug','status',0,100,20,'相手の場に粘着質のネットを設置する。交代で出た地面にいる相手の素早さを1段階下げる。',{stickyWeb:true})],
 [c=>c.id==='margo',extra('いやなおと','normal','status',0,85,40,'相手の防御を2段階下げる。音技なので身代わりを貫通する。',{lowerDefense:2,soundMove:true})],
 [c=>c.id==='margo',extra('きんぞくおん','steel','status',0,85,40,'相手の特防を2段階下げる。音技なので身代わりを貫通する。',{lowerSpDefense:2,soundMove:true})],
 [c=>c.id==='nanoka',extra('ロックブラスト','rock','physical',25,90,10,'2～5回連続で攻撃する非接触技。いかさまダイスを持つと5回に固定される。',{multiHit:'rock',contact:false})],
 [c=>c.id==='nanoka',extra('タネマシンガン','grass','physical',25,100,30,'2～5回連続で攻撃する非接触技。いかさまダイスを持つと5回に固定される。',{multiHit:'rock',contact:false})],
 [c=>c.id==='anan',extra('むしのていこう','bug','special',50,100,20,'相手の特攻を1段階下げる。',{lowerSpA:true})],
 [c=>c.id==='anan',extra('ほえる','normal','status',0,100,20,'後攻になり、相手を控えとランダムに交代させる。まもる・身代わりを貫通する必中の音技。相手に控えがいないと失敗する。',{forceSwitch:true,soundMove:true,alwaysHit:true,priority:-6})],
 [c=>c.id==='miria',extra('スキルスワップ','psychic','status',0,100,10,'自分と相手の特性を入れ替える。必中で身代わりを貫通する。交代すると元の特性に戻る。',{skillSwap:true,alwaysHit:true})],
 [c=>c.id==='noa',extra('つぶらなひとみ','fairy','status',0,100,30,'優先度+1で相手の攻撃を1段階下げる。',{lowerAttack:1,priority:1})],
 [c=>c.id==='noa',extra('アクアリング','water','status',0,100,20,'毎ターン終了時に最大HPの1/16を回復する。通常の交代で解除される。',{aquaRing:true})],
 [c=>c.id==='noa',additions.margo.find(m=>m.memento)],
 [c=>c.id==='reia',extra('むねんのつるぎ','fire','physical',90,100,10,'与えたダメージの半分だけHPを回復する。',{drain:.5})],
 [c=>c.id==='arisa',extra('やけっぱち','fire','physical',75,100,10,'前のターンに技が失敗していると威力が2倍になる。',{failurePower:true})],
 [c=>c.id==='arisa',extra('じだんだ','ground','physical',75,100,10,'前のターンに技が失敗していると威力が2倍になる。',{failurePower:true})],
 [c=>c.id==='coco',extra('いちゃもん','dark','status',0,100,15,'相手が同じ技を続けて使えなくなる。身代わりを貫通し、相手が交代すると解除される。',{torment:true})],
];
export function learnableMoves(character){
 const pool=expandLearnset(character,[...new Map([...character.moves,...common.map(existing),...(additions[character.id]??[]),...(coreMoveOptions[character.id]??[])].filter(m=>m&&m.name!=='くろいきり'&&m.name!=='黒い霧'&&!m.haze).map(m=>[m.name,m])).values()]);
 // Explicit terrain grants do not replace any existing move in the curated or capped pools.
 const grants=additions.margo.filter(m=>m.psychicTerrain&&(character.types.includes('psychic')||character.id==='meruru')||m.mistyTerrain&&['margo','noa','ema','meruru'].includes(character.id));
 for(const m of grants)if(!pool.some(x=>x.name===m.name))pool.push(m);
 for(const [eligible,m] of requestedGrants)if(eligible(character)){
  const i=pool.findIndex(x=>x.name===m.name);
  if(i<0)pool.push(m);else pool[i]={...pool[i],...m};
 }
 // Apply character-specific move retirements after expansion and grants, without filling the freed slots.
 return pool.filter(m=>!(['reia','ema'].includes(character.id)&&(m.name==='ちょうはつ'||m.taunt))&&!(character.id==='reia'&&(['からをやぶる','かなしばり'].includes(m.name)||m.shellSmash||m.disable))&&!(character.id==='ema'&&(['アンコール','あくび','でんじは'].includes(m.name)||m.encore||m.yawn))).map(m=>selfThawMoves.has(m.name)?{...m,description:(m.description??'')+' 自分がこおり状態でも使用でき、氷を解かす。'}:m);
}
export function abilityOptions(character){
 const choices=[{name:character.ability,description:character.abilityDescription}];
 const extraAbilities={
  miria:[{name:'おじさんのかご',description:'HPが半分以上の時、相手の攻撃技でHPが半分を下回る場合、対戦中1回だけHP半分で耐える。連続技はそこで止まり、追加効果は通常どおり受ける。'}],
  coco:[{name:'エレキメーカー',description:'場に出るとエレキフィールドを5ターン展開する。地面にいる魔法少女のでんき技を1.3倍にし、新たに眠ることを防ぐ。'},{name:'サイコメイカー',description:'場に出るとサイコフィールドを5ターン展開する。地面にいる魔法少女への先制技を防ぎ、エスパー技の威力を1.3倍にする。'}],
  reia:[{name:'じしんかじょう',description:'自分の攻撃技で相手を倒すたびに、攻撃が1段階上がる。'}],
  ema:[{name:'ミストメーカー',description:'場に出るとミストフィールドを5ターン展開する。'}],
  hanna:[{name:'グラスメーカー',description:'場に出るとグラスフィールドを5ターン展開する。地面にいる魔法少女のくさ技を1.3倍にし、毎ターンHPを1/16回復させる。'}]
 };
 return [...choices,...(extraAbilities[character.id]??[])];
}
export function itemOptions(){
 return [{id:null,name:'持ち物なし',description:'持ち物を持っていません。'},...Object.entries(items).map(([id,item])=>({id,...item}))];
}
export function normalizeLoadout(character,custom){
 const pool=learnableMoves(character),allowed=new Set(pool.map(m=>m.name));
 // Saved move names are stable identifiers, not positions in the learnset.
 // Never replace an entire set because one move has disappeared.
 // Only these historical explicit renames have compatibility aliases.
 const rename=n=>n==='こんじょうアタック'?'からげんき':
  character.id==='anan'&&n==='つきのひかり'?'なまける':
  character.id==='nanoka'&&n==='シャドークロー'?'かげぬい':n;
 const saved=Array.isArray(custom?.moves)?custom.moves:
  custom?.moves!==undefined?[]:character.moves.map(m=>m.name);
 const seen=new Set();
 const moves=Array.from({length:4},(_,index)=>{
  const raw=saved[index];
  // Preserve any currently legal name, even if it was previously retired.
  const name=allowed.has(raw)?raw:rename(raw);
  if(typeof name!=='string'||!allowed.has(name)||seen.has(name))return null;
  seen.add(name);return name;
 });
 const ability=abilityOptions(character).find(a=>a.name===custom?.ability)?.name??character.ability;
 const item=Object.hasOwn(items,custom?.item)?custom.item:null;
 return {ability,moves,item};
}
// Preserve each original move slot; only retired names become empty.
export function removeRetiredMoves(party){
 if(!party||Array.isArray(party)||!Array.isArray(party.ids))return {party,removed:[]};
 const removed=[],loadouts={...party.loadouts},updateRemovedSlots={...party.updateRemovedSlots};
 for(const id of party.ids){
  const c=roster.find(x=>x.id===id),l=loadouts[id];
  if(!c||!Array.isArray(l?.moves))continue;
  const moves=[...l.moves],slots=new Set(Array.isArray(updateRemovedSlots[id])?updateRemovedSlots[id].filter(i=>Number.isInteger(i)&&i>=0&&i<4&&moves[i]===null):[]);
  for(let i=0;i<Math.min(4,moves.length);i++){
   const name=moves[i];
   if(typeof name==='string'&&name.length&&normalizeLoadout(c,{moves:[name]}).moves[0]===null){
    removed.push({id,character:c.name,move:name,slot:i});moves[i]=null;slots.add(i);
   }
  }
  if(slots.size)updateRemovedSlots[id]=[...slots];else delete updateRemovedSlots[id];
  loadouts[id]={...l,moves};
 }
 return {party:removed.length?{...party,loadouts,updateRemovedSlots}:party,removed};
}
export function isUpdateRemovedSlot(party,id,index){
 const slots=party?.updateRemovedSlots?.[id];
 return Array.isArray(slots)&&slots.includes(index);
}
// Detect retired characters, moves and items before normalization erases them.
// Empty slots and historical aliases are not update errors.
export function hasUnavailableSelection(party){
 const ids=Array.isArray(party)?party:party?.ids;
 if(!Array.isArray(ids))return false;
 return ids.some(id=>{
  const c=roster.find(x=>x.id===id);
  if(!c)return typeof id==='string';
  const loadout=party?.loadouts?.[id];
  if(!loadout)return false;
  return typeof loadout.item==='string'&&!Object.hasOwn(items,loadout.item)||
   (Array.isArray(loadout.moves)&&loadout.moves.some(name=>typeof name==='string'&&name.length>0&&normalizeLoadout(c,{moves:[name]}).moves[0]===null));
 });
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


