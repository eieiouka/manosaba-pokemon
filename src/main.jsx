import React,{useState,useLayoutEffect,useEffect,useCallback,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {roster,types,colors,items,struggle} from './data.js';
import {partyBuilds} from './cpu-core.js';
import {startSequence,resolveSequence,makeTeam,canUseMove,damageRange,isTrapped} from './battle.js';
import './style.css';
import {OnlineBattle} from './online.jsx';
import {UsagePage} from './usage.jsx';
import {Leaderboard} from './leaderboard.jsx';
import {canPrepareCpu} from './cpu-request.js';
import {draftTeam} from './cpu-draft.js';
import {strongParty} from './strong-party.js';
import {chooseForBattle} from './expert-request.js';
import {expertReserve} from './expert-cpu.js';
import {PlayerProfile,profileKey,readProfile,request} from './profile.jsx';
import {preparePreset} from './private-preset.js';
import {usePresence} from './presence.js';
import {presenceText} from './presence-count.js';
import {usePartySync,PartySyncStatus} from './party-sync.jsx';
import {BuildImageModal} from './build-image-modal.jsx';
import {Type,Portrait,MoveButton,OpponentPartyModal,AilmentEffect,StealthRockEffect,StageMarks,UpdateRequiredModal,RemovedMovesModal} from './battle-ui.jsx';
import {MAX_STAT_POINTS,TOTAL_TRAINING_POINTS,trainingTotal,normalizeTraining,calculateTrainingStats,changeTrainingPoint,changeTrainingNature} from './training.js';
import {learnableMoves,abilityOptions,itemOptions,normalizeLoadout,normalizeTeamLoadouts,heldItemOwners,configuredMoves} from './build-loadout.js';
import {moveTypeOrder,sortMoveOptions} from './move-order.js';
import {readSavedParty,resetSavedParty,isPartyReady,savedPartyNeedsUpdate,repairSavedParty,saveParty,PARTY_SLOT_COUNT,readActivePartySlot,setActivePartySlot,readPartyName,savePartyName,PARTY_NAME_MAX_LENGTH} from './build-storage.js';
import {unlockAttackAudio,playAttackSound,installButtonSounds} from './sounds.js';
import {PATCH_NOTES,pendingReleases,markReleaseSeen} from './release-notes.js';
const statLabels=['HP','攻撃','防御','特攻','特防','素早さ'];
const stageLabels=['攻撃','防御','特攻','特防','素早さ','命中率','回避率','急所ランク'];
const stageValues=c=>[...(c.stages??[0,0,0,0,0,0]).slice(1,6),c.accuracyStage??0,c.evasionStage??0,c.critRank??0];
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
function SelectionCard({c,index,full,onSelect,onInspect,onItem}){
 const hold=useRef(null),pressed=useRef(false),origin=useRef(null);
 const cancel=()=>{clearTimeout(hold.current);hold.current=null};
 useEffect(()=>()=>clearTimeout(hold.current),[]);
 const begin=e=>{if(e.button!==0)return;cancel();pressed.current=false;origin.current=[e.clientX,e.clientY];if(e.target.closest('.held-item:not(.empty)'))return;hold.current=setTimeout(()=>{pressed.current=true;onInspect(c)},500)};
 const move=e=>{if(origin.current&&Math.hypot(e.clientX-origin.current[0],e.clientY-origin.current[1])>10)cancel()};
 return <button type="button" className={'card '+(index>=0?'selected':'')} aria-disabled={index<0&&full} onPointerDown={begin} onPointerMove={move} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(pressed.current){pressed.current=false;e.preventDefault();return}onSelect(c.id)}}>
 <Portrait c={c}/><div className="card-info"><strong>{c.name}</strong><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div><ItemLabel item={c.item} onInspect={onItem}/></div>{index>=0&&<span className="num" style={{fontSize:"var(--selection-number-size, 3.0375em)",lineHeight:1}}>{index+1}</span>}</button>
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
function InfoModal({character,move:initialMove,item:initialItem,itemPicker=false,occupiedItems,onClose,inBattle,opponent=false,builder=false,training,onTrainingChange,loadout,onLoadoutChange}){
 const [detailMove,setDetailMove]=useState(null);
 const [detailAbility,setDetailAbility]=useState(null);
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
 const nested=!!(detailMove||detailAbility||detailItem||picker&&!itemPicker);
 const goBack=()=>{if(detailMove)setDetailMove(null);else if(detailAbility)setDetailAbility(null);else if(detailItem)setDetailItem(null);else if(picker&&!itemPicker)setPicker(null);else onClose()};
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
  if(!detailMove&&picker?.kind==='move'&&moveDetailOrigin.current){
   const {name,scrollTop}=moveDetailOrigin.current;
   moveDetailOrigin.current=null;
   const button=Array.from(dialog.querySelectorAll('button[data-move-detail]')).find(b=>b.dataset.moveDetail===name);
   button?.focus({preventScroll:true});
   dialog.scrollTop=scrollTop;
  }
 },[detailMove,picker]);
 useEffect(()=>{const previous=document.activeElement;closeRef.current?.focus();return()=>previous?.focus?.()},[]);
 useEffect(()=>{const key=e=>{if(e.key==='Escape')goBack()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[detailMove,detailAbility,detailItem,picker,itemPicker,onClose]);
 const title=item?item.name:move?move.name:detailAbility?detailAbility.name:picker?picker.kind==='move'?'技を変更':picker.kind==='item'?'持ち物を変更':'特性を変更':character?character.name:'How to play';
 return createPortal(<div className="info-backdrop" onClick={onClose}><section ref={infoScrollRef} role="dialog" aria-modal="true" aria-label={title} className={'info-dialog'+(builder?' builder-info':'')} onClick={e=>e.stopPropagation()}>
 <div className="info-heading"><h2>{title}</h2><button ref={closeRef} className="ghost" onClick={goBack}>{nested?'戻る':'閉じる'}</button></div>
 {item?<><h3>持ち物の効果</h3><p>{item.description}</p></>:move?<><div className="type-list"><Type type={move.type}/><span>{move.category==='physical'?'物理':move.category==='status'?'変化':'特殊'}</span></div><dl className="stats-list move-stats"><div><dt>威力</dt><dd>{move.flail?'20〜200':move.endeavor?'HP差':move.fixedDamage?'固定'+move.fixedDamage:move.power||'－'}</dd></div><div><dt>命中</dt><dd>{move.category==='status'&&!move.sleep&&!move.freezeStatus&&!move.paralyze&&!move.taunt&&!move.confuse&&!move.toxic&&!move.ignite&&!move.encore&&!move.lowerDefense&&!move.lowerSpDefense&&!move.lowerAttack&&!move.torment?'－':move.accuracy??'－'}</dd></div><div><dt>PP</dt><dd>{move.pp??'－'}</dd></div></dl><h3>技の効果</h3><p>{(move.priority??(move.name==='かげうち'?1:0))>0&&!/^優先度\+\d/.test(move.description??'')?`優先度+${move.priority??1}。`:''}{move.description??(move.name==='かげうち'?'相手より先に攻撃する。':move.name==='サイコカッター'?'急所に当たりやすい攻撃。':'相手に'+(move.category==='physical'?'物理':'特殊')+'ダメージを与える。')}</p></>:detailAbility?<><h3>特性の効果</h3><p>{detailAbility.description??'特性の効果はありません。'}</p></>:picker?<>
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
 <div className="loadout-options">{picker.kind==='move'?candidates.map(m=>{const equipped=currentMoves.findIndex(x=>x?.name===m.name),current=equipped===picker.index;return <div className={'loadout-option'+(current?' current':'')} key={m.name}><button className="loadout-select" disabled={equipped>=0&&!current} onClick={()=>chooseMove(m)}><Type type={m.type}/><span className="move-option-name"><strong>{m.name}</strong><span>{m.category==='physical'?'物理':m.category==='special'?'特殊':'変化'}{m.flail?' ・ 威力 20〜200':m.fixedDamage?' ・ 固定 '+m.fixedDamage:m.power?' ・ 威力 '+m.power:''}{m.category!=='status'&&character.types.includes(m.type)?' ・ 一致':''}</span></span>{equipped>=0&&<small>{current?'選択中':'習得済み'}</small>}</button><button className="ghost loadout-detail" data-move-detail={m.name} onClick={()=>openMoveDetail(m)} aria-label={`${m.name}の詳細`}>詳細</button></div>}):picker.kind==='item'?itemOptions().map(i=><div className={'loadout-option'+(i.id===loadout.item?' current':'')} key={i.id??'none'}><button className="loadout-select" disabled={i.id!==null&&occupiedItems?.has(i.id)} onClick={()=>chooseItem(i)}><strong>{i.name}</strong>{i.id===loadout.item?<small>選択中</small>:occupiedItems?.has(i.id)?<small>{occupiedItems.get(i.id)}が使用中</small>:null}</button>{i.id!==null&&<button className="ghost loadout-detail" onClick={()=>setDetailItem(i)} aria-label={`${i.name}の詳細`}>詳細</button>}</div>):abilityOptions(character).map(a=><div className={'loadout-option'+(a.name===loadout.ability?' current':'')} key={a.name}><button className="loadout-select" onClick={()=>chooseAbility(a)}><strong>{a.name}</strong>{a.name===loadout.ability&&<small>選択中</small>}</button><button className="ghost loadout-detail" onClick={()=>setDetailAbility(a)} aria-label={`${a.name}の詳細`}>詳細</button></div>)}</div>
 </>:character?<><div className="info-character"><Portrait c={character}/><div className="info-character-meta"><div className="type-list">{character.types.map(t=><Type key={t} type={t}/>)}</div>{inBattle&&<span className={"held-item"+(opponent&&!character.revealedItem?" empty":!character.item?" spent":"")}>{opponent&&!character.revealedItem?"？？？":items[opponent?character.revealedItem:(character.item??character.initialItem)]?.name??"持ち物なし"}</span>}</div>{builder?<BuilderPressButton className="ability-info-button" onClick={()=>setDetailAbility(currentAbility)} onHold={()=>setPicker({kind:'ability'})}><small>特性</small><strong>{currentAbility?.name??'なし'}</strong></BuilderPressButton>:<div className="ability-info-button"><small>特性</small><strong>{opponent&&!character.revealedAbility?'？？？':character.ability??'なし'}</strong></div>}</div>
 {!builder&&<div className="ability-description"><p>{opponent&&!character.revealedAbility?'？？？':character.abilityDescription??'特性の効果はありません。'}</p></div>}
 <div className="character-moves" aria-label="技一覧">{Array.from({length:4},(_,i)=>{const m=opponent?currentMoves[character.revealedMoves?.[i]]:currentMoves[i];const openMovePicker=()=>{moveDetailOrigin.current=null;setFilter('all');setQuery('');setPicker({kind:'move',index:i})};return builder?<BuilderPressButton key={i} className={'character-move'+(!m?' empty':'')} aria-label={m?undefined:`技${i+1}を選ぶ`} onClick={()=>m?setDetailMove(m):openMovePicker()} onHold={openMovePicker}>{m?<><Type type={m.type}/><strong>{m.name}</strong></>:<strong>技を選ぶ</strong>}</BuilderPressButton>:<button type="button" key={i} className="character-move" disabled={!m} onClick={()=>m&&setDetailMove(m)}>{m?<><Type type={m.type}/><strong>{m.name}</strong></>:<strong>？？？</strong>}</button>})}</div>
 {builder&&<div className="loadout-hint">技は{learnableMoves(character).length}種類から4つ選択。空欄はタップ、変更は長押し</div>}
 <div className="stat-tabs" role="group" aria-label="能力表示">{(builder?[['base','種族値'],['actual','実数値（育成）']]:[['base','種族値'],['actual','実数値'],['stage','能力変化']]).map(([id,label])=><button key={id} type="button" aria-pressed={statTab===id} className={statTab===id?'active':''} onClick={()=>setStatTab(id)}>{label}</button>)}</div>
 {builder&&statTab==='actual'&&training?<TrainingEditor character={character} training={training} onChange={onTrainingChange}/>:<dl className={'stats-list '+(statTab==='stage'?'stage-list':'')}>{(statTab==='stage'?stageLabels:statLabels).map((label,i)=><div key={label}><dt>{label}</dt><dd style={statTab==='actual'?{color:'#f48bbd',...(opponent?{whiteSpace:'nowrap'}:{})}:undefined}>{statTab==='base'?character.base[i]:statTab==='actual'?(opponent?statRange(character.base[i],i,character.stages?.[i]??0):stageAdjusted((character.stats??makeTeam([character.id])[0].stats)[i],i,character.stages?.[i]??0)):<StageMarks stage={stageValues(character)[i]??0}/>}</dd></div>)}</dl>}</>:<>
 {builder?<><h3>構築</h3><p>13人から6人を選び、「構築切り替え」ボタンから構築1〜9を選び、それぞれ保存できます。各構築の「名前変更」で自由に名前を付けられます。切り替え時には編集中の変更を自動保存し、対戦では最後に選択した保存済みの構築を使います。選んだキャラを長押しすると構築から外せます。</p><h3>育成・ステータスの確認</h3><p>選んだキャラをタップすると育成画面が開きます。「実数値（育成）」では各能力の育成ポイントを最大32、合計66まで割り振れます。▲▼で性格補正を選び、選択済みのボタンを再度押すと補正なしになります。</p><h3>技・特性の変更</h3><p>空の技枠をタップすると、覚える技を選べます。習得済みの技や特性はタップで効果を確認し、長押しで変更できます。構築は途中でも保存できます。対戦には6人全員の技を4つ選んだ構築が必要です。</p><h3>持ち物の変更</h3><p>持ち物なしの枠をタップすると持ち物を選べます。持ち物がある場合はタップで効果を確認し、長押しで変更できます。同じ持ち物はチーム内で重複できません。</p><h3>構築リセット</h3><p>確認画面で「はい」を押すと、現在の構築だけをリセットします。他の構築は残ります。</p></>:<>{inBattle?<><h3>毎ターンの行動</h3><p>技を選ぶか、控えの魔法少女に交代します。基本的に素早さの高い側から行動しますが、先制技や交代は優先されます。</p>
 <h3>勝利条件</h3><p>魔法少女のHPが0になると倒れ、控えと交代します。相手の3人を全員倒すと勝利です。</p><h3>技の確認</h3><p>技ボタンを長押しすると、威力・命中・効果を確認できます。</p></>:<><h3>選出</h3><p>6人の魔法少女から、バトルに参加させる3人を選びます。1人目に選んだ魔法少女が最初に場に出ます。</p></>}
 {!inBattle&&<><h3>持ち物の確認</h3><p>持ち物名を長押しすると、効果を確認できます。</p></>}<h3>ステータスの確認</h3><p>{inBattle?'立ち絵を長押しすると、魔法少女の種族値・実数値・能力変化を確認できます。':'キャラの選出カードを長押しすると、魔法少女の種族値・実数値・能力変化を確認できます。'}</p></>}
 </>}
 </section></div>,document.body)
}
function SelectionTimer({onExpire}){
 const [seconds,setSeconds]=useState(60);
 useEffect(()=>{
  const deadline=Date.now()+60000;
  const tick=()=>{const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));setSeconds(remaining);if(remaining===0){clearInterval(timer);onExpire()}};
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
function SurrenderModal({onConfirm,onClose}){
 const cancelRef=useRef(null);
 useEffect(()=>{const previous=document.activeElement;cancelRef.current?.focus();const key=e=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 return createPortal(<div className="info-backdrop" onClick={onClose}><section role="alertdialog" aria-modal="true" aria-label="降参の確認" className="info-dialog surrender-dialog" onClick={e=>e.stopPropagation()}>
  <div className="info-heading"><h2>降参しますか？</h2></div><p>降参すると、この対戦は敗北になります。</p>
  <div className="surrender-actions"><button ref={cancelRef} className="ghost" onClick={onClose}>キャンセル</button><button type="button" className="surrender-confirm" onClick={onConfirm}>降参する</button></div>
 </section></div>,document.body);
}
function playerParty(saved){
 return saved.ids.map(id=>{
  const c=roster.find(c=>c.id===id),training=saved.training[id],loadout=saved.loadouts[id];
  return {...c,...training,stats:calculateTrainingStats(c,training),ability:loadout.ability,item:loadout.item,moves:configuredMoves(c,loadout).filter(Boolean)};
 });
}
function BattleApp({onTitle,saved,onCpuActive,waitingForMatch=false,queueError='',visitorCount=null}){
 const [gameScale,setGameScale]=useState(1);
 const [info,setInfo]=useState(null);
 const closeInfo=useCallback(()=>setInfo(null),[]);
 const inspect=useCallback((c,opponent=false)=>setInfo({character:c,opponent}),[]);
 useLayoutEffect(()=>{const resize=()=>setGameScale(Math.min(1,window.innerWidth/920,window.innerHeight/640));resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 const [parties,setParties]=useState(()=>[playerParty(saved),strongParty()]);
 const [selected,setSelected]=useState([]),[battle,setBattle]=useState(null),[tab,setTab]=useState('move');
 const cpuActive=!!battle&&battle.winner===null;
 useEffect(()=>{onCpuActive?.(cpuActive);return()=>onCpuActive?.(false)},[cpuActive,onCpuActive]);
 const toggle=id=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):s.length<3?[...s,id]:s);
 const [busy,setBusy]=useState(false);
 const [abilityNotice,setAbilityNotice]=useState(null);
 const [itemNotice,setItemNotice]=useState(null);
 const [statNotice,setStatNotice]=useState(null);
 const busyRef=useRef(false),playbackTimer=useRef(null),cpuThinkRef=useRef(null),alive=useRef(false),generation=useRef(0);
 const cancelCpu=useCallback(()=>{cpuThinkRef.current?.controller.abort();cpuThinkRef.current=null},[]);
 const stopBattleWork=useCallback(()=>{generation.current++;clearTimeout(playbackTimer.current);cancelCpu()},[cancelCpu]);
 const prepareCpu=useCallback(state=>{
  if(!alive.current||!canPrepareCpu(state)){cancelCpu();return;}
  if(cpuThinkRef.current?.state!==state){
   cancelCpu();
   const controller=new AbortController();
   cpuThinkRef.current={state,controller,promise:chooseForBattle(state,{signal:controller.signal})};
  }
 },[cancelCpu]);
 // A match may arrive during CPU thinking or an animation. Stop both before
 // the online selection is displayed, including work that resolves later.
 useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false;stopBattleWork()}},[stopBattleWork]);
 useEffect(()=>{
  if(!busy)prepareCpu(battle);
 },[battle,busy,prepareCpu]);
 const act=async(action)=>{
  if(!alive.current||busyRef.current||!battle)return;
  const run=++generation.current;
  unlockAttackAudio();
  busyRef.current=true;setBusy(true);
  const needsCpu=!battle.pendingSwitch&&battle.teams[0][battle.active[0]].hp>0;
  if(needsCpu)prepareCpu(battle);
  const cpuAction=needsCpu?await cpuThinkRef.current?.promise:undefined;
  if(!alive.current||generation.current!==run)return;
  const steps=resolveSequence(battle,action,Math.random,{opponentAction:cpuAction?{kind:cpuAction.kind,index:cpuAction.index}:undefined,cpuChooseSwitch:expertReserve,exactActions:true});
  if(!steps.length){busyRef.current=false;setBusy(false);return;}
  prepareCpu(steps.at(-1).state);
  busyRef.current=true;setBusy(true);if(canPrepareCpu(battle))setTab('move');
  const play=i=>{
   if(!alive.current||generation.current!==run)return;
   if(i>=steps.length){if(canPrepareCpu(steps.at(-1).state))setTab('move');busyRef.current=false;setBusy(false);setAbilityNotice(null);setItemNotice(null);setStatNotice(null);return}
   // Retain the switch panel during Hiro's revival before pendingSwitch is set.
   if(!steps[i].state.teams[0][steps[i].state.active[0]].hp||steps[i].state.pendingSwitch)setTab('switch');
   setBattle(steps[i].state);setAbilityNotice(steps[i].ability??null);setItemNotice(steps[i].itemNotice??null);setStatNotice(steps[i].statNotice??null);
   if(steps[i].sound)playAttackSound(steps[i].sound);
   playbackTimer.current=setTimeout(()=>play(i+1),steps[i].delay);
  };
  play(0);
 };
 const beginBattle=useCallback(ids=>{if(!alive.current||battle||busyRef.current||ids.length!==3)return;const run=++generation.current;closeInfo();unlockAttackAudio();busyRef.current=true;setBusy(true);const preview=parties.map(p=>p.map(c=>c.id));const steps=startSequence(ids,draftTeam(preview[0],parties[1]),preview,{playerBuilds:partyBuilds(parties[0]),cpuBuilds:partyBuilds(parties[1])});prepareCpu(steps.at(-1).state);const play=i=>{if(!alive.current||generation.current!==run)return;if(i>=steps.length){setAbilityNotice(null);setItemNotice(null);setStatNotice(null);busyRef.current=false;setBusy(false);return}const step=steps[i];setBattle(step.state);setAbilityNotice(step.ability??null);setItemNotice(step.itemNotice??null);setStatNotice(step.statNotice??null);if(step.sound)playAttackSound(step.sound);playbackTimer.current=setTimeout(()=>play(i+1),step.delay)};play(0)},[parties,battle,closeInfo,prepareCpu]);
 const expireSelection=useCallback(()=>{const ids=parties[0].slice(0,3).map(c=>c.id);if(busyRef.current||battle)return;setSelected(ids);beginBattle(ids)},[parties,battle,beginBattle]);
 const surrender=()=>{
  closeInfo();if(!battle||busyRef.current||battle.winner!==null)return;
  stopBattleWork();
  setBattle({...battle,winner:1,pendingSwitch:null,logs:[...battle.logs,'降参しました。']});
  unlockAttackAudio();playAttackSound('defeat');
 };
 const reset=()=>{stopBattleWork();busyRef.current=false;setBusy(false);setInfo(null);setParties([playerParty(saved),strongParty()]);setBattle(null);setSelected([]);setTab('move')};
 const returnToTitle=()=>{stopBattleWork();onTitle()};
 const active=battle?.teams.map((t,i)=>t[battle.active[i]]);
 const trapped=!!battle&&!battle.pendingSwitch&&isTrapped(battle,0);
 return <main className={waitingForMatch?'cpu-queue-screen':undefined} style={{'--game-scale':gameScale}}> <header><div><div className="eyebrow">{waitingForMatch?'マッチング待機中 · CPU戦　'+presenceText(visitorCount):'MANOSABA POKEMON'}</div><h1>{waitingForMatch?'対戦相手を探しています':'まのさばポケモン'}</h1>{waitingForMatch&&<p className="cpu-queue-status" role={queueError?'alert':'status'}>{queueError?'接続を確認中です。自動で再接続します。':'相手が見つかると、自動で対人戦に切り替わります。'}</p>}</div><div className="cpu-header-actions">{waitingForMatch&&<button type="button" className="badge queue-return-button" onClick={returnToTitle}>待機画面に戻る</button>}{(!waitingForMatch||battle)&&<button type="button" className="badge surrender-button" style={{padding:"7px 8px"}} disabled={busy||battle?.winner!=null} onClick={()=>battle?setInfo({surrender:true}):returnToTitle()}>{battle?'降参':'戻る'}</button>}<button className="badge help-button" onClick={()=>setInfo({})}>How to play</button></div></header>
 {!battle?<><SelectionTimer onExpire={expireSelection}/><div className="preview-top">
 <section className="enemy"><div><h3>CPUのパーティ</h3></div><div className="enemy-list">{parties[1].map(c=><div className="mini" key={c.id}><Portrait c={c} onInspect={c=>inspect(c,true)}/><span>{c.short}</span></div>)}</div></section></div>
 
 <div className="cards">{parties[0].map(c=><SelectionCard key={c.id} c={c} index={selected.indexOf(c.id)} full={selected.length===3} onSelect={toggle} onInspect={inspect} onItem={item=>setInfo({item})}/>)}</div>
 <div className="selection-bar" style={{justifyContent:'flex-end'}}><button className="primary" disabled={selected.length!==3||busy} onClick={()=>beginBattle(selected)}>対戦開始</button></div>
 </>:<><div className={"arena"+(battle.psychicTerrain>0?" psychic-field":"")} style={{marginTop:10}}>{(battle.psychicTerrain>0||battle.mistyTerrain>0||battle.grassyTerrain>0||battle.electricTerrain>0||battle.stickyWeb?.some(Boolean)||battle.spikes?.some(Boolean)||battle.toxicSpikes?.some(Boolean)||battle.gravity>0||battle.trickRoom>0||battle.magicRoom>0)&&<div className="field-indicators">{battle.psychicTerrain>0&&<span className="field-psychic">サイコフィールド <strong>{battle.psychicTerrain}</strong>ターン</span>}{battle.mistyTerrain>0&&<span className="field-gravity">ミストフィールド <strong>{battle.mistyTerrain}</strong>ターン</span>}{battle.grassyTerrain>0&&<span className="field-gravity">グラスフィールド <strong>{battle.grassyTerrain}</strong>ターン</span>}{battle.electricTerrain>0&&<span className="field-electric">エレキフィールド <strong>{battle.electricTerrain}</strong>ターン</span>}{[0,1].map(side=><React.Fragment key={side}>{battle.stickyWeb?.[side]&&<span>{side===0?'自陣':'相手側'}ねばねばネット</span>}{battle.spikes?.[side]>0&&<span>{side===0?'自陣':'相手側'}まきびし {battle.spikes[side]}層</span>}{battle.toxicSpikes?.[side]>0&&<span>{side===0?'自陣':'相手側'}どくびし {battle.toxicSpikes[side]}層</span>}</React.Fragment>)}{battle.trickRoom>0&&<span className="field-gravity">トリックルーム <strong>{battle.trickRoom}</strong>ターン</span>}{battle.magicRoom>0&&<span className="field-gravity">マジックルーム <strong>{battle.magicRoom}</strong>ターン（持ち物無効）</span>}{battle.gravity>0&&<span className="field-gravity">じゅうりょく <strong>{battle.gravity}</strong>ターン</span>}</div>}{[1,0].map(side=>{const c=active[side];return <div className={'fighter side'+side} key={side}><div className="fighter-info"><h2>{c.name} {c.reflect>0&&<small> 物理壁 {c.reflect}</small>}{c.lightScreen>0&&<small> 特殊壁 {c.lightScreen}</small>}{c.perishCount>0&&<small> ほろび {c.perishCount}</small>}{c.airborneMove!=null&&<small> 空中</small>}{c.status==='paralysis'&&<small style={{color:'#f9df69'}}> まひ</small>}{c.status==='burn'&&<small style={{color:'#ff9870'}}>やけど</small>}{c.status==='poison'&&<small style={{color:'#c689e9'}}> どく</small>}{c.status==='toxic'&&<small style={{color:'#c689e9'}}> もうどく</small>}{c.drowsy>0&&<small style={{color:'#c9b5fb'}}> ねむけ</small>}{c.status==='freeze'&&<small style={{color:'#9ed9ef'}} title="行動時に25%で解凍。2回動けなかった後は必ず解凍。自己解凍技も使用可能。"> こおり</small>}{c.status==='sleep'&&<small style={{color:'#c9b5fb'}}> ねむり</small>}{c.confusion>0&&<small style={{color:'#f9df69'}}> 混乱</small>}{c.encoreTurns>0&&<small style={{color:'#f9df69'}}> アンコール {c.encoreTurns}T</small>}{c.disableTurns>0&&<small style={{color:'#f9df69'}}> かなしばり {c.disableTurns}T</small>}{c.taunted>0&&<small style={{color:'#f9df69'}}> 挑発 {c.taunted}T</small>}{c.torment&&<small style={{color:'#f9df69'}}> いちゃもん</small>}{c.aquaRing&&<small style={{color:'#9ed9ef'}}> アクアリング</small>}{c.subHp>0&&<small style={{color:'#a8dfc0'}}> 身代わり</small>}</h2><div className="fighter-meta"><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div><div className="hp-number">HP {side===1?`${Math.ceil(c.hp/c.maxHp*100)}%`:`${c.hp} / ${c.maxHp}`}</div></div><div className="hp" key={c.id}><div style={{width:(c.hp/c.maxHp*100)+'%',background:c.hp/c.maxHp<.25?'#e26a6a':c.hp/c.maxHp<.5?'#e0b45d':'#69cf9c'}}/></div></div><div className="battle-portrait-wrap"><Portrait c={c.subHp>0?{...c,id:'substitute'}:c} fainted={!!c.fainted} onInspect={()=>inspect(c,side===1)}/><AilmentEffect status={c.status} fainted={c.hp<=0} /><StealthRockEffect active={battle.stealthRock?.[side]}/></div>{abilityNotice?.side===side&&<div className="ability-notice" role="status"><small>{c.name}の特性</small><strong>{abilityNotice.ability}</strong></div>}{itemNotice?.side===side&&<div className="ability-notice item-notice" role="status"><small>{c.name}の持ち物</small><strong>{itemNotice.item}</strong></div>}{statNotice?.side===side&&<div className={'stat-notice '+(statNotice.delta>0?'stage-up':'stage-down')} role="status"><span>{statNotice.stat}</span><span className="stat-notice-arrows">{(statNotice.delta>0?'▲':'▼').repeat(Math.abs(statNotice.delta))}</span></div>}</div>})}</div>
 <div className="log battle-log"><span aria-live="polite">{battle.logs.at(-1)}</span></div>
 {battle.winner!==null&&!busy?<section className="result"><h2>{battle.winner===0?'勝利！':'敗北…'}</h2><p>{waitingForMatch?'CPU戦終了・マッチングは継続中です':'バトル終了'}</p><div className="result-actions"><button className="primary" onClick={reset}>再戦</button><button className={waitingForMatch?'ghost queue-return-button':'ghost'} onClick={returnToTitle}>{waitingForMatch?'待機画面に戻る':'タイトルに戻る'}</button><button className="ghost" onClick={()=>setInfo({enemyParty:true})}>相手の構築</button></div></section>:<section className="actions"><div className="tabs"><button className={tab==='move'?'on':''} disabled={busy||!active[0].hp||!!battle.pendingSwitch} onClick={()=>setTab('move')}>技を選ぶ</button><button className={tab==='switch'||!active[0].hp||battle.pendingSwitch?'on':''} disabled={busy||trapped} onClick={()=>setTab('switch')}>交代</button><BattleTimer busy={busy} turn={battle.turn}/><button type="button" className="opponent-party-button" onClick={()=>setInfo({enemyParty:true})}>相手の構築</button></div>
 {!active[0].hp||battle.pendingSwitch||tab==='switch'?<><p>{active[0].hp?'交代する魔法少女を選択':'次に戦う魔法少女を選択'}</p><div className="switches">{battle.teams[0].map((c,i)=><button key={c.id} aria-disabled={busy||trapped||!c.hp||i===battle.active[0]} onClick={()=>{if(!busy&&!trapped&&c.hp&&i!==battle.active[0])act({kind:'switch',index:i})}}><Portrait c={c} fainted={!!c.fainted} onInspect={inspect}/><strong>{c.short}</strong><small className="switch-hp-number">{c.hp}/{c.maxHp} HP</small><div className="hp switch-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={c.maxHp} aria-valuenow={c.hp}><div style={{width:(c.hp/c.maxHp*100)+'%',background:c.hp/c.maxHp<.25?'#e26a6a':c.hp/c.maxHp<.5?'#e0b45d':'#69cf9c'}}/></div><span className={"held-item"+(!c.item?" spent":"")}>{items[c.item??c.initialItem]?.name??"持ち物なし"}</span></button>)}</div></>:<div className="moves">{(active[0].moves.some((m,i)=>canUseMove(active[0],i))?active[0].moves:[struggle]).map((m,k)=>{const i=m.struggle?-1:k;return <MoveButton key={active[0].id+':'+m.name} m={m} pp={active[0].pp?.[i]??m.pp} range={damageRange(battle,active[0],active[1],m)} disabled={busy} locked={!canUseMove(active[0],i)} onUse={()=>act({kind:'move',index:i})} onInspect={move=>setInfo({move})}/>})}</div>}</section>}
 </>}
 {info?.surrender?<SurrenderModal onConfirm={surrender} onClose={closeInfo}/>:info?.enemyParty&&battle?<OpponentPartyModal battle={battle} party={parties[1]} onClose={closeInfo}/>:info&&<InfoModal item={info.item} move={info.move} character={battle&&info.character?(battle.teams[info.opponent?1:0].find(c=>c.id===info.character.id)??info.character):info.character} onClose={closeInfo} inBattle={!!battle} opponent={info.opponent}/>}
 </main>
}
function PatchNotes({onClose}){
 const ref=useRef(null);
 useLayoutEffect(()=>{ref.current.showModal()},[]);
 return createPortal(<dialog ref={ref} className="credit-dialog patch-dialog" aria-labelledby="patch-title" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)ref.current.close()}}>
  <div className="patch-header">
   <h2 id="patch-title">パッチノート</h2>
   <button type="button" className="credit-close" onClick={()=>ref.current.close()}>閉じる</button>
  </div>
  <div className="patch-list" role="region" aria-label="更新履歴（新しい順）" tabIndex={0}>
   {PATCH_NOTES.map((r,index)=><section key={r.id} className="update-notice-release">
    <div className="patch-meta"><strong>第{PATCH_NOTES.length-index}号</strong><time dateTime={r.date}>{r.date.replaceAll('-','.')}</time></div>
    <h3>{r.title}</h3>
    <ul>{r.changes.map((change,i)=><li key={i}>{change}</li>)}</ul>
   </section>)}
  </div>
 </dialog>,document.body);
}
function TitleScreen({lowerOnly,setLowerOnly,allowRatedCpu,setAllowRatedCpu,onBuild,onBattle,onOnline,onRatedCpu,onUsage,onRanking,openingBuild=false,visitorCount=null}){
 const [showNotes,setShowNotes]=useState(false);
 const creditDialog=useRef(null),modeDialog=useRef(null),ratedCpuDialog=useRef(null);
 const [ratedCpuIntent,setRatedCpuIntent]=useState('direct');
 const showRatedCpuWarning=intent=>{setRatedCpuIntent(intent);ratedCpuDialog.current?.showModal()};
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
    <p className="title-presence" role="status">{presenceText(visitorCount)}</p>
    <div className="title-profile"><PlayerProfile/></div>
    <nav className="title-menu" aria-label="メインメニュー">
     <button type="button" className="title-button" onClick={onBuild} disabled={openingBuild} aria-busy={openingBuild}>{openingBuild?'🌸ちょっと待って！':'構築を組む'}<span aria-hidden="true">›</span></button>
     <button type="button" className="title-button title-button-primary" onClick={()=>{
      const dialog=modeDialog.current;
      dialog.showModal();
      dialog.querySelector('.range-options [aria-pressed="true"]')?.focus({preventScroll:true});
     }}>対戦する<span aria-hidden="true">›</span></button>
    </nav>
   </div>
   <div className="title-art" aria-hidden="true"><img src="/characters/nanoka.png" alt=""/></div>
  </div>
  <div className="title-credits"><div>計画性のないナノカちゃん作</div><small>イラスト：緑地モロヘイヤ</small>
   <div className="title-links">
    <button type="button" className="credit-button" aria-haspopup="dialog" onClick={()=>creditDialog.current?.showModal()}>クレジット</button>
    <button type="button" className="credit-button" aria-haspopup="dialog" onClick={()=>setShowNotes(true)}>パッチノート</button>
   </div>
  </div>
  {showNotes&&<PatchNotes onClose={()=>setShowNotes(false)}/>} 
  {createPortal(<dialog className="credit-dialog battle-mode-dialog" ref={modeDialog} aria-labelledby="battle-mode-title" onClick={e=>{if(e.target===e.currentTarget)modeDialog.current?.close()}}><div className="credit-dialog-content"><h2 id="battle-mode-title">対戦モードを選択</h2>
   <section className="match-range" aria-labelledby="range-title">
    <h3 id="range-title">マッチング設定 <small>ランダム対戦のみ</small></h3>
    <div className="range-options" role="group" aria-labelledby="range-title">
     <button type="button" aria-pressed={lowerOnly} onClick={()=>setLowerOnly(true)}>よわい<small>自分より低いレートのみ</small></button>
     <button type="button" aria-pressed={!lowerOnly} onClick={()=>setLowerOnly(false)}>ふつう<small>レート制限なし</small></button>
    </div>
    <p>格下との対戦では、勝ってもレートが上がりにくくなります。</p>
    <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer'}}>
     <input type="checkbox" checked={allowRatedCpu} onChange={e=>{if(e.target.checked)showRatedCpuWarning('queue');else setAllowRatedCpu(false)}}/>
     レートCPUとの対戦を許可する
    </label>
   </section>
   <button type="button" className="title-button title-button-primary" onClick={()=>{modeDialog.current?.close();onOnline()}}>オンライン対戦<span>›</span></button><button type="button" className="title-button" onClick={()=>showRatedCpuWarning('direct')}>レートCPU戦<span>›</span></button><button type="button" className="title-button" onClick={()=>{modeDialog.current?.close();onBattle()}}>CPU戦<span>›</span></button><button type="button" className="title-button" onClick={()=>{modeDialog.current?.close();onRanking()}}>ランキング<span>›</span></button><button type="button" className="title-button" onClick={()=>{modeDialog.current?.close();onUsage()}}>強いポケモンを見る<span>›</span></button><button type="button" className="credit-close" onClick={()=>modeDialog.current?.close()}>戻る</button></div></dialog>,document.body)}
  {createPortal(<dialog className="credit-dialog" ref={ratedCpuDialog} aria-labelledby="rated-cpu-title" onClick={e=>{if(e.target===e.currentTarget)ratedCpuDialog.current?.close()}}>
   <div className="credit-dialog-content">
    <h2 id="rated-cpu-title">レートCPU戦</h2>
    <p>レート1000のCPUと対戦します。対人戦と共通のレートが変動します。</p>
    <p>勝利：通常の対人戦のレート上昇量の1/2（四捨五入）。<br/>敗北：通常の対人戦と同じ減少量。<br/>降参・切断・時間切れは敗北扱いです。</p>
    <p>対人戦の勝率とキャラクター使用率には反映されません。</p>
    {ratedCpuIntent==='queue'&&<p>ランダム対戦で対人相手が見つからない場合に開始します。お互いのマッチング条件を満たす相手が見つかるとCPU戦を中断し、対人戦へ移行します。中断したCPU戦はレート・勝敗に反映されません。</p>}
    <div className="surrender-actions"><button type="button" className="primary" onClick={()=>{ratedCpuDialog.current?.close();if(ratedCpuIntent==='queue'){setAllowRatedCpu(true);return}modeDialog.current?.close();onRatedCpu()}}>OK</button><button type="button" className="ghost" onClick={()=>ratedCpuDialog.current?.close()}>戻る</button></div>
   </div></dialog>,document.body)}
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
function ResetBuildModal({onConfirm,onClose,name}){
 const dialogRef=useRef(null),cancelRef=useRef(null);
 useEffect(()=>{
  const dialog=dialogRef.current,previous=document.activeElement;
  dialog.showModal();cancelRef.current?.focus();
  return()=>{dialog.close();previous?.focus?.()};
 },[]);
 return createPortal(<dialog ref={dialogRef} role="alertdialog" aria-labelledby="reset-build-title" aria-describedby="reset-build-description" className="info-dialog builder-reset-dialog" onCancel={onClose}>
  <div className="info-heading"><h2 id="reset-build-title">本当にリセットしますか？</h2></div>
  <p id="reset-build-description">「{name}」のメンバー・持ち物・技・育成設定をすべて消します。名前と他の構築は変更されません。</p>
  <div className="builder-reset-actions"><button ref={cancelRef} type="button" className="ghost" onClick={onClose}>いいえ</button><button type="button" className="builder-reset-confirm" onClick={onConfirm}>はい</button></div>
 </dialog>,document.body);
}
function PartySlotModal({slot,names,onRename,onSelect,onClose}){
 const dialogRef=useRef(null),cancelRef=useRef(null);
 const [editing,setEditing]=useState(null),[draft,setDraft]=useState(''),[renameError,setRenameError]=useState('');
 const beginRename=n=>{setEditing(n);setDraft(names[n-1]);setRenameError('')};
 const finishRename=e=>{
  e.preventDefault();
  try{onRename(editing,draft);setEditing(null);setRenameError('')}
  catch{setRenameError('名前を保存できませんでした')}
 };
 useEffect(()=>{
  const dialog=dialogRef.current,previous=document.activeElement;
  dialog.showModal();cancelRef.current?.focus();
  return()=>{dialog.close();previous?.focus?.()};
 },[]);
 return createPortal(<dialog ref={dialogRef} aria-labelledby="party-slot-title" className="info-dialog party-slot-dialog" onCancel={onClose}>
  <div className="info-heading"><h2 id="party-slot-title">構築切り替え</h2><button ref={cancelRef} type="button" className="ghost" onClick={onClose}>閉じる</button></div>
  <div className="builder-party-tabs" role="group" aria-label="使用する構築">{Array.from({length:PARTY_SLOT_COUNT},(_,i)=>i+1).map(n=>{
   const party=readSavedParty(undefined,n);
   return <div className="party-slot-card" key={n}><button type="button" className={n===slot?'on':''} aria-pressed={n===slot} disabled={editing!==null} onClick={()=>onSelect(n)}><span className="party-slot-name">{names[n-1]}</span><small>{n===slot?'使用中':party.ids.length===0?'空き':`${party.ids.length} / 6`}</small></button><button type="button" className="party-slot-rename" aria-label={`${names[n-1]}の名前変更（枠${n}）`} onClick={()=>beginRename(n)}>名前変更</button></div>;
  })}</div>
  {editing!==null?<form className="party-name-form" onSubmit={finishRename}><label htmlFor="party-name-input">構築{editing}の名前</label><input id="party-name-input" key={editing} autoFocus value={draft} maxLength={PARTY_NAME_MAX_LENGTH} onChange={e=>setDraft(e.target.value)} placeholder={`構築${editing}`}/><small>空欄で初期名に戻ります。</small><div className="party-name-actions"><button type="button" className="ghost" onClick={()=>{setEditing(null);setRenameError('')}}>キャンセル</button><button type="submit" className="primary">保存</button></div>{renameError&&<p role="alert">{renameError}</p>}</form>:<p>切り替えると現在の編集内容を自動保存します。</p>}
 </dialog>,document.body);
}
function TeamBuilder({onTitle,syncStatus}){
 const [slot,setSlot]=useState(readActivePartySlot);
 const [names,setNames]=useState(()=>Array.from({length:PARTY_SLOT_COUNT},(_,i)=>readPartyName(i+1)));
 const renameParty=(n,value)=>{const name=savePartyName(n,value);setNames(old=>old.map((v,i)=>i===n-1?name:v))};
 const partyName=names[slot-1];
 const [saved]=useState(()=>readSavedParty(undefined,slot));
 const savedSnapshot=useRef(saved);
 const [selected,setSelected]=useState(saved.ids),[notice,setNotice]=useState(''),[info,setInfo]=useState(null),[trainingById,setTrainingById]=useState(saved.training),[loadoutById,setLoadoutById]=useState(saved.loadouts);
 const [preset,setPreset]=useState(null);
 const ownerSlot=slot===1&&readProfile()?.nickname==='計画性のないナノカちゃん';
 useEffect(()=>{
  setPreset(null);
  if(!ownerSlot)return;
  let live=true;
  const key=profileKey();
  if(key)request('/private-preset',null,{profileKey:key},30000).then(data=>{
   if(live&&profileKey()===key)setPreset({key,builds:data.builds});
  }).catch(()=>{if(live)setNotice('専用構築の読み込みに失敗しました。構築画面を開き直してください')});
  return ()=>{live=false};
 },[ownerSlot]);
 const applyPreset=()=>{
  if(!ownerSlot||!preset||preset.key!==profileKey()||readActivePartySlot()!==1)return;
  try{
   const next=preparePreset(preset.builds,savedSnapshot.current);
   const applied=saveParty(next,undefined,1);
   savedSnapshot.current=applied;
   setSelected(applied.ids);setTrainingById(applied.training);setLoadoutById(applied.loadouts);
   setNotice('構築1に反映しました（端末保存済み）');
  }catch{setNotice('構築を反映できません。技と保存容量を確認してください')}
 };
 const measure=()=>{const width=window.innerWidth,height=window.innerHeight,portrait=width<=680&&width<height;return {portrait,scale:Math.min(1,width/(portrait?390:920),height/(portrait?700:640))}};
 const [layout,setLayout]=useState(measure);
 useLayoutEffect(()=>{const resize=()=>setLayout(measure());resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 const closeInfo=useCallback(()=>setInfo(null),[]);
 const toggle=id=>{setNotice('');const next=selected.includes(id)?selected.filter(x=>x!==id):selected.length<6?[...selected,id]:selected;setSelected(next);setLoadoutById(old=>({...old,...normalizeTeamLoadouts(next,old)}))};
 const currentParty=()=>({ids:selected,training:trainingById,loadouts:loadoutById,...(savedSnapshot.current.updateRemovedSlots?{updateRemovedSlots:savedSnapshot.current.updateRemovedSlots}:{})});
 const readyToBattle=isPartyReady(currentParty());
 // Every edit is saved locally, then the shared-profile sync uploads it.
 useEffect(()=>{try{if(JSON.stringify(currentParty())!==JSON.stringify(savedSnapshot.current))savedSnapshot.current=saveParty(currentParty(),undefined,slot)}catch{setNotice('この端末では保存できませんでした')}},[selected,trainingById,loadoutById,slot]);
 const persistCurrent=()=>{
  const party=currentParty();
  savedSnapshot.current=saveParty(party,undefined,slot);
 };
 const save=()=>{try{persistCurrent();setNotice(`「${partyName}」を保存しました`)}catch{setNotice('この端末では保存できませんでした')}};
 const switchSlot=next=>{
  if(next===slot){setInfo(null);return;}
  try{
   if(JSON.stringify(currentParty())!==JSON.stringify(savedSnapshot.current))persistCurrent();
   const party=readSavedParty(undefined,next);
   setActivePartySlot(next);
   savedSnapshot.current=party;
   setSlot(next);setSelected(party.ids);setTrainingById(party.training);setLoadoutById(party.loadouts);
   setInfo(null);setNotice('');
  }catch{setInfo(null);setNotice('構築を切り替えられませんでした。保存を確認してください')}
 };
 const resetBuild=()=>{
  try{
   const empty=resetSavedParty(undefined,slot);
   savedSnapshot.current=empty;
   setSelected(empty.ids);setTrainingById(empty.training);setLoadoutById(empty.loadouts);
   setNotice(`「${partyName}」をリセットしました`);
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
  <div className="builder-intro"><button type="button" className="builder-party-switch" aria-haspopup="dialog" onClick={()=>setInfo({partySlots:true})}><span className="current-party-name">{partyName}</span><span className="party-switch-label">切り替え ▾</span></button>{ownerSlot&&preset?<button type="button" className="ghost" style={{fontSize:12,padding:'6px 8px'}} disabled={syncStatus!=='synced'} onClick={applyPreset}>{syncStatus==='synced'?'アルラ構築を構築1に反映':'同期完了後に反映可能'}</button>:<span>6人を選択・技を長押しで変更</span>}<strong>{selected.length} / 6</strong></div>
  <div className="builder-slots">{Array.from({length:6},(_,i)=>{const c=roster.find(x=>x.id===selected[i]);const held=c?itemOptions().find(item=>item.id===normalizeLoadout(c,loadoutById[c.id]).item):null;return c?<div className="builder-slot filled" key={c.id}><BuilderPressButton className="builder-slot-character" onClick={()=>setInfo({character:c})} onHold={()=>toggle(c.id)} holdOnRelease aria-label={`${c.name}の能力確認（長押しで解除）`}><img src={`/characters/${c.id}.png`} alt=""/><div className="builder-slot-meta"><strong>{c.name}</strong><div className="type-list">{c.types.map(t=><Type key={t} type={t}/>)}</div></div><span className="builder-slot-index">{i+1}</span></BuilderPressButton><BuilderPressButton className={'builder-item'+(held.id===null?' empty':'')} onClick={()=>held.id===null?setInfo({character:c,itemPicker:true}):setInfo({item:held})} onHold={()=>setInfo({character:c,itemPicker:true})}>{held.name}</BuilderPressButton></div>:<div className="builder-slot" key={`empty-${i}`}>{i+1}</div>})}</div>
  <div className="builder-grid">{roster.map(c=>{const i=selected.indexOf(c.id);return <BuilderPressButton className={'builder-character'+(i>=0?' chosen':'')} key={c.id} aria-label={c.name} aria-pressed={i>=0} disabled={i<0&&selected.length===6} onClick={()=>i>=0?setInfo({character:c}):toggle(c.id)} onHold={i>=0?()=>toggle(c.id):undefined} holdOnRelease><img src={`/characters/${c.id}.png`} alt=""/><strong>{c.short}</strong></BuilderPressButton>})}</div>
  <div className="builder-save"><div className="builder-save-actions"><button type="button" className="ghost" onClick={()=>setInfo({resetBuild:true})}>構築リセット</button><button type="button" className="ghost builder-export-button" disabled={!selected.length} onClick={()=>setInfo({buildImage:true})}>画像で保存</button><button className="primary" onClick={save}>構築を保存</button></div><span role="status">{notice||(selected.length===6&&!readyToBattle?'6人全員の技を4つ選んでください':'')}</span></div>
  {info?.buildImage?<BuildImageModal name={partyName} party={currentParty()} onClose={closeInfo}/>:info?.partySlots?<PartySlotModal slot={slot} names={names} onRename={renameParty} onSelect={switchSlot} onClose={closeInfo}/>:info?.resetBuild?<ResetBuildModal onConfirm={resetBuild} onClose={closeInfo} name={partyName}/>:info&&<InfoModal builder character={info.character} item={info.item} itemPicker={info.itemPicker} occupiedItems={occupiedItems} onClose={closeInfo} inBattle={false} training={training} onTrainingChange={changeTraining} loadout={loadout} onLoadoutChange={changeLoadout}/>}
 </main>
}
function BuildRequiredModal({onConfirm,onClose}){
 const ok=useRef(null);
 useEffect(()=>{const previous=document.activeElement;ok.current?.focus();const key=e=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 return createPortal(<div className="info-backdrop"><section role="alertdialog" aria-modal="true" aria-labelledby="build-required-message" className="info-dialog build-required-dialog"><p id="build-required-message">対戦前に構築を組んでください</p><div className="surrender-actions"><button ref={ok} type="button" className="primary" onClick={onConfirm}>OK</button></div></section></div>,document.body);
}
function App(){
 const [lowerOnly,setLowerOnly]=useState(false);
 const [allowRatedCpu,updateAllowRatedCpu]=useState(()=>{try{return localStorage.getItem('manosaba-allow-rated-cpu')==='true'}catch{return false}});
 const setAllowRatedCpu=value=>{updateAllowRatedCpu(value);try{localStorage.setItem('manosaba-allow-rated-cpu',String(value))}catch{/* optional storage */}};
 const [screen,setScreen]=useState('title'),[cpuParty,setCpuParty]=useState(null),[buildRequired,setBuildRequired]=useState(false),[updateRequired,setUpdateRequired]=useState(false),[removedNotice,setRemovedNotice]=useState(null);
 const [cpuActive,setCpuActive]=useState(false);
 const [openingBuild,setOpeningBuild]=useState(false),openingBuildRef=useRef(false);
 const cloudSync=usePartySync(screen==='rated-cpu'?'online':screen);
 const syncStatus=<PartySyncStatus sync={cloudSync} screen={screen}/>;
 const prepare=async fn=>{if(await cloudSync.run())fn()};
 const openBuild=async()=>{
  if(openingBuildRef.current||cloudSync.state.status==='conflict')return;
  // Local saved slots are already current for this page session. Background
  // synchronization continues, but reopening the editor never waits for it.
  if(cloudSync.hasLoaded()){enterBuilder();return}
  openingBuildRef.current=true;setOpeningBuild(true);
  try{await prepare(enterBuilder)}finally{openingBuildRef.current=false;setOpeningBuild(false)}
 };
 const visitorCount=usePresence(screen==='battle'?(cpuActive?'cpu':'cpu-screen'):['usage','ranking'].includes(screen)?'title':screen==='rated-cpu'?'online':screen);
 const title=()=>setScreen('title');
 const closeBuildRequired=useCallback(()=>setBuildRequired(false),[]);
 // Enter using the locally saved party; a background cloud request must never
 // swallow the battle-mode click or delay the lobby. In-flight sync cannot
 // replace the party after battle navigation.
 const enterBattle=mode=>{const {party:saved,removed}=repairSavedParty();if(removed.length){setRemovedNotice({removed,mode});return}if(savedPartyNeedsUpdate()){setUpdateRequired(true);return}if(!isPartyReady(saved)){setBuildRequired(true);return}if(mode==='battle')setCpuParty(saved);setScreen(mode)};
 const enterBuilder=()=>{setBuildRequired(false);const {removed}=repairSavedParty();if(removed.length){setRemovedNotice({removed,mode:'builder'});return}setScreen('builder')};
 if(screen==='battle'&&isPartyReady(cpuParty))return <BattleApp onTitle={title} saved={cpuParty} onCpuActive={setCpuActive}/>;
 if(screen==='online'||screen==='rated-cpu')return <OnlineBattle initialRatedCpu={screen==='rated-cpu'} lowerOnly={lowerOnly} allowRatedCpu={allowRatedCpu} saved={readSavedParty()} onTitle={title} onBuild={()=>setScreen('builder')} CpuBattle={BattleApp} visitorCount={visitorCount}/>;
 if(screen==='builder')return <><TeamBuilder syncStatus={cloudSync.state.status} key={cloudSync.epoch} onTitle={title}/>{syncStatus}</>;
 if(screen==='ranking')return <Leaderboard onTitle={title}/>;
 if(screen==='usage')return <><UsagePage onTitle={title}/>{syncStatus}</>;
 return <><TitleScreen lowerOnly={lowerOnly} setLowerOnly={setLowerOnly} allowRatedCpu={allowRatedCpu} setAllowRatedCpu={setAllowRatedCpu} visitorCount={visitorCount} onBuild={openBuild} openingBuild={openingBuild} onBattle={()=>enterBattle('battle')} onOnline={()=>enterBattle('online')} onRatedCpu={()=>enterBattle('rated-cpu')} onUsage={()=>setScreen('usage')} onRanking={()=>setScreen('ranking')}/>{syncStatus}{removedNotice&&<RemovedMovesModal removed={removedNotice.removed} onClose={()=>{const mode=removedNotice.mode;setRemovedNotice(null);if(mode==='builder')enterBuilder();else enterBattle(mode)}}/>}{updateRequired&&<UpdateRequiredModal onClose={()=>setUpdateRequired(false)}/>}{buildRequired&&<BuildRequiredModal onClose={closeBuildRequired} onConfirm={enterBuilder}/>}</>;
}
installButtonSounds();
function UpdateNotice(){
 const [releases,setReleases]=useState(()=>{try{return pendingReleases(window.localStorage)}catch{return pendingReleases(null)}});
 const dialogRef=useRef(null),okRef=useRef(null);
 const latest=releases[0];
 useEffect(()=>{
  if(!latest)return;
  const dialog=dialogRef.current,previous=document.activeElement;
  dialog.showModal();okRef.current?.focus();
  // Once displayed, this version is seen even if the user reloads without pressing OK.
  try{markReleaseSeen(window.localStorage,latest.id)}catch{}
  return()=>{if(dialog.open)dialog.close();previous?.focus?.()};
 },[latest]);
 const dismiss=()=>setReleases([]);
 if(!latest)return null;
 return createPortal(<dialog ref={dialogRef} className="info-dialog update-notice-dialog" aria-labelledby="update-notice-title" onCancel={e=>{e.preventDefault();dismiss()}}>
  <div className="eyebrow">UPDATE</div>
  <div className="info-heading"><h2 id="update-notice-title">アップデートのお知らせ</h2></div>
  <div className="update-notice-releases">{releases.map(r=><section key={r.id} className="update-notice-release"><div className="update-notice-date">{r.date}</div><h3>{r.title}</h3><ul>{r.changes.map((change,i)=><li key={i}>{change}</li>)}</ul></section>)}</div>
  <button ref={okRef} type="button" className="primary update-notice-ok" onClick={dismiss}>OK</button>
 </dialog>,document.body);
}
createRoot(document.getElementById('root')).render(<><App/><UpdateNotice/></>);



