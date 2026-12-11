import React,{useEffect,useState} from 'react';
import {roster} from './data.js';
import {Type,Portrait} from './battle-ui.jsx';
import {request} from './profile.jsx';
import './usage.css';

const percent=v=>v==null?'—':Number(v).toFixed(1)+'%';
function Rate({value,count,label}){
 return <div className="usage-rate"><span>{label}</span><strong>{percent(value)}</strong><div className="usage-track"><div style={{width:Math.max(0,Math.min(100,value??0))+'%'}}/></div><small>{count} 回</small></div>;
}
export function UsagePage({onTitle}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[active,setActive]=useState(null);
 useEffect(()=>{let live=true;setLoading(true);setError('');
  request('/usage',null,undefined,30000).then(result=>{
   if(!live)return;
   if(!Array.isArray(result.characters)||!Number.isSafeInteger(result.matches))throw Error('使用率データを確認できませんでした。');
   setData(result);setActive(previous=>result.characters.some(c=>c.id===previous)?previous:result.characters[0]?.id??null);
  }).catch(e=>{if(live)setError(e.status===401||e.status===404?'ランキングサーバーを更新中です。再度お試しください。':e.message)}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[reload]);
 const selected=data?.characters.find(c=>c.id===active),species=roster.find(c=>c.id===active);
 return <main className="usage-page">
  <header><div><div className="eyebrow">対人戦データ</div><h1>強いポケモンを見る</h1></div><button type="button" className="ghost" onClick={onTitle}>戻る</button></header>
  <div className="usage-summary"><div><strong>{data?.matches??'—'}</strong> 対戦を集計</div><button className="ghost" type="button" disabled={loading} onClick={()=>setReload(n=>n+1)}>更新</button></div>
  <p className="usage-note">ランダム対戦の実績（集計機能追加後）。CPU戦・合言葉対戦・テスト対戦を除きます。使用率は強さそのものを示すものではありません。</p>
  {loading&&<p role="status">使用率を読み込み中…</p>}
  {error&&<p role="alert">{error}</p>}
  {data&&<><p className="usage-note">{data.matches?('選出率・構築採用率の母数：'+data.samples+'人分の対戦。1人が複数体を使用するため合計は100%を超えます。'):'まだ集計対象の対戦がありません。対戦終了後に自動で反映されます。'}</p>
  <div className="usage-layout"><section className="usage-ranking"><h2>ポケモン使用率</h2><p className="usage-note">キャラを選択すると技の使用率を表示します。</p>
  {data.characters.map((row,i)=>{const c=roster.find(x=>x.id===row.id);if(!c)return null;return <button key={c.id} type="button" className={'usage-character'+(active===c.id?' selected':'')} aria-pressed={active===c.id} onClick={()=>setActive(c.id)}>
   <span className="usage-rank">{data.matches?i+1:'—'}</span><Portrait c={c}/><div className="usage-char-main"><strong>{c.name}</strong><div className="type-list">{c.types.map(type=><Type key={type} type={type}/>)}</div><Rate label="選出率" value={row.selectionRate} count={row.selected}/><Rate label="構築採用率" value={row.inclusionRate} count={row.included}/></div>
  </button>})}</section>
  <section className="usage-detail" aria-label="技使用率">{species&&selected&&<><div className="usage-detail-title"><Portrait c={species}/><div><h2>{species.name}</h2><p className="usage-note">選出 {selected.selected} 回</p></div></div><h3>よく使われる技</h3><p className="usage-note">選出した対戦のうち、その技を1回以上使用した割合。同じ技の連打は1回として集計します。</p>
  {selected.moves.length?selected.moves.map((move,i)=><div className="usage-move" key={move.name}><span>{i+1}. {move.name}</span><strong>{percent(move.rate)}</strong><div className="usage-track"><div style={{width:move.rate+'%'}}/></div><small>{move.count} / {selected.selected} 対戦</small></div>):<p className="usage-note">技の使用データがまだありません。</p>}</>}</section></div></>}
 </main>;
}
