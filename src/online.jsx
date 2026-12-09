import React,{useEffect,useRef,useState} from 'react';
import {roster,types,colors,items,struggle} from './data.js';
const api=(import.meta.env.VITE_PVP_URL||'/pvp-api').replace(/\/$/,'');
async function request(path,token,body){
 const res=await fetch(api+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await res.json().catch(()=>({error:'対戦サーバーに接続できません。npm run server を確認してください。'}));if(!res.ok)throw Error(data.error||'通信に失敗しました');return data;
}
const character=id=>roster.find(c=>c.id===id);
function Fighter({c,own}){if(!c)return null;const hp=own?Math.ceil(c.hp/c.maxHp*100):c.hpPercent;return <div className="online-fighter"><img src={'/characters/'+c.id+'.png'} alt=""/><div><strong>{c.name}</strong><div>{c.types.map(t=><span key={t} className="type" style={{background:colors[t]}}>{types[t]}</span>)}</div><progress max="100" value={hp}/><span>{own?c.hp+' / '+c.maxHp:hp+'%'} HP {c.status??''} {c.substitute||c.subHp?'身代わり':''}</span><small>{c.stages?.map((x,i)=>x?['HP','攻撃','防御','特攻','特防','素早さ'][i]+(x>0?'+':'')+x:'').filter(Boolean).join(' / ')}</small></div></div>}
export function OnlineBattle({saved,onTitle,onBuild}){
 const [state,setState]=useState({phase:'connecting'}),[selected,setSelected]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now()),[tab,setTab]=useState('move');
 const token=useRef(null),alive=useRef(false),inFlight=useRef(false),latest=useRef(null),leaving=useRef(false);
 const accept=data=>{const prev=latest.current;if(prev?.matchId===data.matchId&&prev?.revision>data.revision)return;if(prev&&prev.matchId===data.matchId&&prev.revision===data.revision&&((prev.selected&&!data.selected)||(prev.waiting&&!data.waiting)))return;latest.current=data;setState(data)};
 useEffect(()=>{alive.current=true;let cancelled=false,timer=null;const savedToken=sessionStorage.getItem('manosaba-pvp-token');
  const poll=async()=>{if(cancelled||inFlight.current||!token.current)return;try{const data=await request('/state',token.current);if(!cancelled){accept(data);setError('')}}catch(e){if(!cancelled)setError(e.message==='Failed to fetch'?'対戦サーバーに接続できません。npm run server を確認してください。':e.message)}};
  const start=async()=>{if(saved.ids.length!==6){setState({phase:'no-party'});return}try{
    if(savedToken){try{const data=await request('/state',savedToken);if(cancelled)return;token.current=savedToken;accept(data);return}catch{sessionStorage.removeItem('manosaba-pvp-token')}}
    const data=await request('/queue',null,{party:saved});if(cancelled){request('/leave',data.token,{}).catch(()=>{});return}token.current=data.token;sessionStorage.setItem('manosaba-pvp-token',data.token);await poll();
  }catch(e){if(!cancelled){setError(e.message==='Failed to fetch'?'対戦サーバーに接続できません。npm run server を確認してください。':e.message);setState({phase:'error'})}}};
  start();timer=setInterval(poll,800);const clock=setInterval(()=>setNow(Date.now()),250);
  return()=>{cancelled=true;alive.current=false;clearInterval(timer);clearInterval(clock)};
 },[]);
 const send=async(path,body)=>{if(inFlight.current||!token.current)return;inFlight.current=true;setBusy(true);setError('');try{const data=await request(path,token.current,{...body,revision:state.revision});if(alive.current)accept(data)}catch(e){if(alive.current)setError(e.message==='Failed to fetch'?'対戦サーバーに接続できません。npm run server を確認してください。':e.message)}finally{inFlight.current=false;if(alive.current)setBusy(false)}};
 const leave=async()=>{if(leaving.current)return;leaving.current=true;setBusy(true);try{if(token.current)await request('/leave',token.current,{});sessionStorage.removeItem('manosaba-pvp-token');onTitle()}catch(e){leaving.current=false;setBusy(false);setError(e.message==='Failed to fetch'?'対戦サーバーに接続できません。npm run server を確認してください。':e.message)}};
 const quit=()=>{if(state.phase==='battle'||state.phase==='selection'){if(!window.confirm('対戦を終了しますか？'))return}leave()};
 const b=state.battle,own=b?.own[b.ownActive],allowed=state.allowed??[],seconds=state.deadline?Math.max(0,Math.ceil((state.deadline-now)/1000)):null;
 const choose=id=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):s.length<3?[...s,id]:s);
 const card=id=>{const c=character(id);return <div key={id} className="online-mini"><img src={'/characters/'+id+'.png'} alt=""/><span>{c?.short}</span></div>};
 return <main className="online-screen"><header><h1>オンライン対戦</h1><button className="ghost" onClick={quit} disabled={busy}> {['battle','selection'].includes(state.phase)?'降参':'戻る'}</button></header>
 {error&&<p role="alert">{error}</p>}
 {state.phase==='no-party'?<section><p>先に6人の構築を保存してください。</p><button className="primary" onClick={onBuild}>構築を組む</button></section>:null}
 {state.phase==='connecting'||state.phase==='queue'?<section className="online-wait"><h2>対戦相手を探しています</h2><p>{state.phase==='connecting'?'接続中…':'マッチング待機中'}</p><button className="ghost" onClick={leave} disabled={busy}>キャンセル</button></section>:null}
 {state.phase==='error'&&<button className="ghost" onClick={()=>{sessionStorage.removeItem('manosaba-pvp-token');onTitle()}}>タイトルへ</button>}
 {state.phase==='selection'&&<><p>残り {seconds} 秒</p><h2>相手のパーティ</h2><div className="online-roster">{state.preview[1-state.side].map(card)}</div><h2>自分のパーティ：3人を選出</h2><p>選んだ順に先発・控えになります。</p><div className="online-roster">{state.preview[state.side].map(id=><button key={id} className={selected.includes(id)?'chosen':''} disabled={busy||state.selected} onClick={()=>choose(id)}>{card(id)}{selected.includes(id)?selected.indexOf(id)+1:''}</button>)}</div><button className="primary" disabled={busy||state.selected||selected.length!==3} onClick={()=>send('/select',{ids:selected})}>{state.selected?'相手の選出待ち':'選出確定'}</button></>}
 {b&&<><div className="online-field"><span>ターン {b.turn}</span>{seconds!==null&&<span>残り {seconds} 秒</span>}<span>{b.psychicTerrain?'サイコフィールド '+b.psychicTerrain+'T ':''}{b.trickRoom?'トリックルーム '+b.trickRoom+'T ':''}{b.gravity?'じゅうりょく '+b.gravity+'T':''}</span></div><Fighter c={b.enemy}/><Fighter c={own} own/><div className="online-log" aria-live="polite">{b.logs.slice(-10).map((log,i)=><div key={i}>{log}</div>)}</div></>}
 {state.phase==='battle'&&<section><p>{state.waiting?'相手の行動待ち':!allowed.length?'相手の交代待ち':b.pending?'交代先を選択':'行動を選択'}</p><div className="tabs"><button onClick={()=>setTab('move')} disabled={b.pending}>技</button><button onClick={()=>setTab('switch')}>交代</button></div>{b.pending||tab==='switch'?<div className="online-roster">{b.own.map((c,index)=><button key={c.id} disabled={busy||!allowed.some(a=>a.kind==='switch'&&a.index===index)} onClick={()=>send('/action',{action:{kind:'switch',index}})}>{card(c.id)}{c.hp}/{c.maxHp} HP</button>)}</div>:<div className="moves">{(allowed.some(a=>a.kind==='move'&&a.index===-1)?[struggle]:own.moves).map((m,i)=>{const index=m.struggle?-1:i;return <button key={m.name} className="move-button" disabled={busy||!allowed.some(a=>a.kind==='move'&&a.index===index)} onClick={()=>send('/action',{action:{kind:'move',index}})}><strong>{m.name}</strong><span>{types[m.type]} / PP {own.pp[index]??'—'}</span><small>{m.description}</small></button>})}</div>}</section>}
 {state.phase==='finished'&&<section className="result"><h2>{state.result.winner===2?'引き分け':state.result.winner===state.side?'勝利！':'敗北…'}</h2><p>{state.result.reason}</p><button className="primary" onClick={leave}>タイトルに戻る</button></section>}
 </main>
}
