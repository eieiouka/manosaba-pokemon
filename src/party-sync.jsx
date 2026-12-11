import React,{useState,useRef,useEffect,useCallback} from 'react';
import {createPortal} from 'react-dom';
import {profileKey,readProfile,request} from './profile.jsx';
import {exportPartyBundle,normalizePartyBundle,importPartyBundle,partyBundleKeys} from './build-storage.js';
import {decidePartySync} from './party-sync-policy.js';
import './party-sync.css';
const metaKey='manosaba-party-sync-meta-v1',backupKey='manosaba-party-sync-backup-v1';
const snapshot=()=>normalizePartyBundle(exportPartyBundle());
const serialize=b=>JSON.stringify(b);
const meta=(key)=>{
 try{const data=JSON.parse(localStorage.getItem(metaKey));return data?.key===key&&typeof data.base==='string'?data:null}catch{return null}
};
const remember=(key,bundle,revision)=>localStorage.setItem(metaKey,JSON.stringify({key,base:serialize(bundle),revision}));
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
  const work=async()=>{
   try{
    const local=snapshot(),localText=serialize(local),base=meta(key)?.base??null;
    const remote=await request('/party-sync/load',null,{profileKey:key},12000);
    if(!valid())return false;
    if(!Number.isSafeInteger(remote.revision)||remote.revision<0||(remote.revision>0&&!remote.bundle))throw Error('共通構築を確認できませんでした');
    const cloud=remote.bundle?normalizePartyBundle(remote.bundle):null,cloudText=cloud?serialize(cloud):null;
    if(serialize(snapshot())!==localText){queued.current=true;return false}
    const hasLocal=partyBundleKeys().some(k=>localStorage.getItem(k)!==null);
    const action=decidePartySync({local:localText,remote:cloudText,base,hasLocal,choice});
    if(action==='conflict'){
     setState({status:'conflict',local,remote:cloud});return false;
    }
    if(action==='pull'){
     localStorage.setItem(backupKey,localText);
     const applied=importPartyBundle(cloud,localStorage);
     remember(key,applied,remote.revision);
     setEpoch(n=>n+1);
    }else if(action==='push'){
     const saved=await request('/party-sync/save',null,{profileKey:key,revision:remote.revision,bundle:local},18000);
     // The upload may finish after the user opens a battle. Acknowledge our
     // committed version without applying a remote bundle to a live battle.
     if(!mounted.current||profileKey()!==key)return false;
     const accepted=normalizePartyBundle(saved.bundle);
     remember(key,accepted,saved.revision);
     if(!allowed())return true;
     if(serialize(snapshot())!==localText){queued.current=true;return false}
     if(serialize(accepted)!==localText){importPartyBundle(accepted,localStorage);setEpoch(n=>n+1)}
    }else remember(key,cloud,remote.revision);
    loadedKey.current=key;
    setState({status:'synced'});return true;
   }catch(e){
    if(valid()){
     if(e.status===409){queued.current=true;setState({status:'checking'});}
     else{loadedKey.current=key;setState({status:'error',message:e.message})}
    }
    // Keep local play available on network errors; never bypass a known conflict.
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
  const foreground=()=>{if(document.visibilityState!=='hidden')void run()};
  const storage=e=>{if(e.key===null||e.key==='manosaba-profile-key-v1'||partyBundleKeys().includes(e.key))change()};
  window.addEventListener('manosaba-party-change',change);
  window.addEventListener('manosaba-profile-change',change);
  window.addEventListener('focus',foreground);
  window.addEventListener('storage',storage);
  document.addEventListener('visibilitychange',foreground);
  const timer=setInterval(foreground,10000);
  void run();
  return()=>{clearInterval(timer);clearTimeout(debounce);window.removeEventListener('manosaba-party-change',change);window.removeEventListener('manosaba-profile-change',change);window.removeEventListener('focus',foreground);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',foreground)};
 },[enabled,run]);
 return {state,epoch,run,hasLoaded};
}
function BundleSummary({bundle,label}){
 return <div className="party-sync-choice-summary"><strong>{label}</strong>{bundle.slots.map(s=><div key={s.slot}>{s.name}：{s.party.ids.length}/6{s.slot===bundle.activeSlot?'（使用中）':''}</div>)}</div>;
}
export function PartySyncStatus({sync,screen}){
 const {state,run}=sync,[busy,setBusy]=useState(false);
 if(!['title','builder','usage'].includes(screen))return null;
 if(state.status==='conflict')return createPortal(<div className="info-backdrop party-sync-backdrop"><section className="info-dialog party-sync-dialog" role="alertdialog" aria-modal="true" aria-labelledby="party-sync-title">
  <h2 id="party-sync-title">構築を共通化する</h2><p>この端末と共通構築の内容が異なります。どちらを全端末で使いますか？</p>
  <div className="party-sync-choices"><BundleSummary bundle={state.local} label="この端末"/><BundleSummary bundle={state.remote} label="共通構築"/></div>
  <div className="party-sync-actions"><button type="button" className="primary" disabled={busy} onClick={async()=>{setBusy(true);await run('local');setBusy(false)}}>この端末を使う</button><button type="button" className="ghost" disabled={busy} onClick={async()=>{setBusy(true);await run('remote');setBusy(false)}}>共通構築を使う</button></div>
  <p>変更は9枠すべてに適用されます。</p>
 </section></div>,document.body);
 if(state.status==='error'&&screen==='title')return createPortal(<div className="party-sync-warning" role="status">構築同期未完了（端末内は保存済み）<button type="button" className="ghost" onClick={()=>void run()}>再試行</button></div>,document.body);
 return null;
}
