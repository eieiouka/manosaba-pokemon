// A separate, newest-first window keeps public win rates independent of the
// display history's size limit and of private matches stored in that history.
export const WIN_RATE_WINDOW=50;
const outcomes=new Set(['win','loss','draw']);

export function validRecentRankedResults(value){
 return Array.isArray(value)&&value.length<=WIN_RATE_WINDOW&&Array.from(value).every(result=>outcomes.has(result));
}

export function recentRankedResults(profile){
 if(profile?.recentRankedResults!==undefined){
  if(!validRecentRankedResults(profile.recentRankedResults))throw Error('Invalid recent ranked results');
  return [...profile.recentRankedResults];
 }
 // Legacy profiles can only recover the ranked results that are still saved.
 // Lifetime totals cannot tell us the outcomes or order of missing matches.
 const results=(profile?.history??[]).filter(row=>row?.mode==='ranked').slice(0,WIN_RATE_WINDOW).map(row=>row.outcome);
 if(!validRecentRankedResults(results))throw Error('Invalid recent ranked results');
 return results;
}

export function recentWinRate(profile){
 const results=recentRankedResults(profile);
 const wins=results.filter(result=>result==='win').length;
 const losses=results.filter(result=>result==='loss').length;
 const draws=results.length-wins-losses;
 return {wins,losses,draws,matches:results.length,winRate:results.length?Math.round(wins/results.length*1000)/10:null};
}
