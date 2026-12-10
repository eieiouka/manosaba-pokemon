import React,{useState,useLayoutEffect,useEffect,useCallback,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {roster,types,colors,items,struggle} from './data.js';
import {partyBuilds} from './cpu-core.js';
import {start,startSequence,resolveSequence,makeTeam,canUseMove,damageRange,isTrapped} from './battle.js';
import './style.css';
import {OnlineBattle} from './online.jsx';
import {chooseReserve,rankActions,legalActions,policyActions,cpuView} from './ai.js';
import {thinkCpu,canPrepareCpu} from './cpu-request.js';
import {draftTeam} from './cpu-draft.js';
import {strongParty} from './strong-party.js';
import {chooseForBattle} from './expert-request.js';
import {expertReserve} from './expert-cpu.js';
import {PlayerProfile} from './profile.jsx';
import {opponentPartyEntries} from './opponent-party.js';
import {MAX_STAT_POINTS,TOTAL_TRAINING_POINTS,trainingTotal,normalizeTraining,calculateTrainingStats,changeTrainingPoint,changeTrainingNature} from './training.js';
import {learnableMoves,abilityOptions,itemOptions,normalizeLoadout,normalizeTeamLoadouts,heldItemOwners,configuredMoves} from './build-loadout.js';
import {moveTypeOrder,sortMoveOptions} from './move-order.js';
import {BUILD_STORAGE_KEY,readSavedParty,resetSavedParty,isPartyReady} from './build-storage.js';
// Selection simulations run outside React's UI thread.
function selectionRequest(own,opponent,kind='recommend'){
 return new Promise(resolve=>{
  let worker,timer,done=false;
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);worker?.terminate();resolve(value)};
  try{
   worker=new Worker(new URL('./selection.worker.js',import.meta.url),{type:'module'});
   worker.onmessage=e=>finish(e.data);
   worker.onerror=()=>finish(null);
   timer=setTimeout(()=>finish(null),15000);
   worker.postMessage({own,opponent,kind});
  }catch{finish(null)}
 });
}
import {unlockAttackAudio,playAttackSound} from './sounds.js';
function randomSix(){
 const pool=[...roster];
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 return pool.slice(0,6);
}
function Type({type}){return <span className="type" style={{background:colors[type]}}>{types[type]}</span>}
function Portrait({c,fainted=false,onInspect}){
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
const statLabels=['HP','攻撃','防御','特攻','特防','素早さ'];
const stageLabels=['攻撃','防御','特攻','特防','素早さ','命中率','回避率','急所ランク'];
const stageValues=c=>[...(c.stages??[0,0,0,0,0,0]).slice(1,6),c.accuracyStage??0,c.evasionStage??0,c.critRank??0];
function StageMarks({stage=0}){
 const count=Math.min(6,Math.abs(Math.trunc(stage)||0));
 if(!count)return <span className="stage-neutral" aria-label="変化なし">－</span>;
 return <span className={'stage-marks '+(stage>0?'stage-up':'stage-down')} aria-label={`${stage>0?'上昇':'下降'}${count}段階`}>{Array.from({length:count},(_,i)=><span key={i}>{stage>0?'▲':'▼'}</span>)}</span>
}
function stageAdjusted(value,index,stage=0){
 if(index===0)return value;
 stage=Math.max(-6,Math.min(6,stage));
 return Math.max(1,Math.floor(value*(stage>=0?2+stage:2)/(stage>=0?2:2-stage)));
}
function statRange(base,index,stage=0){
 const min=index===0?base+60:Math.floor((base+5)*9/10);
 const max=index===0?base+107:Math.floor((base+52)*11/10);
 return <>{stageAdjusted(min,index,stage)}<span style={{color:"#fff"}}>～</span>{stageAdjusted(max,index,stage)}</>;
}
function ItemLabel({item,onInspect}){
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 if(!items[item])return <span className="held-item empty">持ち物なし</span>;
 return <span className="held-item" onPointerDown={e=>{if(e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];hold.current=setTimeout(()=>{pressed.current=true;onInspect(items[item])},500)}} onPointerMove={e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()}} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClickCapture={e=>{if(pressed.current){pressed.current=false;e.preventDefault();e.stopPropagation()}}}>{items[item].name}</span>
}
const hintStyle={outline:'2px solid #f9df69',outlineOffset:'-2px'};
const hintBadge={color:'#f9df69',fontWeight:800,fontSize:'0.8em',whiteSpace:'nowrap'};
function SelectionCard({c,index,full,onSelect,onInspect,onItem,recommended}){
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 const begin=e=>{if(e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];if(e.target.closest('.held-item:not(.empty)'))return;hold.current=setTimeout(()=>{pressed.current=true;onInspect(c)},500)};
 const move=e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()};
 return <button type="button" className={'card '+(index>=0?'selected':'')} style={recommended>=0?hintStyle:undefined} aria-disabled={index<0&&full} onPointerDown={begin} onPointerMove={move} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(pressed.current){pressed.current=false;e.preventDefault();return}onSelect(c.id)}}>
 <Portrait c={c}/>{recommended>=0&&<span style={{...hintBadge,position:'absolute',top:4,left:5,zIndex:1,background:'#202031e8',borderRadius:4,padding:'1px 4px'}}>AI {recommended+1}</span>}<div className="card-info"><strong>{c.name}</strong><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div><ItemLabel item={c.item} onInspect={onItem}/></div>{index>=0&&<span className="num" style={{fontSize:"var(--selection-number-size, 3.0375em)",lineHeight:1}}>{index+1}</span>}</button>
}
function MoveButton({m,pp,range,disabled,locked,onUse,onInspect,recommended}){
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 return <button type="button" className="move-button" style={recommended?hintStyle:undefined} disabled={disabled} aria-disabled={locked||undefined} onPointerDown={e=>{if(e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];hold.current=setTimeout(()=>{pressed.current=true;onInspect(m)},500)}} onPointerMove={e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()}} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(pressed.current){pressed.current=false;e.preventDefault();return}if(!locked)onUse()}}><div className="move-meta"><Type type={m.type}/>{range.label&&range.label!=='変化'&&<span className={"effect-tag "+(range.label.includes('抜群')?'effective':range.label.includes('半減')?'resisted':'ineffective')}>{range.label}</span>}{m.pp!=null&&<small className="move-pp">PP {pp}/{m.pp}</small>}</div><div className="move-name-row"><strong>{m.name}</strong>{recommended&&<span style={hintBadge}>AI ★</span>}</div><small className="damage-range">{range.min===null?<span className="damage-value" aria-hidden="true">&nbsp;</span>:null}{range.min!==null&&<><span className="damage-value">{range.min===0&&range.max===0?'0':`${range.min}～${range.max}`}％</span><span className="damage-suffix">ダメージ</span></>}</small></button>
}
function TrainingEditor({character,training,onChange}){
 const actual=calculateTrainingStats(character,training);
 const full=trainingTotal(training.points)===TOTAL_TRAINING_POINTS;
 return <div className={'training-editor'+(full?' training-full':'')}>
  <div className="training-table" role="group" aria-label="育成ポイントと性格補正">
   <div className="training-labels"><span>能力</span><span>育成ポイント</span><span>値</span><span>実数値</span><span>↑</span><span>↓</span></div>
   {statLabels.map((label,i)=><div className="training-row" key={label}><label htmlFor={`training-point-${i}`}>{label}</label><input id={`training-point-${i}`} type="range" min={0} max={MAX_STAT_POINTS} step={1} value={training.points[i]} style={{'--training-fill':`${100*training.points[i]/MAX_STAT_POINTS}%`}} onChange={e=>onChange(changeTrainingPoint(training,i,Number(e.target.value)))} aria-label={`${label}の育成ポイント`}/><output className="training-points">{training.points[i]}</output><output className="training-actual" aria-label={`${label}の実数値`}>{actual[i]}</output>{i===0?<><span className="training-na">—</span><span className="training-na">—</span></>:<>{[110,90].map(n=><button key={n} type="button" className={'nature-choice '+(n===110?'nature-up':'nature-down')} aria-label={`${label}を${n===110?'上昇':'下降'}`} aria-pressed={training.nature[i]===n} onClick={()=>onChange(changeTrainingNature(training,i,n))}>{n===110?'▲':'▼'}</button>)}</>}</div>)}
  </div>
 </div>
}
function InfoModal({character,move:initialMove,item:initialItem,itemPicker=false,occupiedItems,statusEffect,onClose,inBattle,opponent=false,analysis,builder=false,training,onTrainingChange,loadout,onLoadoutChange}){
 const [detailMove,setDetailMove]=useState(null);
 const [detailAbility,setDetailAbility]=useState(null);
 const [detailStatus,setDetailStatus]=useState(false);
 const [detailItem,setDetailItem]=useState(null);
 const [picker,setPicker]=useState(itemPicker?{kind:'item'}:null);
 const [filter,setFilter]=useState('all'),[query,setQuery]=useState('');
 const pool=picker?.kind==='move'?sortMoveOptions(learnableMoves(character)):[];
 const fold=value=>value.trim().normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,k=>String.fromCharCode(k.charCodeAt(0)-96));
 const candidates=pool.filter(m=>fold(m.name).includes(fold(query))&&(filter==='all'||filter===m.type||filter===m.category||
   (filter==='stab'&&character.types.includes(m.type)&&m.category!=='status')));
 const item=initialItem??detailItem;
 const move=initialMove??detailMove;
 const currentMoves=builder&&character?configuredMoves(character,loadout):character?.moves;
 const currentAbility=builder&&character?abilityOptions(character).find(a=>a.name===loadout?.ability)??abilityOptions(character)[0]:null;
 const nested=!!(detailStatus||detailMove||detailAbility||detailItem||picker&&!itemPicker);
 const goBack=()=>{if(detailStatus)setDetailStatus(false);else if(detailMove)setDetailMove(null);else if(detailAbility)setDetailAbility(null);else if(detailItem)setDetailItem(null);else if(picker&&!itemPicker)setPicker(null);else onClose()};
 const chooseMove=m=>{if(!loadout||picker?.kind!=='move')return;const names=[...loadout.moves];if(names.some((n,i)=>n===m.name&&i!==picker.index))return;names[picker.index]=m.name;onLoadoutChange({...loadout,moves:names});setPicker(null)};
 const chooseAbility=a=>{onLoadoutChange({...loadout,ability:a.name});setPicker(null)};
 const chooseItem=i=>{if(i.id!==null&&occupiedItems?.has(i.id))return;onLoadoutChange({...loadout,item:i.id});onClose()};
 const [statTab,setStatTab]=useState('base');
 const closeRef=useRef(null),infoScrollRef=useRef(null),moveDetailOrigin=useRef(null);
 const openMoveDetail=(m,e)=>{
  moveDetailOrigin.current={name:m.name,scrollTop:infoScrollRef.current?.scrollTop??0};
  setDetailMove(m);
 };
 useLayoutEffect(()=>{
  const dialog=infoScrollRef.current;
  if(!dialog)return;
  if(detailMove&&picker?.kind==='move'){
   dialog.scrollTop=0;
   return;
  }
  if(!detailMove&&!detailStatus&&picker?.kind==='move'&&moveDetailOrigin.current){
   const {name,scrollTop}=moveDetailOrigin.current;
   moveDetailOrigin.current=null;
   const button=Array.from(dialog.querySelectorAll('button[data-move-detail]')).find(b=>b.dataset.moveDetail===name);
   button?.focus({preventScroll:true});
   dialog.scrollTop=scrollTop;
  }
 },[detailMove,detailStatus,picker]);
 useEffect(()=>{const previous=document.activeElement;closeRef.current?.focus();return()=>previous?.focus?.()},[]);
 useEffect(()=>{const key=e=>{if(e.key==='Escape')goBack()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[detailStatus,detailMove,detailAbility,detailItem,picker,itemPicker,onClose]);
 const title=statusEffect||detailStatus?'千里眼状態':analysis?'AIの判断根拠':item?item.name:move?move.name:detailAbility?detailAbility.name:picker?picker.kind==='move'?'技を変更':picker.kind==='item'?'持ち物を変更':'特性を変更':character?character.name:'How to play';
 return createPortal(<div className="info-backdrop" onClick={onClose}><section ref={infoScrollRef} role="dialog" aria-modal="true" aria-label={title} className={'info-dialog'+(builder?' builder-info':'')} onClick={e=>e.stopPropagation()}>
 <div className="info-heading"><h2>{title}</h2><button ref={closeRef} className="ghost" onClick={goBack}>{nested?'戻る':'閉じる'}</button></div>
 {statusEffect||detailStatus?<><h3>状態の効果</h3><p>千里眼状態になった魔法少女は、相手の技に身代わりを貫通される。どちらかが交代すると解除される。</p></>:analysis?<><p>{analysis.intro}</p>{analysis.rows.map((row,i)=><div key={i} style={{marginTop:12,borderTop:'1px solid #49445d',paddingTop:8}}><h3 style={{color:'#f9df69'}}>{row.title}</h3>{row.lines.map((line,j)=><p key={j}>{line}</p>)}</div>)}</>:item?<><h3>持ち物の効果</h3><p>{item.description}</p></>:move?<><div className="type-list"><Type type={move.type}/><span>{move.category==='physical'?'物理':move.category==='status'?'変化':'特殊'}</span></div><dl className="stats-list move-stats"><div><dt>威力</dt><dd>{move.fixedDamage?'固定'+move.fixedDamage:move.power||'－'}</dd></div><div><dt>命中</dt><dd>{move.category==='status'&&!move.sleep&&!move.paralyze&&!move.taunt&&!move.confuse&&!move.toxic&&!move.ignite&&!move.encore?'－':move.accuracy??'－'}</dd></div><div><dt>PP</dt><dd>{move.pp??'－'}</dd></div></dl><h3>技の効果</h3><p>{(move.priority??(move.name==='かげうち'?1:0))>0&&!/^優先度\+\d/.test(move.description??'')?`優先度+${move.priority??1}。`:''}{move.clairvoyance?<>{move.description.split('千里眼状態')[0]}<button type="button" className="status-detail-link" onClick={()=>setDetailStatus(true)}>千里眼状態</button>{move.description.split('千里眼状態')[1]}</>:move.description??(move.name==='かげうち'?'相手より先に攻撃する。':move.name==='サイコカッター'?'急所に当たりやすい攻撃。':'相手に'+(move.category==='physical'?'物理':'特殊')+'ダメージを与える。')}</p></>:detailAbility?<><h3>特性の効果</h3><p>{detailAbility.description??'特性の効果はありません。'}</p></>:picker?<>
 <p>{picker.kind==='move'?(currentMoves[picker.index]?`${currentMoves[picker.index].name}と入れ替える技を選んでください。`:'覚える技を選んでください。'):picker.kind==='item'?`${character.name}の持ち物を選んでください。`:'使用する特性を選んでください。'}</p>
 {picker.kind==='move'&&<div className="move-filters">
  <input type="search" placeholder="技名で検索" aria-label="技名で検索" value={query} onChange={e=>setQuery(e.target.value)}/>
  <select aria-label="技の絞り込み" value={filter} onChange={e=>setFilter(e.target.value)}>
   <option value="all">すべて</option><option value="stab">タイプ一致</option>
   <option value="physical">物理</option><option value="special">特殊</option><option value="status">変化</option>
   <optgroup label="タイプ">{moveTypeOrder.filter(k=>pool.some(m=>m.type===k)).map(k=><option value={k} key={k}>{types[k]}</option>)}</optgroup>
  </select>
  <output>{candidates.length} / {pool.length} 技</output>
 </div>}
 {picker.kind==='move'&&!candidates.length&&<p>条件に合う技がありません。</p>}
 <div className="loadout-options">{picker.kind==='move'?candidates.map(m=>{const equipped=currentMoves.findIndex(x=>x?.name===m.name),current=equipped===picker.index;return <div className={'loadout-option'+(current?' current':'')} key={m.name}><button className="loadout-select" disabled={equipped>=0&&!current} onClick={()=>chooseMove(m)}><Type type={m.type}/><span className="move-option-name"><strong>{m.name}</strong><span>{m.category==='physical'?'物理':m.category==='special'?'特殊':'変化'}{m.fixedDamage?' ・ 固定 '+m.fixedDamage:m.power?' ・ 威力 '+m.power:''}{m.category!=='status'&&character.types.includes(m.type)?' ・ 一致':''}</span></span>{equipped>=0&&<small>{current?'選択中':'習得済み'}</small>}</button><button className="ghost loadout-detail" data-move-detail={m.name} onClick={()=>openMoveDetail(m)} aria-label={`${m.name}の詳細`}>詳細</button></div>}):picker.kind==='item'?itemOptions().map(i=><div className={'loadout-option'+(i.id===loadout.item?' current':'')} key={i.id??'none'}><button className="loadout-select" disabled={i.id!==null&&occupiedItems?.has(i.id)} onClick={()=>chooseItem(i)}><strong>{i.name}</strong>{i.id===loadout.item?<small>選択中</small>:occupiedItems?.has(i.id)?<small>{occupiedItems.get(i.id)}が使用中</small>:null}</button>{i.id!==null&&<button className="ghost loadout-detail" onClick={()=>setDetailItem(i)} aria-label={`${i.name}の詳細`}>詳細</button>}</div>):abilityOptions(character).map(a=><div className={'loadout-option'+(a.name===loadout.ability?' current':'')} key={a.name}><button className="loadout-select" onClick={()=>chooseAbility(a)}><strong>{a.name}</strong>{a.name===loadout.ability&&<small>選択中</small>}</button><button className="ghost loadout-detail" onClick={()=>setDetailAbility(a)} aria-label={`${a.name}の詳細`}>詳細</button></div>)}</div>
 </>:character?<><div className="info-character"><Portrait c={character}/><div className="info-character-meta"><div className="type-list">{character.types.map(t=><Type key={t} type={t}/>)}</div>{inBattle&&<span className={"held-item"+(opponent&&!character.revealedItem?" empty":!character.item?" spent":"")}>{opponent&&!character.revealedItem?"？？？":items[opponent?character.revealedItem:(character.item??character.initialItem)]?.name??"持ち物なし"}</span>}</div>{builder?<BuilderPressButton className="ability-info-button" onClick={()=>setDetailAbility(currentAbility)} onHold={()=>setPicker({kind:'ability'})}><small>特性</small><strong>{currentAbility?.name??'なし'}</strong></BuilderPressButton>:<div className="ability-info-button"><small>特性</small><strong>{opponent&&!character.revealedAbility?'？？？':character.ability??'なし'}</strong></div>}</div>
 {!builder&&<div className="ability-description"><p>{opponent&&!character.revealedAbility?'？？？':character.abilityDescription??'特性の効果はありません。'}</p></div>}
 <div className="character-moves" aria-label="技一覧">{Array.from({length:4},(_,i)=>{const m=opponent?currentMoves[character.revealedMoves?.[i]]:currentMoves[i];const openMovePicker=()=>{moveDetailOrigin.current=null;setFilter('all');setQuery('');setPicker({kind:'move',index:i})};return builder?<BuilderPressButton key={i} className={'character-move'+(!m?' empty':'')} aria-label={m?undefined:`技${i+1}を選ぶ`} onClick={()=>m?setDetailMove(m):openMovePicker()} onHold={openMovePicker}>{m?<><Type type={m.type}/><strong>{m.name}</strong></>:<strong>技を選ぶ</strong>}</BuilderPressButton>:<button type="button" key={i} className="character-move" disabled={!m} onClick={()=>m&&setDetailMove(m)}>{m?<><Type type={m.type}/><strong>{m.name}</strong></>:<strong>？？？</strong>}</button>})}</div>
 {builder&&<div className="loadout-hint">技は{learnableMoves(character).length}種類から4つ選択。空欄はタップ、変更は長押し</div>}
 <div className="stat-tabs" role="group" aria-label="能力表示">{(builder?[['base','種族値'],['actual','実数値（育成）']]:[['base','種族値'],['actual','実数値'],['stage','能力変化']]).map(([id,label])=><button key={id} type="button" aria-pressed={statTab===id} className={statTab===id?'active':''} onClick={()=>setStatTab(id)}>{label}</button>)}</div>
 {builder&&statTab==='actual'&&training?<TrainingEditor character={character} training={training} onChange={onTrainingChange}/>:<dl className={'stats-list '+(statTab==='stage'?'stage-list':'')}>{(statTab==='stage'?stageLabels:statLabels).map((label,i)=><div key={label}><dt>{label}</dt><dd style={statTab==='actual'?{color:'#f48bbd',...(opponent?{whiteSpace:'nowrap'}:{})}:undefined}>{statTab==='base'?character.base[i]:statTab==='actual'?(opponent?statRange(character.base[i],i,character.stages?.[i]??0):stageAdjusted((character.stats??makeTeam([character.id])[0].stats)[i],i,character.stages?.[i]??0)):<StageMarks stage={stageValues(character)[i]??0}/>}</dd></div>)}</dl>}</>:<>
 {builder?<><h3>構築</h3><p>13人から6人を選び、構築を保存します。選んだキャラを長押しすると構築から外せます。</p><h3>育成・ステータスの確認</h3><p>選んだキャラをタップすると育成画面が開きます。「実数値（育成）」では各能力の育成ポイントを最大32、合計66まで割り振れます。▲▼で性格補正を選び、選択済みのボタンを再度押すと補正なしになります。</p><h3>技・特性の変更</h3><p>空の技枠をタップすると、覚える技を選べます。習得済みの技や特性はタップで効果を確認し、長押しで変更できます。6人全員の技を4つ選ぶと構築を保存できます。</p><h3>持ち物の変更</h3><p>キャラの下に表示された持ち物名をタップすると効果を確認でき、長押しすると候補から変更できます。同じ持ち物はチーム内で重複できません。</p><h3>構築リセット</h3><p>確認画面で「はい」を押すと、選んだメンバー・全員の持ち物・技・育成設定と保存済みの構築をすべて消します。</p></>:<>{inBattle?<><h3>毎ターンの行動</h3><p>技を選ぶか、控えの魔法少女に交代します。基本的に素早さの高い側から行動しますが、先制技や交代は優先されます。</p>
 <h3>勝利条件</h3><p>魔法少女のHPが0になると倒れ、控えと交代します。相手の3人を全員倒すと勝利です。</p><h3>技の確認</h3><p>技ボタンを長押しすると、威力・命中・効果を確認できます。</p></>:<><h3>選出</h3><p>6人の魔法少女から、バトルに参加させる3人を選びます。1人目に選んだ魔法少女が最初に場に出ます。</p></>}
 {!inBattle&&<><h3>持ち物の確認</h3><p>持ち物名を長押しすると、効果を確認できます。</p></>}<h3>ステータスの確認</h3><p>{inBattle?'立ち絵を長押しすると、魔法少女の種族値・実数値・能力変化を確認できます。':'キャラの選出カードを長押しすると、魔法少女の種族値・実数値・能力変化を確認できます。'}</p></>}
 </>}
 </section></div>,document.body)
}
// Tactical fallback used only while the learned selection table is unavailable.
function quickSelection(own,opponent){
 const a=makeTeam(own),b=makeTeam(opponent);
 const rows=a.map(c=>({id:c.id,direct:b.map(d=>{
  const s={teams:[[c],[d]],active:[0,0],turn:1,winner:null,psychicTerrain:0,gravity:0,trickRoom:0};
  const best=side=>rankActions(s,side).find(x=>x.action.kind==='move')?.score??0;
  return {id:d.id,margin:Math.min(2,best(0))-Math.min(2,best(1))};
 })})).map(x=>({...x,score:x.direct.reduce((sum,d)=>sum+d.margin,0)})).sort((x,y)=>y.score-x.score);
 const team=rows.slice(0,3).map(x=>x.id);
 return {team,provisional:true,direct:rows[0].direct,rows};
}
function SelectionTimer({onExpire}){
 const [seconds,setSeconds]=useState(60);
 useEffect(()=>{
  const deadline=Date.now()+60000;
  const tick=()=>{const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));setSeconds(remaining);if(remaining===0){clearInterval(timer);/* 自動選出は一時停止中：再開時は onExpire() を呼ぶ */}};
  const timer=setInterval(tick,200);
  return()=>clearInterval(timer);
 },[onExpire]);
 return <div className="selection-heading"><span>3体選んでください</span><span className="selection-timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span></div>
}
function BattleTimer({busy,turn}){
 const limit=60;
 const [seconds,setSeconds]=useState(limit);
 useEffect(()=>{
  if(busy)return;
  setSeconds(limit);
  const deadline=Date.now()+limit*1000;
  const timer=setInterval(()=>{const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));setSeconds(remaining);if(remaining===0)clearInterval(timer)},200);
  return()=>clearInterval(timer);
 },[busy,limit]);
 return <time className="battle-timer" aria-label="残り時間">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</time>;
}
function OpponentPartyModal({battle,party,onClose}){
 const closeRef=useRef(null);
 useEffect(()=>{const previous=document.activeElement;closeRef.current?.focus();const key=e=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 const entries=opponentPartyEntries(battle,party);
 return createPortal(<div className="info-backdrop" onClick={onClose}><section role="dialog" aria-modal="true" aria-label="相手の構築" className="info-dialog opponent-party-dialog" onClick={e=>e.stopPropagation()}>
  <div className="info-heading"><h2>相手の構築</h2><button ref={closeRef} className="ghost" onClick={onClose}>閉じる</button></div>
  <div className="opponent-party-grid">{entries.map(({character:c,seen,fainted,hpRatio})=><div key={c.id} className={'opponent-party-card'+(seen?' appeared':'')+(fainted?' fainted':'')} aria-label={c.name+(fainted?'（ひんし）':seen?'（登場済み）':'（未登場）')}>
   <Portrait c={c} fainted={fainted}/><strong>{c.short}</strong><div className="type-list">{c.types.map(type=><Type type={type} key={type}/>)}</div>
   <div className="opponent-party-hp-slot">{hpRatio!==null&&<><small className="opponent-party-state">{`${fainted?'ひんし · ':''}${Math.ceil(hpRatio*100)}%`}</small>
    <div className="hp opponent-party-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(hpRatio*100)}><div style={{width:(hpRatio*100)+'%',background:hpRatio<.25?'#e26a6a':hpRatio<.5?'#e0b45d':'#69cf9c'}}/></div></>}</div>
  </div>)}</div>
 </section></div>,document.body);
}
function SurrenderModal({onConfirm,onClose}){
 const cancelRef=useRef(null);
 useEffect(()=>{const previous=document.activeElement;cancelRef.current?.focus();const key=e=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 return createPortal(<div className="info-backdrop" onClick={onClose}><section role="alertdialog" aria-modal="true" aria-label="降参の確認" className="info-dialog surrender-dialog" onClick={e=>e.stopPropagation()}>
  <div className="info-heading"><h2>降参しますか？</h2></div><p>降参すると、この対戦は敗北になります。</p>
  <div className="surrender-actions"><button ref={cancelRef} className="ghost" onClick={onClose}>キャンセル</button><button type="button" className="surrender-confirm" onClick={onConfirm}>降参する</button></div>
 </section></div>,document.body);
}
function playerParty(useSaved){
 const saved=useSaved&&readSavedParty();
 if(!saved||!isPartyReady(saved))return randomSix();
 return saved.ids.map(id=>{
  const c=roster.find(c=>c.id===id),training=saved.training[id],loadout=saved.loadouts[id];
  return {...c,...training,stats:calculateTrainingStats(c,training),ability:loadout.ability,item:loadout.item,moves:configuredMoves(c,loadout)};
 });
}
function BattleApp({onTitle,useSaved}){
 const [gameScale,setGameScale]=useState(1);
 const [info,setInfo]=useState(null);
 const closeInfo=useCallback(()=>setInfo(null),[]);
 const inspect=useCallback((c,opponent=false)=>setInfo({character:c,opponent}),[]);
 useLayoutEffect(()=>{const resize=()=>setGameScale(Math.min(1,window.innerWidth/920,window.innerHeight/640));resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 const [parties,setParties]=useState(()=>[playerParty(useSaved),strongParty()]);
 const [selected,setSelected]=useState([]),[battle,setBattle]=useState(null),[tab,setTab]=useState('move');
 const expireSelection=useCallback(()=>setBattle(b=>b??startSequence(parties[0].slice(0,3).map(c=>c.id),draftTeam(parties[0],parties[1]),parties.map(p=>p.map(c=>c.id)),{playerBuilds:partyBuilds(parties[0]),cpuBuilds:partyBuilds(parties[1])}).at(-1).state),[parties]);
 const toggle=id=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):s.length<3?[...s,id]:s);
 const [busy,setBusy]=useState(false);
 const [selectionHint,setSelectionHint]=useState(null),[selectionDetail,setSelectionDetail]=useState(null),[actionHint,setActionHint]=useState(null);
 useEffect(()=>{let current=true;const p=parties.map(team=>team.map(c=>c.id));const quick=quickSelection(p[0],p[1]);setSelectionDetail(quick);setSelectionHint(quick.team);selectionRequest(p[0],p[1]).then(detail=>{if(!current)return;if(detail?.team.length===3){setSelectionHint(detail.team);setSelectionDetail(detail)}else setSelectionDetail({...quick,provisional:false,limited:true})}).catch(()=>{if(current)setSelectionDetail({...quick,provisional:false,limited:true})});return()=>{current=false}},[parties]);
 useEffect(()=>{let current=true;setActionHint(null);if(!battle||busy||battle.winner!==null)return;
  const own=battle.teams[0][battle.active[0]];
  if(!own.hp||battle.pendingSwitch){const list=battle.teams[0].map((c,i)=>c.hp&&i!==battle.active[0]?i:-1).filter(i=>i>=0);const index=chooseReserve(battle,0,list);if(index!=null)setActionHint({state:battle,actions:[{kind:'switch',index,detail:{method:'forced'}}]});return;}
  const mirror={...battle,teams:[battle.teams[1],battle.teams[0]],active:[battle.active[1],battle.active[0]],stealthRock:[...(battle.stealthRock??[false,false])].reverse(),preview:battle.preview?[battle.preview[1],battle.preview[0]]:null};
  const legal=legalActions(battle,0);
  const valid=a=>legal.some(x=>x.kind===a?.kind&&x.index===a?.index);
  const allowed=policyActions(mirror,1,legal,cpuView(mirror));
  const ranked=rankActions(mirror,1).find(x=>valid(x.action)&&allowed.some(a=>a.kind===x.action.kind&&a.index===x.action.index));const fallback=ranked?{...ranked.action,detail:{method:'quick',value:ranked.score}}:allowed[0];
  if(fallback)setActionHint({state:battle,actions:[fallback]});
  const accept=actions=>{const hints=(Array.isArray(actions)?actions:[]).filter(valid);if(current&&hints.length)setActionHint({state:battle,actions:hints})};
  const controller=new AbortController();
  thinkCpu(mirror,true,accept,{signal:controller.signal}).then(actions=>{
   if(!current)return;
   if(Array.isArray(actions)&&actions.some(valid))accept(actions);
   else if(fallback)setActionHint({state:battle,actions:[{...fallback,detail:{...fallback.detail,method:'quickFinal'}}]});
  });return()=>{current=false;controller.abort()};
 },[battle,busy]);
 const [abilityNotice,setAbilityNotice]=useState(null);
 const [itemNotice,setItemNotice]=useState(null);
 const [statNotice,setStatNotice]=useState(null);
 const busyRef=useRef(false),playbackTimer=useRef(null),cpuThinkRef=useRef(null);
 const prepareCpu=state=>{
  if(!canPrepareCpu(state)){cpuThinkRef.current=null;return;}
  if(cpuThinkRef.current?.state!==state)cpuThinkRef.current={state,promise:chooseForBattle(state)};
 };
 useEffect(()=>()=>clearTimeout(playbackTimer.current),[]);
 useEffect(()=>{
  if(!busy)prepareCpu(battle);
 },[battle,busy]);
 const act=async(action)=>{
  if(busyRef.current||!battle)return;
  unlockAttackAudio();
  busyRef.current=true;setBusy(true);
  const cpuAction=battle.pendingSwitch||!battle.teams[0][battle.active[0]].hp?undefined:await (cpuThinkRef.current?.state===battle?cpuThinkRef.current.promise:chooseForBattle(battle));
  const steps=resolveSequence(battle,action,Math.random,{opponentAction:cpuAction?{kind:cpuAction.kind,index:cpuAction.index}:undefined,cpuChooseSwitch:expertReserve,exactActions:true});
  if(!steps.length){busyRef.current=false;setBusy(false);return;}
  prepareCpu(steps.at(-1).state);
  busyRef.current=true;setBusy(true);if(canPrepareCpu(battle))setTab('move');
  const play=i=>{
   if(i>=steps.length){if(canPrepareCpu(steps.at(-1).state))setTab('move');busyRef.current=false;setBusy(false);setAbilityNotice(null);setItemNotice(null);setStatNotice(null);return}
   // Retain the switch panel during Hiro's revival before pendingSwitch is set.
   if(!steps[i].state.teams[0][steps[i].state.active[0]].hp||steps[i].state.pendingSwitch)setTab('switch');
   setBattle(steps[i].state);setAbilityNotice(steps[i].ability??null);setItemNotice(steps[i].itemNotice??null);setStatNotice(steps[i].statNotice??null);
   if(steps[i].sound)playAttackSound(steps[i].sound);
   playbackTimer.current=setTimeout(()=>play(i+1),steps[i].delay);
  };
  play(0);
 };
 const beginBattle=async()=>{if(battle||busyRef.current)return;unlockAttackAudio();busyRef.current=true;setBusy(true);const preview=parties.map(p=>p.map(c=>c.id));const steps=startSequence(selected,draftTeam(preview[0],parties[1]),preview,{playerBuilds:partyBuilds(parties[0]),cpuBuilds:partyBuilds(parties[1])});prepareCpu(steps.at(-1).state);const play=i=>{if(i>=steps.length){setAbilityNotice(null);setItemNotice(null);setStatNotice(null);busyRef.current=false;setBusy(false);return}const step=steps[i];setBattle(step.state);setAbilityNotice(step.ability??null);setItemNotice(step.itemNotice??null);setStatNotice(step.statNotice??null);if(step.sound)playAttackSound(step.sound);playbackTimer.current=setTimeout(()=>play(i+1),step.delay)};play(0)};
 const surrender=()=>{
  closeInfo();if(!battle||busyRef.current||battle.winner!==null)return;
  cpuThinkRef.current=null;setActionHint(null);
  setBattle({...battle,winner:1,pendingSwitch:null,logs:[...battle.logs,'降参しました。']});
  unlockAttackAudio();playAttackSound('defeat');
 };
 const reset=()=>{setInfo(null);setParties([playerParty(useSaved),strongParty()]);setBattle(null);setSelected([]);setTab('move')};
 const active=battle?.teams.map((t,i)=>t[battle.active[i]]);
 const trapped=!!battle&&!battle.pendingSwitch&&isTrapped(battle,0);
 const hints=!busy&&actionHint?.state===battle?actionHint.actions:[];
 const switchHints=trapped?[]:hints.filter(a=>a.kind==='switch').map(a=>a.index);
 const moveHints=hints.filter(a=>a.kind==='move').map(a=>a.index);
 function selectionStory(plan,team,enemy){
 const name=id=>roster.find(c=>c.id===id)?.short??id;
 const role=id=>{const c=roster.find(c=>c.id===id),ms=c?.moves??[];
  if(id==='ema')return '終盤にまじょごろしで一掃';
  if(ms.some(x=>x.baton))return '能力を上げてバトンタッチで繋ぐ';
  if(ms.some(x=>x.clairvoyance))return 'せんりがんと身代わりで積み、つけあがるで突破';
  if(ms.some(x=>x.sleep)&&c?.ability==='サイコメイカー')return 'サイコフィールドを張り、眠りや交代技で後続を支援';
  if(ms.some(x=>x.toxic)&&ms.some(x=>x.recover))return '毒と回復で相手を削る';
  if(ms.some(x=>x.dance||x.swordsDance||x.calmMind))return '能力を積んで攻撃で突破';
  if(ms.some(x=>x.rest||x.recover||x.amnesia))return '回復や耐久を活かして受け回す';
  if(ms.some(x=>x.drain))return '攻撃しながら回復して押し切る';
  if(ms.some(x=>x.pivot))return '攻撃しながら交代して対面を整える';
  return '有利な対面を作って攻撃する';
 };
 if(!plan?.direct)return ['選出の計算中です。'];
 if(plan.provisional||plan.limited){
  const good=plan.direct.filter(x=>x.margin>.05).map(x=>name(x.id)),bad=plan.direct.filter(x=>x.margin<=.05).map(x=>name(x.id));
  return [(plan.limited?'簡易評価：':'暫定：')+name(team[0])+'を先発に。'+(good.length?good.join('・')+'には攻防の簡易評価で優勢。':'明確な優勢対面はまだありません。')+(bad.length?' 苦手候補は'+bad.join('・')+'。':''),
   '控えは'+team.slice(1).map(id=>name(id)+'（'+role(id)+'）').join('・')+'。'+(plan.limited?'':'交代先と相手の選出を調べています。'),
   plan.limited?'詳細解析は取得できなかったため、見せ合いの簡易評価を表示しています。':'詳細な対面シミュレーションが終わり次第、この解説を自動更新します。'];
 }
 const lines=[],opponent=plan.opponentTeams?.[0]?.team;
 if(opponent?.length){lines.push('相手の構成を見ると、'+opponent.map(name).join('・')+'の選出が有力だと予想。先発は'+name(opponent[0])+'で'+role(opponent[0])+'、後続の'+name(opponent[1])+'は'+role(opponent[1])+'、'+name(opponent[2])+'は'+role(opponent[2])+'展開を警戒します。');if(plan.opponentTeams[1])lines.push('別の選出なら'+plan.opponentTeams[1].team.map(name).join('・')+'もあり得ます。');}
 else lines.push('相手の選出表が未取得のため、見せ合いの6人全体から対面と引き先を考えます。');
 const good=plan.direct.filter(x=>x.score>.5).sort((a,b)=>b.score-a.score).map(x=>name(x.id)),bad=plan.direct.filter(x=>x.score<=.5).map(x=>name(x.id));
 lines.push('こちらは'+name(team[0])+'を先発に。'+(good.length?good.join('・')+'に対面勝ちが見込める（6人中'+good.length+'人）。':'明確な対面有利は見つかっていない。')+(bad.length?' 苦手なのは'+bad.join('・')+'。':''));
 let assignment=new Map();if(plan.cover.length===2){const [a,b]=plan.cover;const options=a.options.flatMap(x=>b.options.map(y=>[x,y])).filter(([x,y])=>x.reserve!==y.reserve&&x.score>.5&&y.score>.5&&x.entry>=.75&&y.entry>=.75).sort((a,b)=>(b[0].score+b[1].score)-(a[0].score+a[1].score));if(options.length){assignment.set(a.id,options[0][0]);assignment.set(b.id,options[0][1]);}}
 for(const x of plan.cover){const best=assignment.get(x.id)??x.options.find(y=>y.score>.5&&y.entry>=.75);if(best)lines.push(name(x.id)+'が出てきたら'+name(best.reserve)+'に引くプラン。交代で攻撃を受けた後も勝ちを見込めるので、'+name(team[0])+'を温存できます。');else lines.push(name(x.id)+'に安定して引ける控えは見つかりませんでした。'+name(x.options[0]?.reserve)+'が候補ですが、無理な交代は避けたい対面です。');}
 lines.push('勝ち筋は'+name(team[0])+'で有利対面を取り、苦手な相手には控えを合わせること。'+team.slice(1).map(id=>name(id)+'は'+role(id)).join('。')+'。');
 if(!plan.strict)lines.push('4体に対面勝ち＋苦手2体の引き先という条件を満たす候補が見つからなかったため、カバーを優先して選びました。');
 lines.push('対面と引き先は各6回の簡易シミュレーションによる目安。相手の実際の選出や行動は未確定です。');
 return lines;
}
 const analysis=(!battle?{intro:'相手の6人を見て、先発が4人以上に対面勝ちできるか、苦手な相手に控えを合わせられるかを調べています。',rows:selectionHint?[{title:selectionHint.map(id=>roster.find(c=>c.id===id)?.short??id).join(' → '),lines:selectionStory(selectionDetail,selectionHint,parties[1])}]:[]}:{intro:'相手の未判明の控えを推測したAIの評価です。予測は確定した勝率ではありません。',rows:hints.map(a=>{
 const d=a.detail??{},name=a.kind==='switch'?'交代：'+battle.teams[0][a.index]?.name:(a.index<0?struggle:active[0].moves[a.index])?.name;
 const lines=[];
 if(d.method==='learned'){
  if(d.provisional)lines.push('暫定の探索結果（'+d.samples+'サンプル）。追加探索で更新します。');
  else if(d.limited)lines.push('短時間探索の結果（'+d.samples+'サンプル）。詳細探索の結果を取得できなかったため、この範囲で判断しています。');
  const h=d.hypotheses,other=d.alternative;
  const target=active[1].short,action=a.kind==='switch'?battle.teams[0][a.index].short+'に引く':name+'を選ぶ';
  const choices=d.opponentChoices??[];
  if(choices.length){const switchOptions=choices.filter(x=>x.label.startsWith('交代：')),stay=choices.filter(x=>!x.label.startsWith('交代：'));
   const first=choices[0];lines.push(first.label.startsWith('交代：')?'相手は'+target+'を下げて'+first.label.slice(3)+'に引く展開を最も警戒しています。':'相手は'+target+'で突っ張り、「'+first.label+'」を打つ展開を最も警戒しています。');
   if(first.label.startsWith('交代：')&&stay.length)lines.push('ただし、居座って「'+stay[0].label+'」を打ってくる可能性も考慮。');
   else if(!first.label.startsWith('交代：')&&switchOptions.length)lines.push('交代されるなら'+switchOptions.map(x=>x.label.slice(3)).join('・')+'が候補。');
   else if(stay.length>1)lines.push('居座りの別択として「'+stay[1].label+'」も想定しています。');
  }
  for(const x of d.branches??[]){
   const opening=x.label.startsWith('交代：')?'相手が'+x.label.slice(3)+'に引いてくるなら':'相手が'+target+'で「'+x.label+'」を選ぶなら';
   const example=x.examples?.[0];const balance=x.foeHp+x.ownHp;
   const reason=x.foeLoss>.55?'相手を倒せる展開が多い':x.ownLoss>.55?'こちらが倒される危険がある':balance>.12?'こちらがHPの削り合いで有利':balance<-.12?'HPの削り合いでは不利':'削り合いはほぼ互角';
   let result=opening+'、'+action+'ことで'+reason+'と予想。';
   if(example)result+=' 例：'+example+'。';
   if(x.alternative){const z=x.alternative;if(x.value-z.value>.08)result+=' この展開では「'+z.label+'」よりも有利です。';else if(z.value-x.value>.08)result+=' この展開だけなら「'+z.label+'」の方が良いですが、他の相手の行動も含めて判断しています。';}
   if(x.followup)result+=' その後の一例は'+x.followup.replace('の次の行動候補：','で「')+'」。';
   lines.push(result);
  }
  if(other){if(d.foeHp-other.foeHp>.15)lines.push('「'+other.label+'」より相手を削りやすいため、'+action+'方を推奨。');if(d.ownHp-other.ownHp>.15)lines.push('「'+other.label+'」より味方のHPを温存しやすいため、'+action+'方を推奨。');if(d.ownHp-other.ownHp<-.15)lines.push('ただし「'+other.label+'」より味方のHPを消耗する見込みです。');}
  if(h){lines.push('相手は'+h.known.join('・')+'まで判明。控えは'+h.possible+'通り中'+h.sampled+'通りを試しました。'+(h.teams?.[0]?.team!=='未判明なし'?'今回想定した控えの例：'+h.teams.map(x=>x.team).join('／')+'。':'')+'現時点では均等に試しており、相手の控えを断定するものではありません。');}
  if(d.nextPlan?.length)lines.push('次のターンは「'+d.nextPlan.join('」か「')+'」で繋ぐ展開もあり、実際の行動を見て再評価します。');
  if(d.alternatives?.length)lines.push('比較した候補：'+d.alternatives.slice(0,4).map(x=>x.label).join('、')+'。');
  if(d.gap>.001)lines.push('この手と最善候補は評価が近いので、どちらも有力です。');
 }else if(d.method==='ananToxic'){
  lines.push('推奨行動割合：'+(d.probability*100).toFixed(1)+'％（勝率ではありません）。アンアンは'+d.depth+'ターン先まで、猛毒の累積ダメージ・回復・PP・相手の交代を比較しています。');
  const m=a.kind==='move'?active[0].moves[a.index]:null;
  if(m?.toxic)lines.push('先に猛毒を入れ、その後は守るとなまけるでターンを稼ぐプランです。');
  else if(m?.protect)lines.push('守るで攻撃を防ぎながら、猛毒のダメージと自身の回復で有利を広げる展開を評価しました。');
  else if(m?.recover)lines.push('なまけるでHPを確保して、猛毒のダメージが増えるまで粘るプランです。');
  else if(m?.puppet)lines.push('猛毒で粘る場合と比較して、操り人形で攻撃する展開を有力と評価しました。');
  else if(a.kind==='switch')lines.push('アンアンを温存し、控えで対応する展開を評価しました。');
  if(d.provisional)lines.push('暫定結果です。乱数サンプルを追加して再評価します。');
 }else if(d.method==='noaBurn'){
  lines.push('推奨行動割合：'+(d.probability*100).toFixed(1)+'％（勝率ではありません）。ノアは'+d.depth+'ターン先まで、熱湯のやけど成功・失敗とその後の攻防を比較しています。');
  const m=a.kind==='move'?active[0].moves[a.index]:null;
  if(m?.burnChance)lines.push('熱湯でやけどを狙います。物理火力を落とし、状態異常になれば液体操作の威力も2倍になります。');
  else if(m?.liquidControl)lines.push('この場面はやけどを狙うより液体操作で攻撃する展開を評価。状態異常時の威力2倍や、草・水への抜群も考慮しています。');
  else if(m?.rest)lines.push('HPを回復して、次の攻撃ややけどを狙う余裕を作るプランです。');
  else if(m?.amnesia)lines.push('特殊攻撃への耐久を上げて、以降の対面を有利にするプランです。');
  else if(a.kind==='switch')lines.push('ノアを温存して控えで対応する展開を有力と評価しました。');
  if(d.provisional)lines.push('暫定結果です。乱数サンプルを追加して再評価します。');
 }else if(d.method==='corePlan'){
  const reasons={sherryBack:'マッハパンチとゴリラパンチで身代わりを崩されるため、アンアンで受けます。',nanokaPressure:'シルバーバレットで身代わりごと突破される前に、つけあがるで削ります。',emaPrep:'裏のエマに備え、今の安全な対面で能力をさらに上げてから倒します。',sherryGuard:'シェリーの先制技に備え、HPと回避率を温存するため千里眼を挟みます。',sherryWait:'ゴリラパンチの回復でつけあがるのPPを消耗しないよう、身代わりの後ろでちょうはつを使って能力上昇を待ちます。',sherryReplace:'マッハパンチで身代わりが先に壊れる可能性があるので、張り直しを選んで能力上昇を待ちます。',sherryAttack:'つけあがるのダメージ中央値で最大HPの7割以上削れるため、攻撃に移ります。',fastSub:'相手より先に動けると判断したので、身代わりを置いて積むプランです。',mixedSub:'身代わりの再試行です。千里眼も混ぜ、相手に次の行動を読ませにくくします。',mixedGuard:'身代わりの試行が増えたので、千里眼を混ぜて回避率を上げます。',scoutSub:'素早さ関係がまだ確定していないため、身代わりで行動順を確認します。',replaceSub:'相手が先に身代わりを壊せるので、後攻で張り直します。',sleepSub:'相手は眠っていてこのターンは動けないので、素早さに関係なく身代わりを張ります。',cocoPressure:'相手は受け役ではないため、ちょうはつよりもつけあがるで削る方を優先します。',cocoTaunt:'回復や状態異常などで粘る相手なので、先にちょうはつで変化技を封じます。',cocoKO:'つけあがるで最低乱数でも相手を倒せるので、さらに積む必要はありません。',mirrorSwitch:'相手のココに積み切られる前に、こちらもココへ直接交代してミラーにします。',mirrorGuard:'連続使用を避け、隔ターンに千里眼を挟んで回避率を上げます。',mirrorMark:'ココミラーでは最初に千里眼を通し、相手の身代わりを貫通できる状態にします。',mirrorTaunt:'ワンパンできないため、ちょうはつで千里眼・身代わりを封じ、相手が積み切る前に攻めます。',mirrorPress:'ココミラーでは挑発を使わず、千里眼と交互につけあがるで攻めます。',mirrorRetry:'前のつけあがるは相手の千里眼に防がれたため、続けて攻撃します。',nanokaCocoBack:'相手のココにはいかさまダイス持ちのナノカを直接出して対抗します。',nanokaDanceGuard:'相手が千里眼を使えるターンなので、剣の舞で攻撃を上げます。',nanokaDance:'身代わり込みでまだ6発以内に倒せないため、剣の舞を重ねます。',nanokaSilver:'連続攻撃で身代わりを破り、本体にもダメージを通します。',subGuard:'身代わりが残っているので、千里眼で回避率を上げつつ積みます。',healGuard:'回避率は最大です。食べ残しでHPを回復し、次の身代わりを作るために千里眼を使います。',ananWait:'アンアンの交代出しとせんのうを考慮し、まだつけあがるを温存して積みます。',ananBreak:'せんのうで攻撃・特攻が下がっても、最大耐久のアンアンを最低乱数で倒せる火力に到達しました。',sweep:'身代わりと回避率＋6が揃い、アンアンへのPP温存も不要なのでつけあがるで攻めます。',tankSub:'相手には状態異常を付与する習得技がなく、最大打点を受けても身代わりを作れるHPが残るので居座ります。',boostedGuard:'素早さが上昇し、判明情報から想定できる交代先にも先手を取れるため、身代わりがなくても成功確定の千里眼を使います。',speedProbe:'千里眼が確実に成功するターンなので、回避率と素早さの上昇を狙います。',lastResortSub:'控えでは受け切れないため、千里眼で上げた回避率を頼りに相手の攻撃が外れることを狙い、身代わりを張ります。',nanokaIce:'メルルの氷技を受け、はがね技で速やかに処理します。',nanokaSave:'ナノカで撃ち勝つのが難しく、アンアンなら受けられるので、ナノカのHPを温存します。',nanokaWin:'ナノカで撃ち合いに勝てると判断したので攻撃します。',priorityKO:'相手が先に動く可能性があり、先制技で確定1発なので優先します。',nanokaKO:'先制技で倒せるため、相手に行動させずに攻撃します。',lastResort:'控えでは受け切れないため、身代わりを張れない時は千里眼で成功と回避を狙います。',back:'ココまたはノアを温存して安全な控えに交代します。',meruruBack:'メルルの治癒の魔法・氷技に対してナノカを合わせます。',sleepPivot:'相手が眠っているため、クイックターンでココを無償降臨させます。',breakSub:'あくびが身代わりに防がれるので、先に液体操作で壊します。',wallBack:'現在の受け役では負担が大きいので、もう一方の控えに交代して受け直します。',ananToxic:'どくどくで相手に継続ダメージを入れ、回復で削り切るプランです。',ananYawn:'どくどくが通らない相手をあくびで流し、ココの着地を狙います。',ananPoisonSwitch:'あくびで交代を誘っているため、毒が通る交代先を狙ってどくどくを混ぜます。',ananHeal:'猛毒やゴツゴツメットで削りつつ、なまけるで耐久を維持します。',ananPuppet:'余裕があるのであやつりにんぎょうで相手に負荷をかけます。',ananKO:'あやつりにんぎょうで相手を倒せるため攻撃します。',ananSleep:'相手が眠ったため、安全にココへ交代します。',noaScald:'水打点を優先し、熱湯で相手のやけども狙います。',noaStatus:'相手は状態異常なので、威力が倍になる液体操作で攻めます。',noaWaterGrass:'水・草にも抜群になる液体操作を選びます。',noaFairy:'水技よりマジカルシャインの打点が高いため、フェアリー技を選びます。',noaEscape:'レイアに捕まって撃ち勝つのが難しいので、クイックターンで脱出します。',nanokaSaveNoa:'ナノカで撃ち勝つのが難しく、ノアに引いて体力を温存します。',noaAttack:'状態異常の相手への液体操作や、対面の打点で攻めます。',yawnSwitch:'あくびを連打して交代先にも眠気を付与します。相手が居座ればそのまま眠ります。',lurePivot:'相手の選出が判明し、ココが先手を取れる交代先がいるため、クイックターンを混ぜて着地を狙います。',waitSleep:'相手に交代先がないので、まもるで眠りを待ちます。',drowsyPivot:'あくびで眠るまでの間に後攻クイックターンで対面を操作します。',yawn:'あくびで交代を誘い、ココを安全に出す機会を作ります。'};
  const wallReasons={nanokaRocks:'ステルスロックを設置し、相手の交代を繰り返すたびにHPを削ります。',nanokaKnock:'相手の持ち物を落とし、受け回しを有利にします。',wallPivot:'攻撃しながら、安全に受けられる控えへ交代します。',wallAttack:'この対面に最も打点のある技で削ります。',wallKO:'確実に倒せる技を優先します。'};
  lines.push(d.reason==='noaRest'?'HPと状態異常を回復し、受け回しを継続できるようにします。':d.reason==='ananGuard'?'まもるで被ダメージを防ぎながら、猛毒のダメージとターン数を稼ぎます。':wallReasons[d.reason]??reasons[d.reason]??'アンアン・ナノカ・ノアの受け回しを優先しています。');
  if(d.probability!=null&&d.probability<1)lines.push('推奨行動割合：'+(d.probability*100).toFixed(1)+'％（勝率ではありません）。');
 }else if(d.method==='cocoSpeed'){
  lines.push('ココの素早さ '+d.ownSpeed+'、相手 '+d.foeSpeed+'。'+(d.trickRoom?'トリックルームも考慮しています。':''));
  if(d.plan==='substitute')lines.push('対戦を決めるリーサルがないので、先に動けるうちに身代わりを作り、相手の後続まで倒せるように積むプランです。');
  else if(d.plan==='probe')lines.push('相手の方が先に動くため、まず千里眼で被弾を避けて、きまぐれの素早さ上昇を狙います。');
  else if(d.plan==='retreat')lines.push('千里眼を使った後も上から身代わりを置けないため、ココを温存して受け出し可能な控えに交代します。');
  if(d.probability!=null)lines.push('推奨行動割合：'+(d.probability*100).toFixed(1)+'％（勝率ではありません）。');
 }else if(d.method==='cocoSetup'){
  lines.push('推奨行動割合：'+(d.probability*100).toFixed(1)+'％（勝率ではありません）。ココは'+d.depth+'ターン先まで試し、身代わり・回避率・きまぐれによる積みとHPの温存を比較しています。');
  if(a.kind==='switch')lines.push('この対面ではココで積み続けるより、控えに引く方が安全な展開を想定しています。');
  else if(active[0].moves[a.index]?.clairvoyance)lines.push('無理に攻撃せず、千里眼で相手の攻撃をしのぎながら回避率と能力上昇を狙うプランです。');
  else if(active[0].moves[a.index]?.substitute)lines.push('身代わりで攻撃を受ける余裕を作り、千里眼ときまぐれでさらに積むプランです。');
  else if(active[0].moves[a.index]?.taunt)lines.push('相手の変化技による妨害を抑え、積む機会を確保するプランです。');
  else lines.push('積みを続ける場合と比較して、今攻撃する展開を有力と評価しました。');
  if(d.provisional)lines.push('暫定結果です。乱数サンプルを追加して再評価します。');
 }else if(d.method==='finish')lines.push(d.depth>1?'相手のどの合法手・乱数結果でも、最長'+d.depth+'ターン以内に勝利できることを確認しました。最短の確定勝ちを優先します。':'相手のどの合法手・乱数結果でも、このターンに勝利できることを確認しました。');
 else if(d.method==='only')lines.push('現在選べる行動はこれだけです。PP・こだわり・挑発・交代制限などを考慮しています。');
 else if(d.method==='forced')lines.push('交代必須。残りHPと現在の対面での攻防を比較し、控えから選びました。');
 else {
  const finished=d.method==='quickFinal'||d.limited;
  lines.push((finished?'簡易評価：':'暫定：')+'現在の対面と残りHPから選んだ行動です。');
  if(a.kind==='move'){
   const m=a.index<0?struggle:active[0].moves[a.index],range=damageRange(battle,active[0],active[1],m);
   if(range.min!==null)lines.push('相手の'+active[1].short+'が居座れば、予測ダメージは'+range.min+'～'+range.max+'％。相手の残りHPは約'+Math.round(active[1].hp/active[1].maxHp*100)+'％です。');
   else if(m.description)lines.push(m.description);
  }else lines.push(battle.teams[0][a.index]?.short+'への交代を候補としました。'+(finished?'':'相手の攻撃を受けた場合の展開を探索中です。'));
  lines.push(finished?'詳細探索の結果を取得できなかったため、簡易評価を表示しています。':'相手の行動・控えを含む探索が終わり次第、自動更新します。');
 }
 return {title:name??'推奨行動',lines};
 })});
 return <main style={{'--game-scale':gameScale}}> <header><div><div className="eyebrow">MANOSABA POKEMON</div><h1>まのさばポケモン</h1></div><div style={{display:"flex",gap:5,alignItems:"center"}}><button type="button" className="badge surrender-button" style={{padding:"7px 8px"}} disabled={busy||battle?.winner!=null} onClick={()=>battle?setInfo({surrender:true}):onTitle()}>{battle?'降参':'戻る'}</button><button className="badge help-button" onClick={()=>setInfo({})}>How to play</button></div></header>
 {!battle?<><SelectionTimer onExpire={expireSelection}/><div className="preview-top">
 <section className="enemy"><div><h3>CPUのパーティ</h3><button type="button" className="badge ai-explanation-button" disabled={busy||!analysis.rows.length} onClick={()=>setInfo({ai:true})}>AI解説</button></div><div className="enemy-list">{parties[1].map(c=><div className="mini" key={c.id}><Portrait c={c} onInspect={c=>inspect(c,true)}/><span>{c.short}</span></div>)}</div></section></div>
 
 <div className="cards">{parties[0].map(c=><SelectionCard key={c.id} c={c} index={selected.indexOf(c.id)} recommended={selectionHint?.indexOf(c.id)??-1} full={selected.length===3} onSelect={toggle} onInspect={inspect} onItem={item=>setInfo({item})}/>)}</div>
 <div className="selection-bar" style={{justifyContent:'flex-end'}}><button className="primary" disabled={selected.length!==3||busy} onClick={beginBattle}>対戦開始</button></div>
 </>:<><div className={"arena"+(battle.psychicTerrain>0?" psychic-field":"")} style={{marginTop:10}}>{(battle.psychicTerrain>0||battle.gravity>0||battle.trickRoom>0)&&<div className="field-indicators">{battle.psychicTerrain>0&&<span className="field-psychic">サイコフィールド <strong>{battle.psychicTerrain}</strong>ターン</span>}{battle.trickRoom>0&&<span className="field-gravity">トリックルーム <strong>{battle.trickRoom}</strong>ターン</span>}{battle.gravity>0&&<span className="field-gravity">じゅうりょく <strong>{battle.gravity}</strong>ターン</span>}</div>}{[1,0].map(side=>{const c=active[side];return <div className={'fighter side'+side} key={side}><div className="fighter-info"><h2>{c.name} {c.reflect>0&&<small> 物理壁 {c.reflect}</small>}{c.lightScreen>0&&<small> 特殊壁 {c.lightScreen}</small>}{c.perishCount>0&&<small> ほろび {c.perishCount}</small>}{c.airborneMove!=null&&<small> 空中</small>}{c.status==='paralysis'&&<small style={{color:'#f9df69'}}> まひ</small>}{c.status==='burn'&&<small style={{color:'#ff9870'}}>やけど</small>}{c.status==='poison'&&<small style={{color:'#c689e9'}}> どく</small>}{c.status==='toxic'&&<small style={{color:'#c689e9'}}> もうどく</small>}{c.drowsy>0&&<small style={{color:'#c9b5fb'}}> ねむけ</small>}{c.status==='freeze'&&<small style={{color:'#9ed9ef'}}> こおり</small>}{c.status==='sleep'&&<small style={{color:'#c9b5fb'}}> ねむり</small>}{c.confusion>0&&<small style={{color:'#f9df69'}}> 混乱</small>}{c.encoreTurns>0&&<small style={{color:'#f9df69'}}> アンコール {c.encoreTurns}T</small>}{c.taunted>0&&<small style={{color:'#f9df69'}}> 挑発 {c.taunted}T</small>}{c.subHp>0&&<small style={{color:'#a8dfc0'}}> 身代わり</small>}{c.clairvoyant&&<button type="button" className="status-detail-link battle-status-link" onClick={()=>setInfo({statusEffect:true})}>千里眼</button>}</h2><div className="fighter-meta"><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div><div className="hp-number">HP {side===1?`${Math.ceil(c.hp/c.maxHp*100)}%`:`${c.hp} / ${c.maxHp}`}</div></div><div className="hp" key={c.id}><div style={{width:(c.hp/c.maxHp*100)+'%',background:c.hp/c.maxHp<.25?'#e26a6a':c.hp/c.maxHp<.5?'#e0b45d':'#69cf9c'}}/></div></div><div className="battle-portrait-wrap"><Portrait c={c.subHp>0?{...c,id:'substitute'}:c} fainted={!!c.fainted} onInspect={()=>inspect(c,side===1)}/>{battle.stealthRock?.[side]&&<div className="stealth-rocks" title="ステルスロック" aria-label="ステルスロック"><i/><i/><i/><i/></div>}</div>{abilityNotice?.side===side&&<div className="ability-notice" role="status"><small>{c.name}の特性</small><strong>{abilityNotice.ability}</strong></div>}{itemNotice?.side===side&&<div className="ability-notice item-notice" role="status"><small>{c.name}の持ち物</small><strong>{itemNotice.item}</strong></div>}{statNotice?.side===side&&<div className={'stat-notice '+(statNotice.delta>0?'stage-up':'stage-down')} role="status"><span>{statNotice.stat}</span><span className="stat-notice-arrows">{(statNotice.delta>0?'▲':'▼').repeat(Math.abs(statNotice.delta))}</span></div>}</div>})}</div>
 <div className="log battle-log"><span aria-live="polite">{battle.logs.at(-1)}</span>{battle.winner===null&&<button type="button" className="badge ai-explanation-button" disabled={busy||!analysis.rows.length} onClick={()=>setInfo({ai:true})}>AI解説</button>}</div>
 {battle.winner!==null&&!busy?<section className="result"><h2>{battle.winner===0?'勝利！':'敗北…'}</h2><p>バトル終了</p><div className="result-actions"><button className="primary" onClick={reset}>再戦</button><button className="ghost" onClick={onTitle}>タイトルに戻る</button><button className="ghost" onClick={()=>setInfo({enemyParty:true})}>相手の構築</button></div></section>:<section className="actions"><div className="tabs"><button className={tab==='move'?'on':''} disabled={busy||!active[0].hp||!!battle.pendingSwitch} onClick={()=>setTab('move')} style={moveHints.length?hintStyle:undefined}>技を選ぶ{moveHints.length>0&&tab==='switch'&&<span style={{color:'#f9df69',textShadow:'0 0 3px #282035'}}> ★</span>}</button><button className={tab==='switch'||!active[0].hp||battle.pendingSwitch?'on':''} disabled={busy||trapped} onClick={()=>setTab('switch')} style={switchHints.length>0?hintStyle:undefined}>交代{switchHints.length>0&&<span style={{color:'#f9df69',textShadow:'0 0 3px #282035',fontWeight:800}}> ★</span>}</button><BattleTimer busy={busy} turn={battle.turn}/><button type="button" className="opponent-party-button" onClick={()=>setInfo({enemyParty:true})}>相手の構築</button></div>
 {!active[0].hp||battle.pendingSwitch||tab==='switch'?<><p>{active[0].hp?'交代する魔法少女を選択':'次に戦う魔法少女を選択'}</p><div className="switches">{battle.teams[0].map((c,i)=><button key={c.id} style={switchHints.includes(i)?hintStyle:undefined} aria-disabled={busy||trapped||!c.hp||i===battle.active[0]} onClick={()=>{if(!busy&&!trapped&&c.hp&&i!==battle.active[0])act({kind:'switch',index:i})}}><Portrait c={c} fainted={!!c.fainted} onInspect={inspect}/><strong>{c.short}{switchHints.includes(i)&&<span style={hintBadge}> AI ★</span>}</strong><small className="switch-hp-number">{c.hp}/{c.maxHp} HP</small><div className="hp switch-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={c.maxHp} aria-valuenow={c.hp}><div style={{width:(c.hp/c.maxHp*100)+'%',background:c.hp/c.maxHp<.25?'#e26a6a':c.hp/c.maxHp<.5?'#e0b45d':'#69cf9c'}}/></div><span className={"held-item"+(!c.item?" spent":"")}>{items[c.item??c.initialItem]?.name??"持ち物なし"}</span></button>)}</div></>:<div className="moves">{(active[0].moves.some((m,i)=>canUseMove(active[0],i))?active[0].moves:[struggle]).map((m,k)=>{const i=m.struggle?-1:k;return <MoveButton key={active[0].id+':'+m.name} m={m} pp={active[0].pp?.[i]??m.pp} range={damageRange(battle,active[0],active[1],m)} disabled={busy} recommended={moveHints.includes(i)&&canUseMove(active[0],i)} locked={!canUseMove(active[0],i)} onUse={()=>act({kind:'move',index:i})} onInspect={move=>setInfo({move})}/>})}</div>}</section>}
 </>}
 {info?.surrender?<SurrenderModal onConfirm={surrender} onClose={closeInfo}/>:info?.enemyParty&&battle?<OpponentPartyModal battle={battle} party={parties[1]} onClose={closeInfo}/>:info&&<InfoModal analysis={info.ai?analysis:null} statusEffect={info.statusEffect} item={info.item} move={info.move} character={battle&&info.character?(battle.teams[info.opponent?1:0].find(c=>c.id===info.character.id)??info.character):info.character} onClose={closeInfo} inBattle={!!battle} opponent={info.opponent}/>}
 </main>
}
function TitleScreen({onBuild,onBattle,onOnline}){
 const creditDialog=useRef(null),modeDialog=useRef(null);
 const measure=()=>{
  const width=window.innerWidth,height=window.innerHeight,portrait=width<=680&&width<height;
  return {portrait,scale:Math.min(width/(portrait?390:920),height/(portrait?700:640))};
 };
 const [layout,setLayout]=useState(measure);
 useLayoutEffect(()=>{const resize=()=>setLayout(measure());resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 return <main className={'title-screen'+(layout.portrait?' title-portrait':'')} style={{'--title-scale':layout.scale}}>
  <div className="title-layout">
   <div className="title-copy">
    <div className="title-kicker">MANOSABA POKEMON</div>
    <h1>まのさばポケモン</h1>
    <div className="title-profile"><PlayerProfile/></div>
    <nav className="title-menu" aria-label="メインメニュー">
     <button type="button" className="title-button" onClick={onBuild}>構築を組む<span aria-hidden="true">›</span></button>
     <button type="button" className="title-button title-button-primary" onClick={()=>modeDialog.current?.showModal()}>対戦する<span aria-hidden="true">›</span></button>
    </nav>
   </div>
   <div className="title-art" aria-hidden="true"><img src="/characters/nanoka.png" alt=""/></div>
  </div>
  <div className="title-credits"><div>計画性のないナノカちゃん作</div><small>イラスト：緑地モロヘイヤ</small><button type="button" className="credit-button" onClick={()=>creditDialog.current?.showModal()}>クレジット</button></div>
  {createPortal(<dialog className="credit-dialog battle-mode-dialog" ref={modeDialog} aria-labelledby="battle-mode-title" onClick={e=>{if(e.target===e.currentTarget)modeDialog.current?.close()}}><div className="credit-dialog-content"><h2 id="battle-mode-title">対戦モードを選択</h2><button type="button" className="title-button title-button-primary" onClick={()=>{modeDialog.current?.close();onOnline()}}>オンライン対戦<span>›</span></button>{isPartyReady(readSavedParty())&&<button type="button" className="title-button" onClick={()=>{modeDialog.current?.close();onBattle(true)}}>CPU戦（保存した構築）<span>›</span></button>}<button type="button" className="title-button" onClick={()=>{modeDialog.current?.close();onBattle(false)}}>CPU戦（ランダム）<span>›</span></button><button type="button" className="credit-close" onClick={()=>modeDialog.current?.close()}>戻る</button></div></dialog>,document.body)}
  {createPortal(<dialog className="credit-dialog" ref={creditDialog} aria-labelledby="credit-dialog-title" onClick={e=>{if(e.target===e.currentTarget)creditDialog.current?.close()}}>
   <div className="credit-dialog-content">
    <h2 id="credit-dialog-title">クレジット</h2>
    <p>制作：計画性のないナノカちゃん<br/>イラスト：緑地モロヘイヤ</p>
    <p>本ゲームで使用している立ち絵は、ご本人からX（旧Twitter）のDMで提供いただいたゲーム用素材です。<br/>これらの素材を本ゲーム以外の用途へ転用すること、無断で転載・再配布することを禁止します。</p>
    <button type="button" className="credit-close" onClick={()=>creditDialog.current?.close()}>閉じる</button>
   </div>
  </dialog>,document.body)}
 </main>
}
function BuilderPressButton({children,onClick,onHold,holdOnRelease=false,...props}){
 const timer=useRef(null),pressed=useRef(false),armed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(timer.current);timer.current=null;armed.current=false};
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const start=e=>{if(e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];if(onHold)timer.current=setTimeout(()=>{pressed.current=true;if(holdOnRelease)armed.current=true;else onHold()},500)};
 const release=()=>{const held=armed.current;cancel();if(held)onHold?.()};
 return <button type="button" {...props} onPointerDown={start} onPointerMove={e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()}} onPointerUp={release} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(pressed.current&&e.detail!==0){pressed.current=false;e.preventDefault();return}onClick?.()}}>{children}</button>;
}
function ResetBuildModal({onConfirm,onClose}){
 const dialogRef=useRef(null),cancelRef=useRef(null);
 useEffect(()=>{
  const dialog=dialogRef.current,previous=document.activeElement;
  dialog.showModal();cancelRef.current?.focus();
  return()=>{dialog.close();previous?.focus?.()};
 },[]);
 return createPortal(<dialog ref={dialogRef} role="alertdialog" aria-labelledby="reset-build-title" aria-describedby="reset-build-description" className="info-dialog builder-reset-dialog" onCancel={onClose}>
  <div className="info-heading"><h2 id="reset-build-title">本当にリセットしますか？</h2></div>
  <p id="reset-build-description">選んだメンバー・全員の持ち物・覚えている技・育成設定をすべて消し、保存済みの構築もまっさらにします。</p>
  <div className="builder-reset-actions"><button ref={cancelRef} type="button" className="ghost" onClick={onClose}>いいえ</button><button type="button" className="builder-reset-confirm" onClick={onConfirm}>はい</button></div>
 </dialog>,document.body);
}
function TeamBuilder({onTitle}){
 const [saved]=useState(readSavedParty);
 const [selected,setSelected]=useState(saved.ids),[notice,setNotice]=useState(''),[info,setInfo]=useState(null),[trainingById,setTrainingById]=useState(saved.training),[loadoutById,setLoadoutById]=useState(saved.loadouts);
 const measure=()=>{const width=window.innerWidth,height=window.innerHeight,portrait=width<=680&&width<height;return {portrait,scale:Math.min(1,width/(portrait?390:920),height/(portrait?700:640))}};
 const [layout,setLayout]=useState(measure);
 useLayoutEffect(()=>{const resize=()=>setLayout(measure());resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 const closeInfo=useCallback(()=>setInfo(null),[]);
 const toggle=id=>{setNotice('');const next=selected.includes(id)?selected.filter(x=>x!==id):selected.length<6?[...selected,id]:selected;setSelected(next);setLoadoutById(old=>({...old,...normalizeTeamLoadouts(next,old)}))};
 const canSave=isPartyReady({ids:selected,loadouts:loadoutById});
 const save=()=>{if(!canSave)return;try{const training=Object.fromEntries(selected.map(id=>[id,normalizeTraining(roster.find(c=>c.id===id),trainingById[id])]));const loadouts=normalizeTeamLoadouts(selected,loadoutById);localStorage.setItem(BUILD_STORAGE_KEY,JSON.stringify({ids:selected,training,loadouts}));setNotice('構築を保存しました')}catch{setNotice('この端末では保存できませんでした')}};
 const resetBuild=()=>{
  try{
   const empty=resetSavedParty();
   setSelected(empty.ids);setTrainingById(empty.training);setLoadoutById(empty.loadouts);
   setNotice('構築をすべてリセットしました');
  }catch{setNotice('構築をリセットできませんでした。もう一度お試しください');}
  setInfo(null);
 };
 const training=info?.character?normalizeTraining(info.character,trainingById[info.character.id]):null;
 const loadout=info?.character?normalizeLoadout(info.character,loadoutById[info.character.id]):null;
 const changeTraining=next=>{if(!info?.character)return;setNotice('');setTrainingById(old=>({...old,[info.character.id]:next}))};
 const occupiedItems=heldItemOwners(selected,loadoutById,info?.character?.id);
 const changeLoadout=next=>{if(!info?.character)return;setNotice('');setLoadoutById(old=>{if(next.item!==null&&heldItemOwners(selected,old,info.character.id).has(next.item))return old;return {...old,[info.character.id]:next}})};
 return <main className={'builder-screen'+(layout.portrait?' builder-portrait':'')} style={{'--builder-scale':layout.scale}}>
  <header className="builder-header"><div><div className="eyebrow">TEAM BUILDING</div><h1>構築を組む</h1></div><div className="builder-header-actions"><button className="badge help-button" onClick={()=>setInfo({})}>How to play</button><button className="ghost" onClick={onTitle}>タイトルに戻る</button></div></header>
  <div className="builder-intro"><span>6人を選択・技を長押しで変更</span><strong>{selected.length} / 6</strong></div>
  <div className="builder-slots">{Array.from({length:6},(_,i)=>{const c=roster.find(x=>x.id===selected[i]);const held=c?itemOptions().find(item=>item.id===normalizeLoadout(c,loadoutById[c.id]).item):null;return c?<div className="builder-slot filled" key={c.id}><BuilderPressButton className="builder-slot-character" onClick={()=>setInfo({character:c})} onHold={()=>toggle(c.id)} holdOnRelease aria-label={`${c.name}の能力確認（長押しで解除）`}><img src={`/characters/${c.id}.png`} alt=""/><div className="builder-slot-meta"><strong>{c.name}</strong><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div></div><span className="builder-slot-index">{i+1}</span></BuilderPressButton><BuilderPressButton className={'builder-item'+(held.id===null?' empty':'')} onClick={held.id===null?undefined:()=>setInfo({item:held})} onHold={()=>setInfo({character:c,itemPicker:true})}>{held.name}</BuilderPressButton></div>:<div className="builder-slot" key={`empty-${i}`}>{i+1}</div>})}</div>
  <div className="builder-grid">{roster.map(c=>{const i=selected.indexOf(c.id);return <BuilderPressButton className={'builder-character'+(i>=0?' chosen':'')} key={c.id} aria-label={c.name} aria-pressed={i>=0} disabled={i<0&&selected.length===6} onClick={()=>i>=0?setInfo({character:c}):toggle(c.id)} onHold={i>=0?()=>toggle(c.id):undefined} holdOnRelease><img src={`/characters/${c.id}.png`} alt=""/><strong>{c.short}</strong></BuilderPressButton>})}</div>
  <div className="builder-save"><div className="builder-save-actions"><button type="button" className="ghost" onClick={()=>setInfo({resetBuild:true})}>構築リセット</button><button className="primary" disabled={!canSave} onClick={save}>構築を保存</button></div><span role="status">{notice||(selected.length===6&&!canSave?'6人全員の技を4つ選んでください':'')}</span></div>
  {info?.resetBuild?<ResetBuildModal onConfirm={resetBuild} onClose={closeInfo}/>:info&&<InfoModal builder character={info.character} item={info.item} itemPicker={info.itemPicker} occupiedItems={occupiedItems} onClose={closeInfo} inBattle={false} training={training} onTrainingChange={changeTraining} loadout={loadout} onLoadoutChange={changeLoadout}/>}
 </main>
}
function App(){
 const [screen,setScreen]=useState('title');
 const title=()=>setScreen('title');
 if(screen==='battle'||screen==='saved-battle')return <BattleApp onTitle={title} useSaved={screen==='saved-battle'}/>;
 if(screen==='online')return <OnlineBattle saved={readSavedParty()} onTitle={title} onBuild={()=>setScreen('builder')}/>;
 if(screen==='builder')return <TeamBuilder onTitle={title}/>;
 return <TitleScreen onBuild={()=>setScreen('builder')} onBattle={saved=>setScreen(saved?'saved-battle':'battle')} onOnline={()=>setScreen('online')}/>;
}
createRoot(document.getElementById('root')).render(<App/>);
