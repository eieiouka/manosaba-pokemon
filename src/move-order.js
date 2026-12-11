// Pokémon Champions display order, also used by the official type chart:
// https://zukan.pokemon.co.jp/typeaisyouhyou/
export const moveTypeOrder=Object.freeze([
 'normal','grass','fire','water','electric','bug','flying','rock','poison',
 'ground','ice','fighting','psychic','ghost','dragon','dark','steel','fairy'
]);
const typeRank=new Map(moveTypeOrder.map((type,index)=>[type,index]));
const signatureMoves=new Set([
 'まじょごろし','ゴリラパンチ','かぜのやいば','しっとのまい','ひかきぼう',
 'げんわくのこえ','シルバーバレット','あやつりにんぎょう','いれかわり',
 'えきたいそうさ','きりさくレイピア','すばやいはっか','せんりがん','ひょうけつ'
]);

// In-game type-sort screenshots show physical before special, stronger
// attacks before weaker attacks within a category, and status moves last.
// The full tie-break order is not documented. Use a common Japanese-name
// order for ties, retaining the observed Light Screen / Agility ordering.
// https://gamewith.jp/pokemon-champions/546478
const categoryRank=new Map([['physical',0],['special',1],['status',2]]);
const names=new Intl.Collator('ja',{numeric:true,sensitivity:'base'});
const tieKey=m=>m.name==='ひかりのかべ'?'こうそくいどう0':m.name==='こうそくいどう'?'こうそくいどう1':m.name;

// Sort a display copy; learned slots and the shared learnset keep their order.
export function sortMoveOptions(moves){
 return [...moves].sort((a,b)=>{
  const aSignature=signatureMoves.has(a.name),bSignature=signatureMoves.has(b.name);
  if(aSignature!==bSignature)return aSignature?-1:1;
  if(aSignature)return 0;
  const typeDifference=(typeRank.get(a.type)??moveTypeOrder.length)-(typeRank.get(b.type)??moveTypeOrder.length);
  if(typeDifference)return typeDifference;
  const categoryDifference=(categoryRank.get(a.category)??3)-(categoryRank.get(b.category)??3);
  if(categoryDifference)return categoryDifference;
  const powerDifference=(b.power??0)-(a.power??0);
  return powerDifference||names.compare(tieKey(a),tieKey(b))||a.name.localeCompare(b.name,'ja');
 });
}
