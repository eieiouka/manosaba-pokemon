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
 'えきたいそうさ','きりさくレイピア','すばやいはっか','せんりがん'
]);

// Sort a display copy; learned slots and the shared learnset keep their order.
export function sortMoveOptions(moves){
 return [...moves].sort((a,b)=>{
  const aSignature=signatureMoves.has(a.name),bSignature=signatureMoves.has(b.name);
  if(aSignature!==bSignature)return aSignature?-1:1;
  if(aSignature)return 0;
  return (typeRank.get(a.type)??moveTypeOrder.length)-(typeRank.get(b.type)??moveTypeOrder.length);
 });
}
