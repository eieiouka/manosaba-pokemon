import {WIN_RATE_WINDOW} from './recent-results.js';

export const RECENT_RESULTS_20_MIGRATION='recent-ranked-20-20261213-v2';
const outcomes=new Set(['win','loss','draw']);
// Preserve the newest first 20 REAL ranked results already stored; no inference.
export function applyRecentResultsWindow20(db,now=Date.now()){
 if(db==null)return db;
 if(!db.players||typeof db.players!=='object'||!Number.isSafeInteger(now)||now<0)
  throw Error('Invalid recent-results migration');
 if(db.winRateUpdates?.[RECENT_RESULTS_20_MIGRATION])return db;
 const next=structuredClone(db);
 let trimmedPlayers=0,trimmedResults=0;
 for(const p of Object.values(next.players)){
  if(p.recentRankedResults===undefined)continue;
  const rows=p.recentRankedResults;
  if(!Array.isArray(rows)||rows.length>50||rows.some(row=>!outcomes.has(row)))
   throw Error('Invalid historical recent results');
  if(rows.length>WIN_RATE_WINDOW){trimmedPlayers++;trimmedResults+=rows.length-WIN_RATE_WINDOW}
  p.recentRankedResults=rows.slice(0,WIN_RATE_WINDOW);
 }
 next.winRateUpdates??={};
 next.winRateUpdates[RECENT_RESULTS_20_MIGRATION]={appliedAt:now,window:WIN_RATE_WINDOW,trimmedPlayers,trimmedResults};
 return next;
}
