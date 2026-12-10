// Learn the strength of each legal set from random 3v3s. Same number of
// appearances per species in expectation. Records include both sides.
import {roster} from '../src/data.js';
import {cpuVariants,partyBuilds} from '../src/cpu-core.js';
import {seededRandom,quickAction,chooseReserve} from '../src/ai.js';
import {startSequence,resolveSequence} from '../src/battle.js';
const sets=roster.map(c=>cpuVariants(c.id)),numbers=sets.map((_,i)=>i);
const pick=(a,rng)=>a[Math.floor(a.length*rng())];
const draw=rng=>{
 const chosen=[],items=new Set(),ids=[...numbers];
 for(let j=0;j<3;j++){
  const id=ids.splice(Math.floor(rng()*ids.length),1)[0],set=pick(sets[id].filter(c=>!items.has(c.item)),rng);
  items.add(set.item);chosen.push(set);
 }
 return chosen;
};
const idOf=c=>c.id+'/'+c.variant;
const start=Number(process.argv[2]??0),count=Number(process.argv[3]??24000);
const scores=Object.fromEntries(sets.flat().map(c=>[idOf(c),[0,0]]));
let complete=0;
for(let i=start;i<start+count;i++){
 const rng=seededRandom((0x3908fe4b+Math.imul(i,0x9e3779b1))>>>0);
 const a=draw(rng),b=draw(rng);
 let s=startSequence(a.map(c=>c.id),b.map(c=>c.id),null,{cpuBuilds:partyBuilds(b),playerBuilds:partyBuilds(a)}).at(-1).state;
 while(s.winner===null&&s.turn<=100){
   s=resolveSequence(s,quickAction(s,0),rng,{opponentAction:quickAction(s,1),chooseSwitch:chooseReserve,fast:true,exactActions:true}).at(-1).state;
 }
 if(s.winner===null)continue;
 complete++;
 for(const side of [0,1])for(const c of s.teams[side]){
   const record=scores[idOf(c)];record[0]+=Number(s.winner===side);record[1]++;
 }
}
console.log(JSON.stringify({complete,scores}));
