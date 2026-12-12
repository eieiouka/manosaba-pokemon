import React,{useEffect,useState} from 'react';
import {request} from './profile.jsx';
import './leaderboard.css';
const pct=row=>Number.isFinite(row.winRate)?row.winRate.toFixed(1)+'%':'—';
// Module-scoped cache survives title navigation and tab changes, but not a
// full page reload. Share in-flight requests so a quick reopen never refetches.
const rankingCache=new Map(),rankingRequests=new Map();
function loadRanking(order,offset){
 const key=order+':'+offset;
 if(rankingCache.has(key))return Promise.resolve(rankingCache.get(key));
 if(rankingRequests.has(key))return rankingRequests.get(key);
 const pending=request('/leaderboard?order='+order+'&offset='+offset,null,undefined,30000).then(result=>{
  if(!Array.isArray(result.players)||result.order!==order||result.offset!==offset)throw Error('ランキングデータを確認できませんでした。');
  rankingCache.set(key,result);return result;
 }).finally(()=>rankingRequests.delete(key));
 rankingRequests.set(key,pending);return pending;
}
export function Leaderboard({onTitle}){
 const [order,setOrder]=useState('rating'),[offset,setOffset]=useState(0),[retry,setRetry]=useState(0),[result,setResult]=useState(null),[failure,setFailure]=useState(null);
 const key=order+':'+offset;
 const data=rankingCache.get(key)??(result?.key===key?result.data:null);
 const error=failure?.key===key?failure.message:'';
 const loading=!data&&!error;
 const winRateWindow=data?.winRateWindow??20,minWinRateMatches=data?.minWinRateMatches??20;
 const winRateLabel='勝率（直近'+winRateWindow+'戦）';
 useEffect(()=>{
  let live=true;
  if(rankingCache.has(key))return;
  setFailure(null);
  loadRanking(order,offset).then(data=>{if(live)setResult({key,data})})
   .catch(e=>{if(live)setFailure({key,message:e.status===404||e.status===401?'ランキングサーバーを更新中です。再度お試しください。':e.message})});
  return()=>{live=false};
 },[order,offset,retry,key]);
 const choose=next=>{if(order!==next){setFailure(null);setOffset(0);setOrder(next)}};
 return <main className="leaderboard-page">
  <header><div><div className="eyebrow">ONLINE RANKING</div><h1>ランキング</h1></div><button className="ghost" type="button" onClick={onTitle}>戻る</button></header>
  <nav className="leaderboard-tabs" aria-label="ランキングの種類">
   <button type="button" className={order==='rating'?'selected':''} aria-pressed={order==='rating'} onClick={()=>choose('rating')}>レート</button>
   <button type="button" className={order==='winRate'?'selected':''} aria-pressed={order==='winRate'} onClick={()=>choose('winRate')}>{winRateLabel}</button>
  </nav>
  <p className="leaderboard-note">勝率は保存済みの直近最大{winRateWindow}ランク戦の勝利数 ÷ 試合数（引き分けを含む）で集計。{minWinRateMatches}戦以上で勝率ランキングの対象になります。通算の勝敗数はプロフィールで確認できます。</p>
  <div className="leaderboard-toolbar"><span>{data?data.total+' 人':'—'}</span><span>再読み込み時に更新</span></div>
  {loading&&<p role="status">🌸ちょっと待って！</p>}{error&&<><p role="alert">{error}</p><button type="button" className="ghost" onClick={()=>{setFailure(null);setRetry(n=>n+1)}}>再試行</button></>}
  {data&&<>{data.players.length?<div className="leaderboard-table-wrap"><table className="leaderboard-table"><thead><tr><th>順位</th><th>名前・ランク</th><th>レート</th><th>{winRateLabel}</th></tr></thead>
  <tbody>{data.players.map(row=><tr key={row.nickname}><td className={'leaderboard-position position-'+row.position}>{row.position}</td><td><strong>{row.nickname}</strong><small>{row.rank}</small></td><td className={order==='rating'?'ranking-metric':''}>{row.rating}</td><td className={order==='winRate'?'ranking-metric':''}>{pct(row)}<small>{Number.isInteger(row.winRateMatches)?'集計 '+row.winRateMatches+'戦':'集計数未取得'}</small></td></tr>)}</tbody></table></div>:<p>{order==='winRate'?'保存済みの直近最大'+winRateWindow+'ランク戦で、集計対象が'+minWinRateMatches+'戦以上のプレイヤーはまだいません。':'ランキング対象のプレイヤーはまだいません。'}</p>}
  <div className="leaderboard-pagination"><button type="button" className="ghost" disabled={offset===0||loading} onClick={()=>setOffset(n=>Math.max(0,n-data.pageSize))}>前へ</button><span>{data.total?offset+1:'0'}–{Math.min(offset+data.pageSize,data.total)} / {data.total}</span><button type="button" className="ghost" disabled={offset+data.pageSize>=data.total||loading} onClick={()=>setOffset(n=>n+data.pageSize)}>次へ</button></div></>}
 </main>;
}
