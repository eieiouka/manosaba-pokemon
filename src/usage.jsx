import React,{useEffect,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import {roster} from './data.js';
import {currentAbilityUsage} from './ability-usage.js';
import {Type,Portrait} from './battle-ui.jsx';
import {request} from './profile.jsx';
import './usage.css';

const percent=v=>v==null?'—':Number(v).toFixed(1)+'%';
const emptyRow=id=>({id,included:0,selected:0,inclusionRate:null,selectionRate:null,moves:[],moveSamples:0,legacyMoves:[],legacyMoveSamples:0,itemSamples:0,items:[],abilitySamples:0,abilities:[]});
export function completeUsageRows(data){
 const rows=new Map((data?.characters??[]).map(row=>{
  if(row.moveSamples===undefined)return [row.id,{...row,moves:[],moveSamples:0,legacyMoves:row.moves??[],legacyMoveSamples:row.selected??0}];
  return [row.id,row];
 }));
 return roster.map(c=>currentAbilityUsage(rows.get(c.id)??emptyRow(c.id))).sort((a,b)=>b.selected-a.selected||b.included-a.included||roster.findIndex(c=>c.id===a.id)-roster.findIndex(c=>c.id===b.id));
}
function Rate({value,label}){
 return <div className="usage-rate"><span>{label}</span><strong>{percent(value)}</strong></div>;
}
function MoveUsageDialog({species,row,onClose}){
 const dialog=useRef(null);
 useEffect(()=>{const el=dialog.current,previous=document.activeElement;el.showModal();return()=>{if(el.open)el.close();previous?.focus?.()}},[]);
 return createPortal(<dialog ref={dialog} className="info-dialog usage-move-dialog" aria-labelledby="usage-detail-title" onCancel={e=>{e.preventDefault();onClose()}}>
 <div className="info-heading"><h2 id="usage-detail-title">{species.name}</h2><button type="button" className="ghost" onClick={onClose}>閉じる</button></div>
 <div className="usage-detail-title"><Portrait c={species}/><div><Rate label="選出率" value={row.selectionRate}/><Rate label="構築採用率" value={row.inclusionRate}/><p className="usage-note">選出 {row.selected} 回</p></div></div>
 <h3>特性の採用率</h3><p className="usage-note">現在選択できる特性の採用率（集計対象 {row.abilitySamples??0} / {row.selected} 回）。特性が発動しなかった対戦も含みます。</p>
 {(row.abilities??[]).length?row.abilities.map(ability=><div className="usage-move" key={ability.name}><span>{ability.name}</span><strong>{percent(ability.rate)}</strong><div className="usage-track"><div style={{width:ability.rate+'%'}}/></div><small>{ability.count} / {row.abilitySamples} 対戦</small></div>):<p className="usage-note">特性の集計データがまだありません。</p>}
 {(row.abilitySamples??0)<row.selected&&<p className="usage-note">現在選択できる特性以外と未記録の対戦は集計対象外です。</p>}
 <h3>よく使われる持ち物</h3><p className="usage-note">選出時に持っていた持ち物の割合（集計対象 {row.itemSamples??0} 回）。対戦中に消費したものも含みます。</p>
 {(row.items??[]).length?row.items.map((item,i)=><div className="usage-move" key={item.id??'none'}><span>{i+1}. {item.name}</span><strong>{percent(item.rate)}</strong><div className="usage-track"><div style={{width:item.rate+'%'}}/></div><small>{item.count} / {row.itemSamples} 対戦</small></div>):<p className="usage-note">持ち物の集計データがまだありません。</p>}
 <h3>技の採用率</h3><p className="usage-note">選出したキャラが覚えていた技の割合。使わなかった技も含みます（集計対象 {row.moveSamples??0} 回）。</p>
 {row.moveSamples>0&&row.moves.length?row.moves.map((move,i)=><div className="usage-move" key={move.name}><span>{i+1}. {move.name}</span><strong>{percent(move.rate)}</strong><div className="usage-track"><div style={{width:move.rate+'%'}}/></div><small>{move.count} / {row.moveSamples} 対戦</small></div>):<p className="usage-note">技の採用データは未集計です。</p>}
 {!!row.legacyMoves?.length&&<>
  <h3>以前の技使用率（参考）</h3>
  <p className="usage-note">旧方式で実際に技を使用した対戦の割合。採用率とは別集計です。{row.legacyMoveSamples==null?' 母数を復元できないため件数のみ表示。':''}</p>
  {row.legacyMoves.map((move,i)=><div className="usage-move" key={move.name}><span>{i+1}. {move.name}</span><strong>{percent(move.rate)}</strong><div className="usage-track"><div style={{width:(move.rate??0)+'%'}}/></div><small>{move.count} 対戦で使用</small></div>)}
 </>}
 </dialog>,document.body);
}
export function UsagePage({onTitle}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[active,setActive]=useState(null);
 useEffect(()=>{let live=true;setLoading(true);setError('');
  request('/usage',null,undefined,30000).then(result=>{
   if(!live)return;
   if(!Array.isArray(result.characters)||!Number.isSafeInteger(result.matches))throw Error('使用率データを確認できませんでした。');
   setData(result);
  }).catch(e=>{if(live)setError(e.status===401||e.status===404?'ランキングサーバーを更新中です。再度お試しください。':e.message)}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[reload]);
 const rows=completeUsageRows(data),selected=rows.find(c=>c.id===active),species=roster.find(c=>c.id===active);
 return <main className="usage-page">
  <header><div><h1>強いポケモンを見る</h1></div><button type="button" className="ghost" onClick={onTitle}>戻る</button></header>
  <div className="usage-summary"><div><strong>{data?.matches??'—'}</strong> 対戦集計 ／ 全{roster.length}人</div><button className="ghost" type="button" disabled={loading} onClick={()=>setReload(n=>n+1)}>更新</button></div>
  {loading&&<p role="status" className="usage-note">使用率を読み込み中…</p>}
  {error&&<p role="alert">{error}</p>}
  <p className="usage-note">ランダム対戦の選出率順。キャラを押すと特性・技・持ち物の採用率を確認できます。{data?.matches===0?'（まだ集計データはありません）':''}</p>
  {!!data?.historicalMatches&&<p className="usage-note">復元できた過去の対戦 {data.historicalMatches} 件を集計済み。</p>}
  {!!data?.excludedHistoricalMatches&&<p className="usage-note">復元できない過去の対戦は集計試合数・採用率の母数から除外しています。</p>}
  <div className="usage-grid" aria-label="全キャラクターの使用率">
  {rows.map((row,i)=>{const c=roster.find(x=>x.id===row.id);return <button key={c.id} type="button" className="usage-character" aria-haspopup="dialog" onClick={()=>setActive(c.id)}>
   <span className="usage-rank">{data?.matches?i+1:'—'}</span><Portrait c={c}/><strong className="usage-char-name">{c.name}</strong>
   <Rate label="選出" value={row.selectionRate}/><Rate label="採用" value={row.inclusionRate}/>
  </button>})}</div>
  <p className="usage-note">CPU戦・合言葉対戦・テスト対戦は除外。1人が複数体を選ぶため合計は100%を超えます。— は未集計。使用率は強さそのものを示すものではありません。</p>
  {species&&selected&&<MoveUsageDialog species={species} row={selected} onClose={()=>setActive(null)}/>}
 </main>;
}

