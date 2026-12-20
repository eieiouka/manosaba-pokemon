import React,{useCallback,useEffect,useRef,useState} from 'react';
import {MoveButton,OpponentPartyModal,AilmentEffect,StealthRockEffect,StageMarks,UpdateRequiredModal,RemovedMovesModal} from './battle-ui.jsx';
import {onlineOpponentPartyEntries} from './opponent-party.js';
import {createPortal} from 'react-dom';
import {onlineDamageRange} from './online-damage.js';
import {unlockAttackAudio,playAttackSound} from './sounds.js';
import {roster,types,colors,items,struggle} from './data.js';
import {PlayerProfile,profileKey,readProfile,cacheProfile,request} from './profile.jsx';
import {isPartyReady} from './build-storage.js';
import {RELEASES} from './release-notes.js';
import {presenceText} from './presence-count.js';
import './online.css';

const key='manosaba-pvp-token';
const getToken=()=>{try{return sessionStorage.getItem(key)}catch{return null}};
const remember=t=>{try{if(t)sessionStorage.setItem(key,t);else sessionStorage.removeItem(key)}catch{/* Storage is optional. */}};
const character=id=>roster.find(c=>c.id===id);
const ailments={toxic:'もうどく',poison:'どく',burn:'やけど',freeze:'こおり',sleep:'ねむり',paralysis:'まひ'};
function Types({values}){
 return <span className="online-types">{values.map(t=><span key={t} className="type" style={{background:colors[t]}}>{types[t]}</span>)}</span>
}
function Mini({id,item,showItem=false}){
 const c=character(id);
 return <span className="online-mini"><img src={'/characters/'+id+'.png'} alt=""/><strong>{c.short}</strong><Types values={c.types}/>{showItem&&<span className={'held-item'+(!items[item]?' empty':'')}>{items[item]?.name??'持ち物なし'}</span>}</span>
}
function Fighter({c,own,stealthRock=false,notice,hitEffect,frameKey}){
 const hp=own?Math.ceil(c.hp/c.maxHp*100):c.hpPercent;
 const effects=[ailments[c.status],(c.airborne||c.airborneMove!=null)&&'空中',c.confusion>0&&'混乱',(c.substitute||c.subHp)>0&&'身代わり',c.drowsy>0&&'ねむけ',c.taunted>0&&'ちょうはつ',c.torment&&'いちゃもん',c.aquaRing&&'アクアリング',c.disableTurns>0&&'かなしばり '+c.disableTurns+'T',c.perishCount>0&&'ほろび '+c.perishCount].filter(Boolean);
 const stages=[...(c.stages??[0,0,0,0,0,0]).slice(1,6),c.accuracyStage??0,c.evasionStage??0,c.critRank??0];
 const labels=['攻撃','防御','特攻','特防','素早さ','命中率','回避率','急所'];
 return <div className={'online-fighter'+(own?' online-own':'')}>
  <div className="online-portrait"><img key={c.id+':'+(hitEffect?frameKey:'idle')} className={hitEffect?'online-effect-'+hitEffect:''} src={'/characters/'+((own?c.subHp>0:c.substitute)?'substitute':c.id)+'.png'} alt=""/><AilmentEffect status={c.status} fainted={hp<=0}/><StealthRockEffect active={stealthRock}/></div>
  <div>
   <div className="online-id"><small>{own?'自分':'相手'}</small><strong>{c.name}</strong><Types values={c.types}/></div>
   <div className="online-bar"><div style={{width:hp+'%',background:hp>50?'#73d6a3':hp>20?'#f4cb67':'#ff7f90'}}/></div>
   <div className="online-hp">HP {own?c.hp+' / '+c.maxHp:hp+'%'} <span>{effects.join(' ・ ')}</span></div>
   {stages.some(Boolean)&&<div className="online-stage-list" aria-label="能力変化">{stages.map((stage,i)=>stage?<span className="online-stage" key={labels[i]}>{labels[i]} <StageMarks stage={stage}/></span>:null)}</div>}
   {c.item&&<small>{items[c.item]?.name}</small>}
  </div>
  {notice?.ability&&<div className="ability-notice"><small>{c.name}の特性</small><strong>{notice.ability.ability}</strong></div>}
  {notice?.itemNotice&&<div className="ability-notice item-notice"><small>{c.name}の持ち物</small><strong>{notice.itemNotice.item}</strong></div>}
  {notice?.statNotice&&<div className={'stat-notice '+(notice.statNotice.delta>0?'stage-up':'stage-down')}><span>{notice.statNotice.stat}</span><span className="stat-notice-arrows">{(notice.statNotice.delta>0?'▲':'▼').repeat(Math.abs(notice.statNotice.delta))}</span></div>}
 </div>
}
function BattleLog({logs,revision}){
 const box=useRef(null);
 useEffect(()=>{box.current.scrollTop=box.current.scrollHeight},[revision]);
 return <div className="online-log" ref={box} role="log" aria-label="対戦ログ" tabIndex={0}>{logs.map((log,i)=><div key={i}>{log}</div>)}</div>
}

function Players({state}){
 return <div className="online-players">{[state.side,1-state.side].map(i=>{
  const player=state.players?.[i];
  return <div key={i}><span>{i===state.side?'自分':'相手'}</span>
   <strong dir="auto">{player?.nickname??'ゲスト'}</strong><small>{player?.rank||'ランクなし'}</small>
  </div>
 })}</div>
}
function resultReason(result,side){
 const won=result.winner===side,draw=result.winner===2;
 switch(result.reason){
  case '降参':return draw?'対戦が終了しました':won?'相手が降参しました':'降参しました';
  case '切断':return draw?'両者の接続が切れました':won?'相手の接続が切れました':'接続が切れました';
  case 'アップデート':return 'サーバー更新のため引き分けになりました（レート変動なし）';
  case '時間切れ':return draw?'両者が時間切れになりました':won?'相手が時間切れになりました':'時間切れになりました';
  default:return '対戦が終了しました';
 }
}
function RatingResult({state}){
 const p=state.profile,delta=state.ratingChange;
 if(state.recordExcluded)return <p>この対戦は記録対象外です。対戦記録・勝敗数・レートには反映されません。</p>;
 if(!state.rated)return <p>{state.code?'合言葉対戦のため、レートの変動はありません。':'レート対象外の対戦です。'}</p>;
 if(!p||delta==null)return <p>レートの変動はありません。</p>;
 return <div className="online-rating"><b>{p.rank}</b><div>レート {p.rating-delta} → <strong>{p.rating}</strong>
  <span className={delta<0?'loss':'gain'}>（{delta>0?'+':''}{delta}）</span></div>
  <small>{state.ratedCpu?'対人戦戦績：':''}{p.wins}勝　{p.losses}敗　{p.draws}分</small>
 </div>
}

export function OnlineBattle({initialRatedCpu=false,lowerOnly=false,allowRatedCpu=false,saved,onTitle,onBuild,CpuBattle,visitorCount=null}){
 const [profile,setProfile]=useState(readProfile);
 const [exitPrompt,setExitPrompt]=useState(null);
 const [opponentOpen,setOpponentOpen]=useState(false),[inspectMove,setInspectMove]=useState(null);
 const closeOpponent=useCallback(()=>setOpponentOpen(false),[]);
 const resultSound=useRef(null);
 const [frame,setFrame]=useState(null);
 const playback=useRef({key:null,timer:null,running:false});
 const stopPlayback=()=>{clearTimeout(playback.current.timer);playback.current.running=false;setFrame(null)};
 const [state,setState]=useState({phase:getToken()?'restoring':isPartyReady(saved)?'lobby':'no-party'});
 const [practice,setPractice]=useState(false);
 const [selected,setSelected]=useState([]),[code,setCode]=useState(''),[error,setError]=useState(''),[updateRequired,setUpdateRequired]=useState(false),[removedMoves,setRemovedMoves]=useState([]),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now()),[tab,setTab]=useState('move');
 const [postgameBuild,setPostgameBuild]=useState({matchId:null,builds:null,busy:false,error:''});
 const [postgameBuildVisible,setPostgameBuildVisible]=useState(false);
 const token=useRef(getToken()),alive=useRef(false),inFlight=useRef(false),latest=useRef(null),leaving=useRef(false),offset=useRef(0);
 const accept=data=>{
  if(!alive.current||leaving.current)return;
  const prev=latest.current;
  // A poll issued before a POST may finish after it. Never undo a submitted action.
  const changed=prev?.matchId&&data.matchId&&prev.matchId!==data.matchId;
  // Only the server's queue-CPU -> human transition can replace a match
  // on the same token. Late responses from the discarded CPU cannot undo it.
  if(changed){
   if(!prev.queueRatedCpu||data.queueRatedCpu||data.ratedCpu)return;
   stopPlayback();playback.current.key=null;resultSound.current=null;
   setSelected([]);setTab('move');setOpponentOpen(false);setInspectMove(null);
   setExitPrompt(null);setPostgameBuildVisible(false);
  }else{
   if(prev?.matchId&&(!data.matchId||prev.revision>data.revision))return;
   if(prev?.matchId&&prev.revision===data.revision&&((prev.selected&&!data.selected)||(prev.waiting&&!data.waiting)))return;
  }
  if(data.serverNow){offset.current=data.serverNow-Date.now();setNow(data.serverNow)}
  if(prev?.revision!==data.revision)setTab('move');
  if(data.selected&&Array.isArray(data.selection))setSelected(data.selection);
  if(data.profile&&(!prev?.profile||changed||prev.revision!==data.revision)){cacheProfile(data.profile);setProfile(data.profile)}
  latest.current=data;
  if(data.phase!=='queue')setPractice(false);
  setState(data);
  const batch=data.animation,key=batch&&data.matchId+':'+batch.id;
  if(batch?.frames?.length&&key!==playback.current.key){
   const alreadyBattle=prev?.matchId===data.matchId||prev?.phase==='queue';
   playback.current.key=key;
   if(!alreadyBattle)return;
   clearTimeout(playback.current.timer);playback.current.running=true;
   let last=prev?.battle??batch.frames[0].battle;
   const play=index=>{
    if(!alive.current||leaving.current){playback.current.running=false;return}
    if(index>=batch.frames.length){playback.current.running=false;setFrame(null);return}
    const step=batch.frames[index],current=step.battle;
    const effect=(old,next,own)=>{if(!old||!next||old.id!==next.id)return old&&next?'switch':null;const x=own?old.hp:old.hpPercent,y=own?next.hp:next.hpPercent;return y<x?'hit':y>x?'heal':step.sound==='protect'?'protect':null};
    setFrame({...step,key:key+':'+index,ownEffect:effect(last.own[last.ownActive],current.own[current.ownActive],true),enemyEffect:effect(last.enemy,current.enemy,false)});
    last=current;
    if(step.sound)playAttackSound(step.sound);
    playback.current.timer=setTimeout(()=>play(index+1),Math.max(50,step.delay??0));
   };
   play(0);
  }
 };
 const fail=e=>{
  if(!alive.current||leaving.current)return;
  if(e.status===401){
   token.current=null;remember(null);stopPlayback();setPractice(false);setState({phase:'expired'});
  }
  if(e.code==='UPDATE_REQUIRED'){setPractice(false);setError('');setUpdateRequired(true);return}
  setError(e.message);
 };
 useEffect(()=>{
  alive.current=true;
  let cancelled=false,timer;
  const poll=async()=>{
   if(!cancelled&&token.current&&!inFlight.current&&!leaving.current&&latest.current?.phase!=='finished'){
    try{
     const pollingToken=token.current;
     try{
      let data=await request('/state',pollingToken);
      if(!cancelled&&token.current===pollingToken&&!leaving.current&&data.phase==='queue'&&!data.code&&Boolean(data.lowerOnly)!==lowerOnly){
       await request('/queue-setting',pollingToken,{lowerOnly});
       data=await request('/state',pollingToken);
      }
      if(!cancelled&&token.current===pollingToken&&!inFlight.current&&!leaving.current){accept(data);setError('')}
     }catch(e){if(!cancelled&&token.current===pollingToken&&!inFlight.current&&!leaving.current)fail(e)}
    }catch(e){if(!cancelled&&!leaving.current&&!inFlight.current)fail(e)}
   }
   if(!cancelled)timer=setTimeout(poll,1000);
  };
  poll();
  const clock=setInterval(()=>setNow(Date.now()+offset.current),500);
  return()=>{cancelled=true;alive.current=false;clearTimeout(timer);clearInterval(clock);clearTimeout(playback.current.timer);playback.current.running=false};
 },[]);
 const join=async (matchCode,ratedCpu=false)=>{
  if(inFlight.current)return;
  unlockAttackAudio();inFlight.current=true;setPractice(false);setError('');setState({phase:'connecting'});
  try{
   const health=await request('/health',null,undefined,90000);
   if(leaving.current||!alive.current)return;
   if(!health.ok||!health.codes||!(health.version>=2))throw Error('対戦サーバーを更新中です。少し待ってから再度お試しください。');
   if(Number.isInteger(health.releaseId)&&health.releaseId>RELEASES[0].id)throw Object.assign(Error('アップデートが必要です。'),{code:'UPDATE_REQUIRED'});
   const identity=profile&&profileKey();
   if(ratedCpu&&!health.features?.includes('rated-cpu'))throw Error('レート付きCPU戦を準備中です。少し待ってから再度お試しください。');
   if(!matchCode&&(!health.profiles||!identity))throw Error('プロフィールを確認してから再度お試しください。');
   if(!matchCode&&lowerOnly&&!health.features?.includes('lower-only'))throw Error('対戦サーバーを更新中です。少し待ってから再度お試しください。');
   const queueCpu=!matchCode&&!ratedCpu&&allowRatedCpu;
   if(queueCpu&&!health.features?.includes('queue-rated-cpu'))throw Error('待機中のレートCPU戦を準備中です。少し待ってから再度お試しください。');
   const data=await request('/queue',null,{party:saved,...(ratedCpu?{ratedCpu:true}:{}),...(queueCpu?{allowRatedCpu:true}:{}),...(!matchCode&&lowerOnly?{lowerOnly:true}:{}),releaseId:RELEASES[0].id,code:matchCode||undefined,profileKey:identity||undefined},30000);
   if(leaving.current||!alive.current){request('/leave',data.token,{matchId:data.state?.matchId},30000).catch(()=>{});return}
   token.current=data.token;remember(data.token);accept(data.state??{phase:'queue',code:matchCode,lowerOnly:!matchCode&&lowerOnly});if(data.removedMoves?.length)setRemovedMoves(data.removedMoves);
  }catch(e){
   if(alive.current&&!leaving.current){setState({phase:'lobby'});fail(e)}
  }finally{inFlight.current=false}
 };
 // Only the explicit title mode confirmation allows automatic CPU entry.
 const cpuStartRef=useRef(false);
 useEffect(()=>{
  if(initialRatedCpu&&profile&&state.phase==='lobby'&&!token.current&&!cpuStartRef.current){
   cpuStartRef.current=true;void join('',true);
  }
 },[initialRatedCpu,profile,state.phase]);
 const send=async(path,body)=>{
  if(inFlight.current||!token.current||leaving.current||playback.current.running)return;
  unlockAttackAudio();inFlight.current=true;setBusy(true);setError('');
  try{accept(await request(path,token.current,{...body,revision:state.revision,matchId:state.matchId}))}
  catch(e){fail(e)}
  finally{inFlight.current=false;if(alive.current)setBusy(false)}
 };
 const pilotCanViewBuilds=state.phase==='finished'&&
  state.players?.[state.side]?.nickname==='計画性のないナノカちゃん'&&!!profileKey()&&!!token.current;
 const togglePostgameBuild=async()=>{
  if(!pilotCanViewBuilds||postgameBuild.busy)return;
  if(postgameBuildVisible){setPostgameBuildVisible(false);return}
  const matchId=state.matchId;
  setPostgameBuildVisible(true);
  if(postgameBuild.matchId===matchId&&postgameBuild.builds)return;
  setPostgameBuild({matchId,builds:null,busy:true,error:''});
  try{
   const result=await request('/opponent-builds',token.current,undefined,15000);
   if(alive.current&&latest.current?.matchId===matchId)
    setPostgameBuild({matchId,builds:result.builds,busy:false,error:''});
  }catch(e){
   if(alive.current&&latest.current?.matchId===matchId)
    setPostgameBuild({matchId,builds:null,busy:false,error:e.message});
  }
 };
 const rematch=async()=>{
  if(inFlight.current||leaving.current||playback.current.running||state.phase!=='finished')return;
  const matchCode=state.code??'';
  inFlight.current=true;setBusy(true);setError('');
  try{
   if(token.current){
    try{
     const result=await request('/leave',token.current,{matchId:state.matchId},15000);
     if(result.profile){cacheProfile(result.profile);if(alive.current)setProfile(result.profile)}
    }catch(e){if(e.status!==401)throw e}
   }
   if(!alive.current||leaving.current)return;
   token.current=null;remember(null);latest.current=null;
   stopPlayback();playback.current.key=null;resultSound.current=null;
   setSelected([]);setTab('move');setOpponentOpen(false);setInspectMove(null);setCode(matchCode);
  }catch(e){
   if(alive.current)setError('再戦の準備に失敗しました。もう一度お試しください。');
   return;
  }finally{inFlight.current=false;if(alive.current)setBusy(false)}
  if(alive.current&&!leaving.current)void join(matchCode,!!state.ratedCpu&&!state.queueRatedCpu);
 };
 const quit=()=>{
  if(inFlight.current&&state.phase==='finished')return;
  if(leaving.current)return;
  if(['battle','selection','restoring'].includes(state.phase)){setExitPrompt('surrender');return}
  leave();
 };
 const leave=async(force=false)=>{
  if(leaving.current)return;
  setExitPrompt(null);stopPlayback();leaving.current=true;setBusy(true);
  if(token.current){
   try{
    const result=await request('/leave',token.current,{matchId:state.matchId},9500);
    if(result.matchChanged&&result.state){
     leaving.current=false;setBusy(false);setError('');accept(result.state);return;
    }
    if(result.profile)cacheProfile(result.profile);
    if(result.result&&state.phase!=='finished'){
     token.current=null;remember(null);leaving.current=false;setBusy(false);setError('');
     const finished={...state,...result,phase:'finished',deadline:null,waiting:false};
     latest.current=finished;setState(finished);
     return;
    }
   }
   catch(e){
    if(e.status!==401&&state.phase!=='finished'&&!force){
     leaving.current=false;setBusy(false);setExitPrompt('retry');return;
    }
   }
  }
  remember(null);token.current=null;onTitle();
 };
 const animating=!!frame,b=frame?.battle??state.battle,own=b?.own[b.ownActive],allowed=animating?[]:state.allowed??[],seconds=state.deadline?Math.max(0,Math.ceil((state.deadline-now)/1000)):null;
 const choose=id=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):s.length<3?[...s,id]:s);
 const can=(kind,index)=>allowed.some(a=>a.kind===kind&&a.index===index);
 const act=(kind,index)=>send('/action',{action:{kind,index}});
 const switchTab=b?.pending||tab==='switch';
 const phase=animating?'battle':state.phase;
 const startPractice=()=>{
  if(!CpuBattle||!alive.current||!token.current||leaving.current||inFlight.current||latest.current?.phase!=='queue')return;
  unlockAttackAudio();setPractice(true);
 };
 useEffect(()=>{
  if(phase!=='finished'||!state.result||state.result.winner===2)return;
  const key=state.matchId??'current-match';
  if(resultSound.current===key)return;
  resultSound.current=key;
  playAttackSound(state.result.winner===state.side?'victory':'defeat');
 },[phase,state.matchId,state.result?.winner,state.side]);
 const screen=useRef(null);
 useEffect(()=>{if(screen.current)screen.current.scrollTop=0},[phase,practice]);
 // Keep this component mounted: /state is both matchmaking and its heartbeat.
 // Replacing only the displayed screen lets a match interrupt CPU play at once.
 if(practice&&phase==='queue'&&CpuBattle)return <CpuBattle saved={saved} onTitle={()=>setPractice(false)} waitingForMatch queueError={error} visitorCount={visitorCount}/>;
 return <main ref={screen} className="online-screen">
  <header>
   <h1>{(state.ratedCpu||initialRatedCpu&&!state.matchId)?'レートCPU戦':'オンライン対戦'}</h1>
   {seconds!==null&&<strong className={'online-time'+(seconds<=10?' urgent':'')}>残り {seconds} 秒</strong>}
   <button type="button" className="ghost online-exit" onClick={quit} disabled={leaving.current}>{['battle','selection'].includes(phase)?'降参':['queue','connecting'].includes(phase)?'キャンセル':'戻る'}</button>
  </header>
  {['lobby','connecting','queue'].includes(phase)&&<p className="online-presence" role="status">{presenceText(visitorCount)}</p>}
  {removedMoves.length>0&&<RemovedMovesModal removed={removedMoves} onClose={()=>setRemovedMoves([])}/>}
  {updateRequired&&<UpdateRequiredModal onClose={()=>setUpdateRequired(false)}/>}
  {error&&<p role="alert">{error}{token.current&&' 自動で再接続します。'}</p>}
  {['selection','battle','finished'].includes(phase)&&state.players&&<Players state={state}/>}
  {state.queueRatedCpu&&['selection','battle'].includes(phase)&&<p className="online-match-found" role="status">対人相手を探しています。条件に合う相手が見つかると、このCPU戦をレート変動なしで中断します。</p>}
  {phase==='no-party'&&<section className="online-wait"><p>6人全員の技を4つ選び、構築を保存してください。</p><button className="primary" onClick={onBuild}>構築を組む</button></section>}
  {phase==='expired'&&<section className="online-wait"><p>接続の有効期限が切れました。</p><button className="primary" onClick={quit}>タイトルに戻る</button></section>}
  {phase==='lobby'&&<>
   <h2>保存したパーティ</h2>
   <div className="online-roster">{saved.ids.map(id=><Mini key={id} id={id}/>)}</div>
   <div className="online-lobby">
    {initialRatedCpu?<section>
     <h2>レートCPU戦</h2><PlayerProfile onChange={setProfile}/>
     <p>CPUレート1000固定。勝利のレート上昇は通常の1/2、敗北の減少は通常どおり。</p>
     <button className="primary" disabled={!profile} onClick={()=>join('',true)}>レートCPU戦を開始</button>
    </section>:<>
    <section>
     <h2>ランダム対戦</h2>
     <PlayerProfile onChange={setProfile}/>
     <p>{!profile&&'ニックネームを登録してください。'}ランダム対戦ではレートが変動します。{lowerOnly?'よわい（自分より低いレートのみ）':'ふつう（レート制限なし）'}</p>
     {allowRatedCpu&&<p>レートCPUとの対戦を許可中（対人戦優先）</p>}
     <button className="primary" disabled={!profile} onClick={()=>join('')}>相手を探す</button>
     
    </section>
    <form onSubmit={e=>{e.preventDefault();if(code.length>=4)join(code)}}>
     <h2>合言葉対戦</h2>
     <label htmlFor="online-code">2人で同じ英数字を入力してください。ゲストでも参加でき、レートは変動しません。</label>
     <input id="online-code" value={code} maxLength={8} placeholder="半角英数字 4〜8文字" autoComplete="off" autoCapitalize="characters" spellCheck="false" onChange={e=>setCode(e.target.value.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8))}/>
     <button className="primary" disabled={code.length<4}>合言葉で対戦</button>
    </form></>}
   </div>
   <button className="ghost" onClick={onBuild}>構築を変更</button>
  </>}
  {['restoring','connecting','queue'].includes(phase)&&<section className="online-wait" role="status">
   <h2>{phase==='restoring'?'対戦に復帰中…':phase==='connecting'?'サーバーに接続中…':'対戦相手を探しています'}</h2>
   {phase==='connecting'&&<p>サーバーの起動に1分ほどかかる場合があります。</p>}
   {phase==='queue'&&<p>{state.code?'合言葉　'+state.code:'ランダム対戦 ・ '+(state.lowerOnly?'よわい':'ふつう')}</p>}
   {phase==='queue'&&CpuBattle&&<div className="online-practice-choice">
    <button type="button" className="primary" onClick={startPractice} disabled={busy||leaving.current||removedMoves.length>0}>待ちながらCPU戦</button>
    <p>CPU戦をしながら待つこともできます。相手が見つかると、自動で対人戦の選出画面に切り替わります。</p>
   </div>}
  </section>}
  {phase==='selection'&&<>
   <p className="online-match-found" role="status">{state.ratedCpu?'CPUとのレート戦です。対戦する3人を選んでください。':'対戦相手が見つかりました。対戦する3人を選んでください。'}</p>
   <h2>相手のパーティ</h2>
   <div className="online-roster">{state.preview[1-state.side].map(id=><Mini key={id} id={id}/>)}</div>
   <h2>自分のパーティ　{selected.length} / 3</h2>
   <div className="online-roster">{state.preview[state.side].map(id=>
    <button key={id} aria-pressed={selected.includes(id)} disabled={busy||state.selected||selected.length===3&&!selected.includes(id)} onClick={()=>choose(id)}>
     <Mini id={id} item={saved.loadouts?.[id]?.item} showItem/>{selected.includes(id)&&<span className="online-order">{selected.indexOf(id)+1}</span>}
    </button>)}</div>
   <button className="primary online-confirm" disabled={busy||state.selected||selected.length!==3} onClick={()=>send('/select',{ids:selected})}>{state.selected?'相手の選出待ち':'選出確定'}</button>
  </>}
  {b&&<>
   <div className="online-field"><strong>ターン {b.turn}</strong>
    {b.psychicTerrain>0&&<span>サイコフィールド {b.psychicTerrain}T</span>}
     {b.mistyTerrain>0&&<span>ミストフィールド {b.mistyTerrain}T</span>}{b.grassyTerrain>0&&<span>グラスフィールド {b.grassyTerrain}T</span>}{b.electricTerrain>0&&<span>エレキフィールド {b.electricTerrain}T</span>}
    {b.trickRoom>0&&<span>トリックルーム {b.trickRoom}T</span>}
     {b.magicRoom>0&&<span>マジックルーム {b.magicRoom}T（持ち物無効）</span>}
    {b.gravity>0&&<span>じゅうりょく {b.gravity}T</span>}
    {[state.side,1-state.side].map(i=><React.Fragment key={i}>
     {b.reflect?.[i]>0&&<span>{i===state.side?'自分':'相手'}のリフレクター {b.reflect[i]}T</span>}
     {b.lightScreen?.[i]>0&&<span>{i===state.side?'自分':'相手'}のひかりのかべ {b.lightScreen[i]}T</span>}
    </React.Fragment>)}
    {b.stealthRock?.[state.side]&&<span>自陣に岩</span>}{b.stickyWeb?.[state.side]&&<span>自陣ねばねばネット</span>}{b.stickyWeb?.[1-state.side]&&<span>相手ねばねばネット</span>}{b.spikes?.[state.side]>0&&<span>自陣まきびし {b.spikes[state.side]}層</span>}{b.spikes?.[1-state.side]>0&&<span>相手まきびし {b.spikes[1-state.side]}層</span>}{b.toxicSpikes?.[state.side]>0&&<span>自陣どくびし {b.toxicSpikes[state.side]}層</span>}{b.toxicSpikes?.[1-state.side]>0&&<span>相手どくびし {b.toxicSpikes[1-state.side]}層</span>}
    {b.stealthRock?.[1-state.side]&&<span>相手側に岩</span>}
   </div>
   <div className={'online-versus'+(b.psychicTerrain>0?' online-psychic-field':'')}>
    <Fighter c={b.enemy} stealthRock={b.stealthRock?.[1-state.side]} frameKey={frame?.key} hitEffect={frame?.enemyEffect} notice={{ability:frame?.ability?.side===1-state.side?frame.ability:null,itemNotice:frame?.itemNotice?.side===1-state.side?frame.itemNotice:null,statNotice:frame?.statNotice?.side===1-state.side?frame.statNotice:null}}/>
    <Fighter c={own} own stealthRock={b.stealthRock?.[state.side]} frameKey={frame?.key} hitEffect={frame?.ownEffect} notice={{ability:frame?.ability?.side===state.side?frame.ability:null,itemNotice:frame?.itemNotice?.side===state.side?frame.itemNotice:null,statNotice:frame?.statNotice?.side===state.side?frame.statNotice:null}}/>
   </div>
   <BattleLog logs={b.logs} revision={frame?.key??state.revision}/>
  </>}
  {phase==='battle'&&<section>
   <div className="online-controls">
    <strong role="status">{animating?'演出中…':state.waiting?'相手の行動待ち':!allowed.length?'相手の交代待ち':b.pending?'交代先を選択':'行動を選択'}</strong>
    <button aria-pressed={!switchTab} onClick={()=>setTab('move')} disabled={animating||b.pending}>技</button>
    <button aria-pressed={!!switchTab} onClick={()=>setTab('switch')} disabled={animating}>交代</button>
    <button type="button" className="opponent-party-button" onClick={()=>setOpponentOpen(true)}>相手の構築</button>
   </div>
   {switchTab?<div className="online-roster online-reserves">{b.own.map((c,index)=>
    <button key={c.id} disabled={busy||!can('switch',index)} onClick={()=>act('switch',index)}><Mini id={c.id}/>{c.hp}/{c.maxHp} HP<br/>{ailments[c.status]}</button>)}
   </div>:<div className="moves online-shared-moves">{(can('move',-1)?[struggle]:own.moves).map((m,i)=>{
    const index=m.struggle?-1:i,range=onlineDamageRange({...state,battle:b},m);
    return <MoveButton key={m.name} m={m} pp={own.pp[index]??0} range={range} disabled={busy||animating} locked={!can('move',index)} onUse={()=>act('move',index)} onInspect={setInspectMove}/>;
   })}</div>}
  </section>}
  {phase==='finished'&&<section className="online-wait online-result">
   <div className="online-result-heading"><h2>{state.result.winner===2?'引き分け':state.result.winner===state.side?'勝利！':'敗北…'}</h2><p>{resultReason(state.result,state.side)}</p></div>
   <RatingResult state={state}/>
   <div className="online-result-actions"><button type="button" className="primary" disabled={busy} onClick={rematch}>{busy?'再戦準備中…':'再戦'}</button><button type="button" className="ghost" disabled={busy} onClick={quit}>タイトルに戻る</button></div>
  </section>}
  {pilotCanViewBuilds&&<section className="online-postgame-builds" aria-label="対戦相手の構築確認（試験機能）">
   <button type="button" className="ghost" onClick={togglePostgameBuild} disabled={postgameBuild.busy}>
    {postgameBuildVisible?'相手の構築詳細を閉じる':'相手の構築詳細を見る'}
   </button>
   {postgameBuildVisible&&postgameBuild.matchId===state.matchId&&<>
    {postgameBuild.busy&&<p role="status">構築を確認中…</p>}
    {postgameBuild.error&&<p role="alert">{postgameBuild.error}</p>}
    {postgameBuild.builds&&<div className="online-postgame-build-list">
     {postgameBuild.builds.map(build=>{
      const c=character(build.id);
      const labels=['H','A','B','C','D','S'];
      const nature=build.nature??[];
      const changes=nature.map((value,i)=>i===0||value===100?null:labels[i]+(value>100?'↑':'↓')).filter(Boolean).join(' ');
      return <article className="online-postgame-build-entry" key={build.id}>
       <div className="online-postgame-build-heading"><Mini id={build.id}/></div>
       <p><strong>特性：</strong>{build.ability??c?.ability??'なし'}</p>
       <p><strong>持ち物：</strong>{items[build.item]?.name??'持ち物なし'}</p>
       <p><strong>技：</strong>{build.moves?.join(' ／ ')||'不明'}</p>
       <p><strong>育成：</strong>{(build.points??[]).map((num,i)=>labels[i]+num).join(' / ')||'不明'}</p>
       <p><strong>能力補正：</strong>{changes||'補正なし'}</p>
       <p><strong>個体値：</strong>{(build.ivs??[]).map((num,i)=>labels[i]+num).join(' / ')||'不明'}</p>
      </article>;
     })}
    </div>}
   </>}
  </section>}
  {opponentOpen&&state.preview&&<OpponentPartyModal publicEntries={onlineOpponentPartyEntries(state.preview[1-state.side],b?.enemySeen,roster)} onClose={closeOpponent}/>}
  {inspectMove&&createPortal(<div className="info-backdrop" onClick={()=>setInspectMove(null)}><section className="info-dialog" role="dialog" aria-modal="true" aria-label={inspectMove.name} onClick={e=>e.stopPropagation()}><div className="info-heading"><h2>{inspectMove.name}</h2><button className="ghost" onClick={()=>setInspectMove(null)}>閉じる</button></div><Types values={[inspectMove.type]}/><p>{{physical:'物理',special:'特殊',status:'変化'}[inspectMove.category]}　威力 {inspectMove.fixedDamage?'固定'+inspectMove.fixedDamage:inspectMove.power||'—'}　命中 {inspectMove.accuracy||'—'}</p><p>{inspectMove.description}</p></section></div>,document.body)}
  {exitPrompt&&createPortal(<div className="info-backdrop" onClick={()=>setExitPrompt(null)}><section role="alertdialog" aria-modal="true" aria-label={exitPrompt==='surrender'?'降参の確認':'退出の確認'} className="info-dialog surrender-dialog online-exit-dialog" onClick={e=>e.stopPropagation()}><div className="info-heading"><h2>{exitPrompt==='surrender'?'降参しますか？':'サーバーに接続できません'}</h2></div><p>{exitPrompt==='surrender'?'降参すると、この対戦は敗北になります。':'退出が届かない場合は切断扱いになります。タイトルに戻りますか？'}</p><div className="surrender-actions"><button type="button" className="ghost" onClick={()=>setExitPrompt(null)}>キャンセル</button><button type="button" className="surrender-confirm" onClick={()=>leave(exitPrompt==='retry')}>{exitPrompt==='surrender'?'降参する':'タイトルに戻る'}</button></div></section></div>,document.body)}
 </main>
}



