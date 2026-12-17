import React,{useState,useRef,useEffect,useCallback} from 'react';
import {createPortal} from 'react-dom';
import {profileKey,readProfile,request} from './profile.jsx';
import {exportPartyBundle,normalizePartyBundle,importPartyBundle,partyBundleKeys} from './build-storage.js';
import {PARTY_SYNC_META_KEY,preparePartySync,beginPartySyncUpload,rejectPartySyncUpload,rememberPartySync,isPartySyncReplyStale} from './party-sync-meta.js';
import './party-sync.css';
const dirtyKey='manosaba-party-local-edit-v1';
const backupKey='manosaba-party-sync-backup-v1';
const snapshot=()=>normalizePartyBundle(exportPartyBundle());
const serialize=b=>JSON.stringify(b);
export function usePartySync(screen){
 const [state,setState]=useState({status:'idle'}),[epoch,setEpoch]=useState(0);
 const active=useRef(screen),flight=useRef(null),queued=useRef(false),mounted=useRef(true),loadedKey=useRef(null);
 active.current=screen;
 const enabled=['title','builder','usage'].includes(screen);
 const allowed=()=>['title','builder','usage'].includes(active.current);
 const hasLoaded=()=>{const key=profileKey();return !key||!readProfile()||loadedKey.current===key};
 const run=useCallback((choice=null)=>{
  if(flight.current){if(choice)return flight.current.then(()=>run(choice));queued.current=true;return flight.current}
  if(!allowed())return Promise.resolve(true);
  const key=profileKey();
  if(!key||!readProfile()){setState({status:'idle'});return Promise.resolve(true)}
  const valid=()=>mounted.current&&profileKey()===key&&allowed();
  // A regressed server/load revision must not cause a tight retry loop. The
  // normal ten-second poll, focus or subsequent edit will check again.
  const retry=()=>{queued.current=false;setState({status:'error',message:'共通構築の更新番号が一致しません。端末内の構築は保持しています。'});return false};
  const work=async()=>{
   let attempt;
   try{
    const local=snapshot(),localText=serialize(local);
    const remote=await request('/party-sync/load',null,{profileKey:key},12000);
    if(!valid())return false;
    if(serialize(snapshot())!==localText){queued.current=true;if(choice)throw Error('同期中に端末内の構築が変更されました');return false}
    const hasLocal=partyBundleKeys().some(k=>localStorage.getItem(k)!==null);
    let {action,cloud}=preparePartySync({key,local,remote,hasLocal,choice});
    // Explicit local choice authorizes recovery from a regressed cloud revision.
    // Preserve the local bundle and old metadata before resetting the baseline.
    if(action==='retry'&&choice==='local'){
     localStorage.setItem(backupKey,localText);
     const oldMeta=localStorage.getItem(PARTY_SYNC_META_KEY);
     if(oldMeta!==null)localStorage.setItem(PARTY_SYNC_META_KEY+'-backup',oldMeta);
     localStorage.removeItem(PARTY_SYNC_META_KEY);
     ({action,cloud}=preparePartySync({key,local,remote,hasLocal,choice}));
    }
    const dirty=localStorage.getItem(dirtyKey)===localText;
    if(action==='pull'&&dirty&&choice!=='remote'){
     setState({status:'conflict',local,remote:cloud});return false;
    }
    if(action==='retry')return retry();
    if(action==='conflict'){
     setState({status:'conflict',local,remote:cloud});return false;
    }
    if(action==='pull'){
     // Never replace the live editor with a background cloud pull.
     // Explicit conflict resolution remains available.
     if(active.current==='builder'&&choice!=='remote'){setState({status:'checking'});return true;}
     if(!valid())return false;
     if(serialize(snapshot())!==localText){queued.current=true;return false}
     if(isPartySyncReplyStale({key,bundle:cloud,revision:remote.revision}))return retry();
     localStorage.setItem(backupKey,localText);
     const applied=importPartyBundle(cloud,localStorage);
     if(rememberPartySync({key,bundle:applied,revision:remote.revision}).stale)return retry();
     setEpoch(n=>n+1);
    }else if(action==='push'){
     const started=beginPartySyncUpload({key,bundle:local,revision:remote.revision});
     if(started.stale)return retry();
     attempt=started.attempt;
     const saved=await request('/party-sync/save',null,{profileKey:key,revision:remote.revision,bundle:local},18000);
     // The upload may finish after the user opens a battle. Acknowledge our
     // committed version without applying a remote bundle to a live battle.
     if(!mounted.current||profileKey()!==key)return false;
     const accepted=normalizePartyBundle(saved.bundle);
     if(rememberPartySync({key,bundle:accepted,revision:saved.revision,id:attempt.id}).stale){
      if(allowed())return retry();
      return false;
     }
     if(!allowed())return true;
     if(serialize(snapshot())!==localText){queued.current=true;return false}
     if(serialize(accepted)!==localText){
      // A server-normalized or stale response is not permission to discard edits.
      setState({status:'conflict',local:snapshot(),remote:accepted});if(choice)throw Error('サーバーが異なる構築を返しました。サーバーと端末のバージョンを確認してください。');return false;
     }
    }else if(rememberPartySync({key,bundle:cloud,revision:remote.revision}).stale)return retry();
    if(serialize(snapshot())===localText&&localStorage.getItem(dirtyKey)===localText)localStorage.removeItem(dirtyKey);
    loadedKey.current=key;
    setState({status:'synced'});return true;
   }catch(e){
    if(attempt&&[400,404,409,413].includes(e.status))try{rejectPartySyncUpload({key,id:attempt.id})}catch{/* Keep the original error and local edits. */}
    if(valid()){
     if(e.status===409){queued.current=true;setState({status:'error',message:e.message});}
     else{loadedKey.current=key;setState({status:'error',message:e.message})}
    }
    // Keep local play available on network errors; never bypass a known conflict.
    if(choice)throw e;
    return e.status!==409;
   }
  };
  const promise=work().finally(()=>{
   flight.current=null;
   if(queued.current){queued.current=false;if(mounted.current&&allowed())setTimeout(()=>void run(),100)}
  });
  flight.current=promise;return promise;
 },[]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{
  if(!allowed())return;
  let debounce;
  const change=()=>{clearTimeout(debounce);debounce=setTimeout(()=>void run(),350)};
  const localChange=()=>{try{localStorage.setItem(dirtyKey,serialize(snapshot()))}catch{}change()};
  const foreground=()=>{if(document.visibilityState!=='hidden')void run()};
  const storage=e=>{if(e.key===null||e.key==='manosaba-profile-key-v1'||e.key===PARTY_SYNC_META_KEY||partyBundleKeys().includes(e.key))change()};
  window.addEventListener('manosaba-party-change',localChange);
  window.addEventListener('manosaba-profile-change',change);
  window.addEventListener('focus',foreground);
  window.addEventListener('storage',storage);
  document.addEventListener('visibilitychange',foreground);
  const timer=setInterval(foreground,10000);
  void run();
  return()=>{clearInterval(timer);clearTimeout(debounce);window.removeEventListener('manosaba-party-change',localChange);window.removeEventListener('manosaba-profile-change',change);window.removeEventListener('focus',foreground);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',foreground)};
 },[enabled,screen,run]);
 return {state,epoch,run,hasLoaded};
}
function BundleSummary({bundle,label}){
 return <div className="party-sync-choice-summary"><strong>{label}</strong>{bundle.slots.map(s=><div key={s.slot}>{s.name}：{s.party.ids.length}/6{s.slot===bundle.activeSlot?'（使用中）':''}</div>)}</div>;
}
export function PartySyncStatus({sync,screen}){
 const {state,run}=sync,[busy,setBusy]=useState(false),[choiceError,setChoiceError]=useState('');
 const choose=async choice=>{setBusy(true);setChoiceError('');try{if(!await run(choice))setChoiceError('同期できませんでした。時間をおいて再試行してください。')}catch(e){setChoiceError(e.message||'同期に失敗しました')}finally{setBusy(false)}};
 if(!['title','builder','usage'].includes(screen))return null;
 if(state.status==='conflict'&&screen==='builder')return createPortal(<div className="party-sync-warning" role="status">共通構築との同期が保留されています。端末内で編集・保存できます。</div>,document.body);
 if(state.status==='conflict')return createPortal(<div className="info-backdrop party-sync-backdrop"><section className="info-dialog party-sync-dialog" role="alertdialog" aria-modal="true" aria-labelledby="party-sync-title">
  <h2 id="party-sync-title">構築を共通化する</h2><p>この端末と共通構築の内容が異なります。どちらを全端末で使いますか？</p>
  <div className="party-sync-choices"><BundleSummary bundle={state.local} label="この端末"/><BundleSummary bundle={state.remote} label="共通構築"/></div>
  <div className="party-sync-actions"><button type="button" className="primary" disabled={busy} onClick={()=>void choose('local')}>{busy?'同期中…':'この端末を使う'}</button><button type="button" className="ghost" disabled={busy} onClick={()=>void choose('remote')}>共通構築を使う</button></div>
  {choiceError&&<p role="alert">{choiceError}</p>}<p>変更は9枠すべてに適用されます。</p>
 </section></div>,document.body);
 if(state.status==='error')return createPortal(<div className="party-sync-warning" role="status">構築同期未完了（端末内は保存済み） {state.message}<button type="button" className="ghost" onClick={()=>void run()}>再試行</button></div>,document.body);
 return null;
}
