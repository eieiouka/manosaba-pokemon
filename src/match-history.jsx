import React from 'react';
import {roster} from './data.js';
import './match-history.css';

const characters=new Map(roster.map(c=>[c.id,c]));
const outcomes={win:'勝利',loss:'敗北',draw:'引き分け'};
const modes={ranked:'ランダム対戦',private:'合言葉対戦',guest:'ゲスト対戦'};
const dateFormat=new Intl.DateTimeFormat('ja-JP',{
 timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});

function MatchDate({value}){
 const date=new Date(value);
 return Number.isFinite(date.getTime())?<time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>:<span>日時不明</span>;
}
function Team({ids=[],label,empty='—'}){
 return <div className="history-team-block">
  <h4>{label}</h4>
  {ids.length?<ul className="history-team" aria-label={label}>{ids.map(id=>{
   const c=characters.get(id);
   return <li key={id}>{c&&<img src={'/characters/'+c.id+'.png'} width="28" height="28" loading="lazy" alt=""/>}<span>{c?.short||'不明'}</span></li>;
  })}</ul>:<p className="history-team-empty">{empty}</p>}
 </div>;
}

export function MatchHistory({records,limit=50,pending,error,onRetry,onAvoid,avoidPendingId,avoidError}){
 return <section className="match-history" aria-label="オンライン対戦の記録" aria-busy={pending}>
  <p className="history-intro">オンライン対戦の記録を最大{limit}件表示します。日時は日本時間です。</p>
  <p className="profile-note">合言葉対戦も残ります。記録開始前の対戦とCPU戦は含みません。</p>
  {pending&&<p className="history-message" role="status">対戦記録を読み込み中…<br/>初回の接続には1分ほどかかることがあります。</p>}
  {error&&<div className="history-message"><p role="alert">{error}</p><button type="button" className="ghost" onClick={onRetry}>再読み込み</button></div>}
  {!pending&&!error&&records?.length===0&&<div className="history-message"><p>まだ対戦記録はありません。</p><p className="profile-note">オンライン対戦を終えると、ここで結果を見返せます。</p></div>}
  {!pending&&!error&&records?.map(record=><details className="match-history-entry" key={record.id}>
   <summary>
    <span className="history-entry-meta"><MatchDate value={record.finishedAt}/><span>{modes[record.mode]||'オンライン対戦'}</span></span>
    <span className="history-entry-heading"><strong className={'history-outcome '+record.outcome}>{outcomes[record.outcome]||'対戦終了'}</strong><span className="history-opponent"><small>相手</small><b dir="auto">{record.opponent?.nickname??'ゲスト'}</b></span></span>
    <span className="history-entry-result">{record.reason}{record.turns>0?' ・ '+record.turns+'ターン':''}</span>
    {Number.isFinite(record.ratingChange)&&Number.isFinite(record.ratingBefore)&&Number.isFinite(record.ratingAfter)?
     <span className="history-entry-rating">レート {record.ratingBefore} → <b>{record.ratingAfter}</b><span className={record.ratingChange<0?'loss':'gain'}>（{record.ratingChange>0?'+':''}{record.ratingChange}）</span></span>:
     <span className="history-entry-result">レートの変動なし</span>}
    <span className="history-expand">構築・選出を見る <span aria-hidden="true">＋</span></span>
   </summary>
   <div className="history-entry-detail">
    {record.opponent?.rank&&<p className="profile-note">対戦時の相手ランク：{record.opponent.rank}</p>}
    <Team ids={record.ownSelection} label="自分の選出" empty="未選出"/>
    <Team ids={record.opponentSelection} label="相手の確認できた選出" empty="未確認"/>
    <p className="profile-note">相手の選出は、対戦中に確認できたキャラクターのみ表示します。</p>
    {record.avoidEligible&&onAvoid&&<div className="history-avoid-pilot"><button type="button" className="ghost" disabled={!!avoidPendingId} onClick={()=>onAvoid(record)}>{avoidPendingId===record.id?'保存中…':record.avoided?'この相手の拒否を解除':'この相手との対戦を避ける'}</button>{record.avoided&&<p className="profile-note">ランダム対戦のマッチング対象から除外中（相手には非通知）</p>}{avoidError?.id===record.id&&<p role="alert">{avoidError.message}</p>}</div>}
    <Team ids={record.ownTeam} label="自分の構築"/>
    <Team ids={record.opponentTeam} label="相手の構築"/>
   </div>
  </details>)}
 </section>;
}
