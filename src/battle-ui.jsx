import React,{useState,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {types,colors} from './data.js';
import {opponentPartyEntries} from './opponent-party.js';
export function Type({type}){return <span className="type" style={{background:colors[type]}}>{types[type]}</span>}
export function AilmentEffect({status,fainted=false}){
 if(fainted||!['freeze','sleep'].includes(status))return null;
 return <div aria-hidden="true" className={'ailment-overlay ailment-'+status}>{status==='freeze'?<><i/><i/><i/><i/><i/></>:<><span>Z</span><span>z</span><span>z</span></>}</div>;
}
export function StealthRockEffect({active=false}){
 if(!active)return null;
 return <div className="stealth-rocks" title="ステルスロック" aria-label="ステルスロック"><i/><i/><i/><i/></div>;
}
export function Portrait({c,fainted=false,onInspect}){
 const [loadedId,setLoadedId]=useState(null);
 const ready=loadedId===c.id;
 const [faintId,setFaintId]=useState(null);
 const showFaint=fainted&&faintId===c.id;
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancelHold=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 const begin=e=>{if(!onInspect||e.button!==0)return;cancelHold();pressed.current=false;origin.current=[e.clientX,e.clientY];hold.current=setTimeout(()=>{pressed.current=true;onInspect(c)},500)};
 const move=e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancelHold()};
 return <div className="portrait" onPointerDown={begin} onPointerMove={move} onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold} onContextMenu={e=>e.preventDefault()} onClickCapture={e=>{if(pressed.current){e.preventDefault();e.stopPropagation();pressed.current=false}}} style={{'--accent':c.color,position:'relative',overflow:'hidden',background:'transparent',borderColor:'transparent'}}>
 
 <img key={c.id} src={`/characters/${c.id}.png`} alt={c.name} onLoad={()=>setLoadedId(c.id)} onError={()=>setLoadedId(null)} style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain',visibility:ready&&!showFaint?'visible':'hidden',filter:fainted?'grayscale(1)':'none'}}/>
 {fainted&&<img key={c.id+'-down'} src={`/characters/${c.id}_down.png`} alt={c.name+'（瀕死）'} onLoad={()=>setFaintId(c.id)} style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain',visibility:showFaint?'visible':'hidden'}}/>}
 </div>
}
export function MoveButton({m,pp,range,disabled,locked,onUse,onInspect}){
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 return <button type="button" className="move-button" disabled={disabled} aria-disabled={locked||undefined} onPointerDown={e=>{if(!onInspect||e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];hold.current=setTimeout(()=>{pressed.current=true;onInspect(m)},500)}} onPointerMove={e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()}} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(pressed.current){pressed.current=false;e.preventDefault();return}if(!locked)onUse()}}><div className="move-meta"><Type type={m.type}/>{range.label&&range.label!=='変化'&&<span className={"effect-tag "+(range.label.includes('抜群')?'effective':range.label.includes('半減')?'resisted':'ineffective')}>{range.label}</span>}{m.pp!=null&&<small className="move-pp">PP {pp}/{m.pp}</small>}</div><div className="move-name-row"><strong>{m.name}</strong></div><small className="damage-range">{range.min===null?<span className="damage-value" aria-hidden="true">&nbsp;</span>:null}{range.min!==null&&<><span className="damage-value">{range.min===0&&range.max===0?'0':`${range.min}～${range.max}`}％</span><span className="damage-suffix">ダメージ</span></>}</small></button>
}
export function OpponentPartyModal({battle,party,publicEntries,onClose}){
 const closeRef=useRef(null);
 useEffect(()=>{const previous=document.activeElement;closeRef.current?.focus();const key=e=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 const entries=publicEntries??opponentPartyEntries(battle,party);
 return createPortal(<div className="info-backdrop" onClick={onClose}><section role="dialog" aria-modal="true" aria-label="相手の構築" className="info-dialog opponent-party-dialog" onClick={e=>e.stopPropagation()}>
  <div className="info-heading"><h2>相手の構築</h2><button ref={closeRef} className="ghost" onClick={onClose}>閉じる</button></div>
  <div className="opponent-party-grid">{entries.map(({character:c,seen,fainted,hpRatio})=><div key={c.id} className={'opponent-party-card'+(seen?' appeared':'')+(fainted?' fainted':'')} aria-label={c.name+(fainted?'（ひんし）':seen?'（登場済み）':'（未登場）')}>
   <Portrait c={c} fainted={fainted}/><strong>{c.short}</strong><div className="type-list">{c.types.map(type=><Type type={type} key={type}/>)}</div>
   <div className="opponent-party-hp-slot">{hpRatio!==null&&<><small className="opponent-party-state">{`${fainted?'ひんし · ':''}${Math.ceil(hpRatio*100)}%`}</small>
    <div className="hp opponent-party-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(hpRatio*100)}><div style={{width:(hpRatio*100)+'%',background:hpRatio<.25?'#e26a6a':hpRatio<.5?'#e0b45d':'#69cf9c'}}/></div></>}</div>
  </div>)}</div>
 </section></div>,document.body);
}

export function StageMarks({stage=0}){
 const count=Math.min(6,Math.abs(Math.trunc(stage)||0));
 if(!count)return <span className="stage-neutral" aria-label="変化なし">－</span>;
 return <span className={'stage-marks '+(stage>0?'stage-up':'stage-down')} aria-label={`${stage>0?'上昇':'下降'}${count}段階`}>{Array.from({length:count},(_,i)=><span key={i}>{stage>0?'▲':'▼'}</span>)}</span>
}

export function UpdateRequiredModal({onClose}){
 const dialog=useRef(null),ok=useRef(null);
 useEffect(()=>{const el=dialog.current,previous=document.activeElement;el.showModal();ok.current?.focus();return()=>{if(el.open)el.close();previous?.focus?.()}},[]);
 return createPortal(<dialog ref={dialog} role="alertdialog" aria-labelledby="update-required-title" className="info-dialog update-notice-dialog" onCancel={e=>{e.preventDefault();onClose()}}>
  <div className="info-heading"><h2 id="update-required-title">アップデートのお知らせ</h2></div>
  <p>アップデートにより、現在の構築を使用できない可能性があります。一度リログ（ページの再読み込み）してください。</p>
  <p>再読み込み後も使用できない場合は、構築画面で使用できなくなった技や持ち物を変更してください。</p>
  <div className="surrender-actions"><button type="button" className="ghost" onClick={onClose}>閉じる</button><button ref={ok} type="button" className="primary" onClick={()=>window.location.reload()}>リログする</button></div>
 </dialog>,document.body);
}

export function RemovedMovesModal({removed,onClose}){
 const dialog=useRef(null),ok=useRef(null);
 useEffect(()=>{const el=dialog.current,previous=document.activeElement;el.showModal();ok.current?.focus();return()=>{if(el.open)el.close();previous?.focus?.()}},[]);
 return createPortal(<dialog ref={dialog} role="alertdialog" aria-labelledby="removed-moves-title" className="info-dialog update-notice-dialog" onCancel={e=>{e.preventDefault();onClose()}}>
  <div className="info-heading"><h2 id="removed-moves-title">アップデートのお知らせ</h2></div>
  <p>アップデートにより、使用できなくなった技を構築から削除しました。</p>
  <ul>{removed.map((entry,i)=><li key={i}>{entry.character}：{entry.move}</li>)}</ul>
  <p>残っている技でそのまま対戦できます。必要に応じて構築画面から技を追加してください。</p>
  <button ref={ok} type="button" className="primary update-notice-ok" onClick={onClose}>OK</button>
 </dialog>,document.body);
}
