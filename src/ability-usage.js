import {roster} from './data.js';
import {abilityOptions} from './build-loadout.js';

export function currentAbilityNames(id){
 const species=roster.find(c=>c.id===id);
 return new Set(species?abilityOptions(species).map(a=>a.name??'特性なし'):[]);
}
// Retired abilities remain in the private ledger, but never enter the public
// denominator or response. Shares are relative to currently available options.
export function currentAbilityUsage(row){
 const allowed=currentAbilityNames(row.id);
 const counts=new Map();
 for(const a of row.abilities??[]){
  const name=row.id==='arisa'&&a.name==='ぎゃくじょう'?'さかうらみ':a.name;
  if(allowed.has(name))counts.set(name,(counts.get(name)??0)+a.count);
 }
 const entries=[...counts].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja'));
 const abilitySamples=entries.reduce((sum,a)=>sum+a.count,0);
 return {...row,abilitySamples,abilities:entries.map(a=>({...a,rate:abilitySamples?Math.round(a.count/abilitySamples*1000)/10:null}))};
}
