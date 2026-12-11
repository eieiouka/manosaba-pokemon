import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {renderBuildImage} from './build-image.js';
import './build-image.css';

export function BuildImageModal({name,party,onClose}){
 const dialog=useRef(null),close=useRef(null);
 const [preview,setPreview]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[attempt,setAttempt]=useState(0);
 const mobile=useRef(window.matchMedia('(pointer: coarse)').matches||/iPhone|iPad|Android/i.test(navigator.userAgent));
 const snapshot=useRef({name,party});
 const filename=(name||'構築').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')+'.png';
 useEffect(()=>{
  const d=dialog.current,previous=document.activeElement;d.showModal();close.current?.focus();
  return()=>{d.close();previous?.focus?.()};
 },[]);
 useEffect(()=>{
  let active=true,url;
  setPreview(null);setError('');setMessage('');
  renderBuildImage({...snapshot.current,mobile:mobile.current}).then(blob=>{
   if(!active)return;url=URL.createObjectURL(blob);setPreview({url,blob});
  }).catch(e=>{if(active)setError(e.message||'画像の生成に失敗しました')});
  return()=>{active=false;if(url)URL.revokeObjectURL(url)};
 },[attempt]);
 const shareFile=preview&&typeof File==='function'?new File([preview.blob],filename,{type:'image/png'}):null;
 let canShare=false;try{canShare=!!shareFile&&!!navigator.canShare?.({files:[shareFile]})}catch{}
 const share=async()=>{
  if(!shareFile||!canShare)return;
  try{await navigator.share({files:[shareFile]});setMessage('共有メニューを開きました')}
  catch(e){if(e.name!=='AbortError')setMessage('共有できませんでした。画像の保存をお試しください。')}
 };
 return createPortal(<dialog ref={dialog} className={'info-dialog build-image-dialog'+(mobile.current?' build-image-mobile':'')+(preview?' build-image-ready':'')} aria-labelledby="build-image-title" onCancel={onClose}>
  <div className="info-heading"><h2 id="build-image-title">構築画像</h2><button ref={close} type="button" className="ghost" onClick={onClose}>閉じる</button></div>
  {!preview&&!error&&<p role="status">画像を作成中…</p>}
  {error&&<><p role="alert">{error}</p><button className="ghost" type="button" onClick={()=>setAttempt(n=>n+1)}>再試行</button></>}
  {preview&&<><img className="build-image-preview" src={preview.url} alt={name+'の構築画像'}/><div className="build-image-actions">
   {canShare&&<button className="ghost" type="button" onClick={share}>共有</button>}
   <a className="build-image-download" href={preview.url} download={filename}>PNGを保存</a>
  </div><p className="build-image-tip">{mobile.current?'横向きで見ると詳細を確認しやすくなります。画像を長押しして保存することもできます。':'PNG画像として保存できます。'}</p>{message&&<p role="status">{message}</p>}</>}
 </dialog>,document.body);
}
