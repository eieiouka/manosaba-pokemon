import {OWNER_NICKNAME} from './owner-archive.js';

const accepts=(a,b)=>!a.lowerOnly||b.profile?.rating<a.profile?.rating;
const compatible=(a,b)=>a!==b&&(a.code||b.code||accepts(a,b)&&accepts(b,a));

export function findWaitingPair(list){
 // Priority only among current mutually eligible ranked waiters.
 const owner=list.findIndex(p=>!p.code&&p.profile?.nickname===OWNER_NICKNAME);
 if(owner>=0){
  const other=list.findIndex(p=>compatible(list[owner],p));
  if(other>=0)return [Math.min(owner,other),Math.max(owner,other)];
 }
 for(let i=0;i<list.length-1;i++)for(let j=i+1;j<list.length;j++){
  if(compatible(list[i],list[j]))return [i,j];
 }
 return null;
}
