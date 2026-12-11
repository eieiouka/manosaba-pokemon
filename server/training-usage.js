import {MAX_STAT_POINTS,TOTAL_TRAINING_POINTS} from '../src/training.js';

// Unlike builder normalization, unknown historical training is not replaced
// with a roster default. A sample requires both original arrays in full.
export function validTraining(value){
 const points=value?.points,nature=value?.nature;
 return Array.isArray(points)&&points.length===6&&Array.from({length:6},(_,i)=>points[i]).every(n=>Number.isInteger(n)&&n>=0&&n<=MAX_STAT_POINTS)&&
  points.reduce((sum,n)=>sum+n,0)<=TOTAL_TRAINING_POINTS&&
  Array.isArray(nature)&&nature.length===6&&nature[0]===100&&Array.from({length:6},(_,i)=>nature[i]).every(n=>[90,100,110].includes(n))&&
  nature.filter(n=>n===90).length===nature.filter(n=>n===110).length&&nature.filter(n=>n===90).length<=1;
}
export function copyTraining(value){
 return validTraining(value)?{points:[...value.points],nature:[...value.nature]}:undefined;
}
export function trainingKey(value){
 return validTraining(value)?value.points.join(',')+'|'+value.nature.join(','):null;
}
export function trainingFromKey(key){
 if(typeof key!=='string'||key.length>90)return null;
 const pieces=key.split('|');if(pieces.length!==2)return null;
 const value={points:pieces[0].split(',').map(Number),nature:pieces[1].split(',').map(Number)};
 return validTraining(value)&&trainingKey(value)===key?value:null;
}
