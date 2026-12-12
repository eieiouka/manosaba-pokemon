import {rankOf} from '../src/ladder.js';
import {recentWinRate,WIN_RATE_WINDOW} from './recent-results.js';
export const MIN_WIN_RATE_MATCHES=20;
const PAGE_SIZE=50;
export function publicLeaderboard(players,order='rating',offset=0){
 const rows=Object.values(players).map(p=>{
  const lifetimeMatches=p.wins+p.losses+p.draws;
  return {nickname:p.nickname,rank:rankOf(p.rating),rating:p.rating,lifetimeMatches,...recentWinRate(p)};
 }).filter(p=>p.lifetimeMatches>0&&(order!=='winRate'||p.matches>=MIN_WIN_RATE_MATCHES));
 const rateCompare=(a,b)=>b.wins*a.matches-a.wins*b.matches;
 rows.sort((a,b)=>(order==='winRate'?
  rateCompare(a,b)||b.rating-a.rating||b.matches-a.matches:
  b.rating-a.rating||b.lifetimeMatches-a.lifetimeMatches)||a.nickname.localeCompare(b.nickname,'ja'));
 const page=rows.slice(offset,offset+PAGE_SIZE).map((row,i)=>({nickname:row.nickname,rank:row.rank,rating:row.rating,
  winRate:row.matches>=MIN_WIN_RATE_MATCHES?row.winRate:null,winRateMatches:row.matches,position:offset+i+1}));
 return {order,offset,total:rows.length,pageSize:PAGE_SIZE,minWinRateMatches:MIN_WIN_RATE_MATCHES,winRateWindow:WIN_RATE_WINDOW,players:page};
}
