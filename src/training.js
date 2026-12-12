// Level-50 training: six independent 0–32 point allocations, 66 total.
export const MAX_STAT_POINTS=32;
export const TOTAL_TRAINING_POINTS=66;
const neutral=()=>Array(6).fill(100);
export const trainingTotal=points=>points.reduce((sum,n)=>sum+n,0);
const validPoints=p=>Array.isArray(p)&&p.length===6&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=MAX_STAT_POINTS)&&trainingTotal(p)<=TOTAL_TRAINING_POINTS;
const validNature=n=>Array.isArray(n)&&n.length===6&&n[0]===100&&n.every(v=>[90,100,110].includes(v))&&n.filter(v=>v===90).length===n.filter(v=>v===110).length&&n.filter(v=>v===90).length<=1;
export function normalizeTraining(character,custom){
 const defaultPoints=validPoints(character.points)?character.points:Array(6).fill(0);
 const defaultNature=validNature(character.nature)?character.nature:neutral();
 return {points:[...(validPoints(custom?.points)?custom.points:defaultPoints)],nature:[...(validNature(custom?.nature)?custom.nature:defaultNature)]};
}
export function calculateTrainingStats(character,training){
 return character.base.map((base,i)=>i===0&&character.fixedHp!=null?character.fixedHp:Math.floor((Math.floor((2*base+(character.ivs?.[i]??31))*.5)+(i===0?60:5)+training.points[i])*training.nature[i]/100));
}
export function changeTrainingPoint(training,index,value){
 if(index<0||index>=6||!Number.isFinite(value))return training;
 const limit=Math.min(MAX_STAT_POINTS,TOTAL_TRAINING_POINTS-trainingTotal(training.points)+training.points[index]);
 const points=[...training.points];points[index]=Math.max(0,Math.min(limit,Math.trunc(value)));return {...training,points};
}
export function changeTrainingNature(training,index,multiplier){
 if(index===0||index<0||index>=6||![90,110].includes(multiplier))return training;
 if(training.nature[index]===multiplier)return neutralTrainingNature(training);
 const opposite=200-multiplier;
 const previous=training.nature.indexOf(multiplier);
 let other=training.nature.indexOf(opposite);
 if(other<1||other===index)other=previous>0&&previous!==index?previous:[1,2,3,4,5].find(i=>i!==index);
 const nature=neutral();nature[index]=multiplier;nature[other]=opposite;
 return {...training,nature};
}
export function neutralTrainingNature(training){return {...training,nature:neutral()};}
