import {cpuCoreParty,cpuVariants} from './cpu-core.js';
import model from './set-scores.json' with {type:'json'};

// Keep the same random six species. Prefer successful loadouts without
// removing niche sets or assigning the same item to more than one member.
export function strongParty(rng=Math.random){
 const six=cpuCoreParty(rng),used=new Set();
 return six.map(c=>{
  const options=cpuVariants(c.id).filter(o=>!used.has(o.item));
  const weights=options.map(o=>{
   const [wins,games]=model.scores[o.id+'/'+o.variant]??[0,0];
   const rate=(wins+80)/(games+160);
   return .08+Math.exp(22*(rate-.50));
  });
  let ticket=rng()*weights.reduce((a,b)=>a+b,0);
  const chosen=options.find((_,i)=>(ticket-=weights[i])<=0)??options.at(-1);
  used.add(chosen.item);
  return chosen;
 });
}
