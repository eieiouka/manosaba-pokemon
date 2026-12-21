import {roster} from './data.js';
import {isPartyReady,saveParty} from './build-storage.js';

const presetOrder=new Map([
 'nanoka','hiro','sherry','noa','hanna','arisa','reia','ema','anan','margo','meruru','miria','coco'
].map((id,index)=>[id,index]));

export function preparePreset(builds,previous){
 if(!Array.isArray(builds)||builds.length!==6)throw Error('Invalid preset');
 builds=builds.map(b=>b?.id==='arisa'&&b.ability==='ぎゃくじょう'?{...b,ability:'さかうらみ'}:b);
 const ids=builds.map(b=>b.id),training={...previous.training},loadouts={...previous.loadouts};
 for(const {id,points,nature,moves,item,ability} of builds){
  training[id]={points,nature};
  loadouts[id]={moves,item,ability};
 }
 const party=saveParty({ids,training,loadouts},{setItem(){}},1);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!isPartyReady(party)||builds.some(b=>{
  const c=roster.find(c=>c.id===b.id),l=party.loadouts[b.id],t=party.training[b.id];
  return !same(c.ivs??Array(6).fill(31),b.ivs)||!same(l.moves,b.moves)||l.item!==b.item||
   l.ability!==b.ability||!same(t.points,b.points)||!same(t.nature,b.nature);
 }))throw Error('Preset no longer supported');
 // Preserve every copied build; only reorder the selected character IDs.
 party.ids.sort((a,b)=>(presetOrder.get(a)??presetOrder.size)-(presetOrder.get(b)??presetOrder.size));
 return party;
}
