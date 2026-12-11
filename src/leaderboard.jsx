import React,{useEffect,useState} from 'react';
import {request} from './profile.jsx';
import './leaderboard.css';
const pct=row=>row.matches>=21&&row.winRate!==null?row.winRate.toFixed(1)+'%':'—';
export function Leaderboard({onTitle}){
 const [order,setOrder]=useState('rating'),[offset,setOffset]=useState(0),[reload,setReload]=useState(0),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  let live=true;setLoading(true);setError('');setData(null);
  request('/leaderboard?order='+order+'&offset='+offset,null,undefined,30000).then(result=>{
   if(!Array.isArray(result.players)||result.order!==order)throw Error('ランキングデータを確認できませんでした。');
   if(live)setData(result);
  }).catch(e=>{if(live)setError(e.status===404||e.status===401?'ランキングサーバーを更新中です。再度お試しください。':e.message)}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[order,offset,reload]);
 const choose=next=>{if(order!==next){setData(null);setLoading(true);setOffset(0);setOrder(next)}};
 return <main className="leaderboard-page">
  <header><div><div className="eyebrow">ONLINE RANKING</div><h1>ランキング</h1></div><button className="ghost" type="button" onClick={onTitle}>戻る</button></header>
  <nav className="leaderboard-tabs" aria-label="ランキングの種類">
   <button type="button" className={order==='rating'?'selected':''} aria-pressed={order==='rating'} onClick={()=>choose('rating')}>レート</button>
   <button type="button" className={order==='winRate'?'selected':''} aria-pressed={order==='winRate'} onClick={()=>choose('winRate')}>勝率</button>
  </nav>
  <p className="leaderboard-note">ランダム対戦の戦績を集計。勝率は勝利数 ÷ 全試合数（引き分けを含む）。20戦以下は勝率ランキング対象外です。</p>
  <div className="leaderboard-toolbar"><span>{data?data.total+' 人':'—'}</span><button type="button" className="ghost" disabled={loading} onClick={()=>setReload(n=>n+1)}>更新</button></div>
  {loading&&<p role="status">🌸ちょっと待って！</p>}{error&&<p role="alert">{error}</p>}
  {data&&<>{data.players.length?<div className="leaderboard-table-wrap"><table className="leaderboard-table"><thead><tr><th>順位</th><th>名前・ランク</th><th>レート</th><th>勝率</th><th>対戦数</th></tr></thead>
  <tbody>{data.players.map(row=><tr key={row.nickname}><td className={'leaderboard-position position-'+row.position}>{row.position}</td><td><strong>{row.nickname}</strong><small>{row.rank}</small></td><td className={order==='rating'?'ranking-metric':''}>{row.rating}</td><td className={order==='winRate'?'ranking-metric':''}>{pct(row)}</td><td>{row.matches}<small>{row.wins}勝 {row.losses}敗 {row.draws}分</small></td></tr>)}</tbody></table></div>:<p>{order==='winRate'?'21戦以上のプレイヤーはまだいません。':'ランキング対象のプレイヤーはまだいません。'}</p>}
  <div className="leaderboard-pagination"><button type="button" className="ghost" disabled={offset===0||loading} onClick={()=>setOffset(n=>Math.max(0,n-data.pageSize))}>前へ</button><span>{data.total?offset+1:'0'}–{Math.min(offset+data.pageSize,data.total)} / {data.total}</span><button type="button" className="ghost" disabled={offset+data.pageSize>=data.total||loading} onClick={()=>setOffset(n=>n+data.pageSize)}>次へ</button></div></>}
 </main>;
}
