import {WIN_RATE_WINDOW,recentRankedResults,validRecentRankedResults} from './recent-results.js';

export const RECENT_RESULTS_MIGRATION='recent-ranked-50-20261212-v1';

// Seed the durable rolling window before a history-size trim can discard it.
// Missing results are never inferred from all-time counters.
export function applyRecentResultsMigration(db,now=Date.now()){
 if(db==null)return db;
 const missing=[];
 for(const [key,p] of Object.entries(db.players)){
  if(p.recentRankedResults===undefined)missing.push(key);
  else if(!validRecentRankedResults(p.recentRankedResults))throw Error('Invalid recent ranked results');
 }
 if(!missing.length)return db;
 const next=structuredClone(db);
 let recoveredMatches=0,shortHistoryPlayers=0;
 for(const key of missing){
  const p=next.players[key],results=recentRankedResults(p);
  p.recentRankedResults=results;
  recoveredMatches+=results.length;
  if(results.length<Math.min(WIN_RATE_WINDOW,p.wins+p.losses+p.draws))shortHistoryPlayers++;
 }
 next.winRateUpdates??={};
 next.winRateUpdates[RECENT_RESULTS_MIGRATION]={appliedAt:now,window:WIN_RATE_WINDOW,
  backfilledPlayers:missing.length,recoveredMatches,shortHistoryPlayers};
 return next;
}
