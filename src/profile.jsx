import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {START_RATING,STEP,ranks} from './ladder.js';
import {MatchHistory} from './match-history.jsx';
import './profile.css';

const api=(import.meta.env.VITE_PVP_URL||(import.meta.env.DEV?'/pvp-api':'https://manosaba-pokemon-online.onrender.com')).replace(/\/$/,'');
export async function request(path,token,body,timeout=10000){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeout);
 try{
  const res=await fetch(api+path,{
   method:body===undefined?'GET':'POST',signal:abort.signal,cache:'no-store',
   headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
   body:JSON.stringify(body)
  });
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Object.assign(Error(data?.error||'サーバーの応答を確認できません。'),{status:res.status});
  return data;
 }catch(e){
  if(e.status)throw e;
  throw Error('対戦サーバーに接続できません。通信環境をご確認ください。');
 }finally{clearTimeout(timer)}
}

// The credential stays in this browser. Only the server computes rating and rank.
const credential='manosaba-profile-key-v1',cache='manosaba-profile-v1';
export function profileKey(create=false){
 try{
  const saved=localStorage.getItem(credential);
  if(/^[a-f0-9]{64}$/.test(saved??''))return saved;
  if(!create)return null;
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const key=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
  localStorage.setItem(credential,key);
  return key;
 }catch{
  if(create)throw Error('この端末での保存を許可してから登録してください。');
  return null;
 }
}
export function readProfile(){
 try{
  const p=JSON.parse(localStorage.getItem(cache));
  return profileKey()&&typeof p?.nickname==='string'&&typeof p.rank==='string'&&Number.isFinite(p.rating)?p:null;
 }catch{return null}
}
export function cacheProfile(p){
 try{
  if(!p)localStorage.removeItem(cache);
  else{
   const {nickname,rank,rating,nextRating,wins,losses,draws}=p;
   localStorage.setItem(cache,JSON.stringify({nickname,rank,rating,nextRating,wins,losses,draws}));
  }
 }catch{/* The live server record remains authoritative. */}
}

function Record({profile:p}){
 return <div className="profile-record">
  <div className="profile-grade"><b>{p.rank}</b><strong><small>レート</small> {p.rating}</strong></div>
  {p.nextRating!==null?<>
   <progress aria-label="次のランクまで" max={STEP} value={Math.max(0,STEP+p.rating-p.nextRating)}/>
   <p>次のランクまであと <b>{p.nextRating-p.rating}</b> ポイント</p>
  </>:<p>最高ランクに到達しました！</p>}
  <div className="profile-stats">{[['勝利',p.wins],['敗北',p.losses],['引き分け',p.draws]].map(([label,n])=>
   <div key={label}><small>{label}</small><b>{n}</b></div>)}</div>
 </div>
}

export function PlayerProfile({onChange}){
 const [profile,setProfile]=useState(readProfile),[nickname,setNickname]=useState(''),[pending,setPending]=useState(''),[error,setError]=useState('');
 const [pane,setPane]=useState('profile'),[history,setHistory]=useState({records:null,limit:50,pending:false,error:''});
 const dialog=useRef(null),generation=useRef(0),historyGeneration=useRef(0),historyButton=useRef(null),heading=useRef(null);
 const clearHistory=()=>{
  historyGeneration.current++;
  setHistory({records:null,limit:50,pending:false,error:''});
 };
 const update=p=>{
  cacheProfile(p);setProfile(p);setNickname(p?.nickname??'');onChange?.(p);
 };
 useEffect(()=>{
  const listener=e=>{if(e.key===cache||e.key===credential||e.key===null){
   generation.current++;clearHistory();setPane('profile');setPending('');
   const p=readProfile();setProfile(p);setNickname(p?.nickname??'');onChange?.(p);
  }};
  window.addEventListener('storage',listener);
  return()=>{generation.current++;historyGeneration.current++;window.removeEventListener('storage',listener)};
 },[onChange]);
 useEffect(()=>{
  if(!dialog.current?.open)return;
  dialog.current.scrollTop=0;
  if(pane==='history')heading.current?.focus();
  else historyButton.current?.focus();
 },[pane]);
 const sync=async(save)=>{
  const seq=++generation.current;
  setError('');setPending(save?'保存中…':'戦績を更新中…');
  try{
   const key=profileKey(save);
   if(!key)return;
   const {profile:p}=await request('/profile',null,{profileKey:key,...(save?{nickname:nickname.trim()}:{})},90000);
   if(seq!==generation.current||profileKey()!==key)return;
   update(p);
   if(save&&p)dialog.current?.close();
  }catch(e){if(seq===generation.current)setError(e.message)}
  finally{if(seq===generation.current)setPending('')}
 };
 const open=()=>{
  clearHistory();setPane('profile');
  const p=readProfile();setProfile(p);setNickname(p?.nickname??'');setPending('');setError('');
  dialog.current.showModal();
  if(profileKey())sync(false);
 };
 const loadHistory=async()=>{
  const seq=++historyGeneration.current,key=profileKey();
  setHistory({records:null,limit:50,pending:true,error:''});
  const current=()=>seq===historyGeneration.current&&profileKey()===key&&dialog.current?.open;
  try{
   if(!key)throw Error('プロフィールを登録してから対戦記録を確認してください。');
   const health=await request('/health',null,undefined,90000);
   if(!current())return;
   if(!health.features?.includes('match-history'))throw Error('対戦記録を準備中です。少し待ってから更新してください。');
   const data=await request('/history',null,{profileKey:key},90000);
   if(!current())return;
   if(!Array.isArray(data.records))throw Error('対戦記録を確認できませんでした。再読み込みしてください。');
   setHistory({records:data.records,limit:data.limit||50,pending:false,error:''});
  }catch(e){if(current())setHistory({records:null,limit:50,pending:false,error:e.message})}
 };
 const nameLength=Array.from(nickname.trim()).length;
 const saving=pending==='保存中…';
 return <>
  <button type="button" className="player-profile" aria-haspopup="dialog" onClick={open}>
   <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none">
    <circle cx="12" cy="12" r="10"/><circle cx="12" cy="9" r="3.2"/><path d="M5 19c1.5-6 12.5-6 14 0"/>
   </svg>
   <span><b>{profile?.nickname||'プロフィール'}</b><small>{profile?profile.rank:'ニックネームを登録'}</small></span>
   {profile&&<strong>{profile.rating}</strong>}
   <i aria-hidden="true">›</i>
  </button>
  {createPortal(<dialog ref={dialog} className="profile-dialog" aria-labelledby="profile-heading"
   onCancel={e=>{if(saving)e.preventDefault()}} onClose={()=>{generation.current++;clearHistory();setPane('profile');setPending('')}}>
   <div className="profile-top"><h2 id="profile-heading" ref={heading} tabIndex={-1}>{pane==='history'?'対戦記録':'プロフィール'}</h2>
    <button type="button" className="ghost" disabled={saving} onClick={()=>dialog.current.close()}>閉じる</button></div>
   {pane==='history'?<>
    <div className="history-toolbar">
     <button type="button" className="ghost" onClick={()=>{clearHistory();setPane('profile')}}>← プロフィール</button>
     <button type="button" className="ghost" disabled={history.pending} onClick={loadHistory}>更新</button>
    </div>
    <MatchHistory {...history} onRetry={loadHistory}/>
   </>:<>
   <form onSubmit={e=>{e.preventDefault();if(!pending&&nameLength>0&&nameLength<=12)sync(true)}}>
    <label htmlFor="player-nickname">ニックネーム <small>{nameLength} / 12文字</small></label>
    <div className="profile-edit">
     <input id="player-nickname" required disabled={!!pending} placeholder="名前を入力" autoComplete="off" spellCheck={false} maxLength={24} value={nickname} onChange={e=>{setNickname(e.target.value);setError('')}}/>
     <button className="primary" disabled={!!pending||!nameLength||nameLength>12||nickname.trim()===profile?.nickname}>{profile?'変更を保存':'登録する'}</button>
    </div>
    {nameLength>12&&<p role="alert">12文字以内で入力してください。</p>}
    {pending&&<p role="status">{pending} 初回の接続には1分ほどかかることがあります。</p>}
    {error&&<p role="alert">{error}</p>}
    <p>名前とランクは対戦相手に表示されます。レート・戦績・対戦記録は自分だけが確認できます。</p>
   </form>
   {profile?<Record profile={profile}/>:<div className="profile-start"><b>{ranks[0]}</b>　初期レート {START_RATING}</div>}
   {profile&&<button type="button" ref={historyButton} className="profile-history-open" disabled={!!pending} onClick={()=>{setPane('history');loadHistory()}}>対戦記録を見る<span aria-hidden="true">›</span></button>}
   <p>ランダム対戦の結果でレートが変わります。CPU戦・合言葉対戦・記録対象外の対戦は勝敗数に含みません。</p>
   <details>
    <summary>ランク一覧と昇格条件</summary>
    <p>ランクは現在のレートで決まります。どのランク同士でも対戦できます。</p>
    <ol>{ranks.map((rank,i)=><li key={rank} aria-current={profile?.rank===rank?'true':undefined}>
     <span>{rank}</span><span>{i===0?'初期ランク':(START_RATING+STEP*i)+' 以上'}</span>
    </li>)}</ol>
   </details>
   <p className="profile-note">このブラウザーにプロフィールの鍵を保存します。サイトデータを消すと、同じ戦績に戻れなくなります。</p>
   </>}
  </dialog>,document.body)}
 </>
}
