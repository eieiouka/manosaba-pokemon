// A distinct 50-match research window; the public leaderboard still uses 20.
export const SCOUT_WINDOW=50;
export const SCOUT_WIN_THRESHOLD=40; // Strictly above 80% means >= 41/50.
const outcomes=new Set(['win','loss','draw']);
export const validScoutResults=value=>Array.isArray(value)&&value.length<=SCOUT_WINDOW&&
 value.every(v=>outcomes.has(v));
export function scoutResults(p){
 if(p?.analysisRecent50!==undefined){
  if(!validScoutResults(p.analysisRecent50))throw Error('Invalid research results');
  return [...p.analysisRecent50];
 }
 const current=p?.recentRankedResults??[];
 const old=(p?.history??[]).filter(r=>r?.mode==='ranked').slice(0,SCOUT_WINDOW).map(r=>r.outcome);
 if(!validScoutResults(current)||!validScoutResults(old))throw Error('Invalid research history');
 // Longer saved history is usable only if its newest results agree exactly
 // with the known 20-result window. Do not manufacture missing outcomes.
 if(old.length>current.length&&old.slice(0,current.length).every((v,i)=>v===current[i]))return old;
 return [...current];
}
export function scoutQualification(p){
 const results=scoutResults(p),wins=results.filter(x=>x==='win').length;
 return {matches:results.length,wins,qualified:results.length===SCOUT_WINDOW&&wins>SCOUT_WIN_THRESHOLD};
}
