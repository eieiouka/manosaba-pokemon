import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {START_RATING,MIN_RATING,ranks,rankThresholds,rankOf,nextRating,ratingFloor} from './ladder.js';
import {MatchHistory} from './match-history.jsx';
import {exportPartyBundle,importPartyBundle,partyBundleKeys} from './build-storage.js';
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
  if(!res.ok||!data)throw Object.assign(Error(data?.error||'サーバーの応答を確認できません。'),{status:res.status,code:data?.code});
  return data;
 }catch(e){
  if(e.status)throw e;
  throw Error('対戦サーバーに接続できません。通信環境をご確認ください。');
 }finally{clearTimeout(timer)}
}

// The credential stays in this browser. The server owns ratings; both sides
// derive display ranks from the same current thresholds.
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
  return profileKey()&&typeof p?.nickname==='string'&&Number.isFinite(p.rating)?
   {...p,rank:rankOf(p.rating),nextRating:nextRating(p.rating)}:null;
 }catch{return null}
}
export function cacheProfile(p){
 try{
  if(!p)localStorage.removeItem(cache);
  else{
   const {nickname,rating,wins,losses,draws}=p;
   localStorage.setItem(cache,JSON.stringify({nickname,rank:rankOf(rating),rating,nextRating:nextRating(rating),wins,losses,draws}));
  }
 }catch{/* The live server record remains authoritative. */}
}

function Record({profile:p}){
 const floor=ratingFloor(p.rating),next=nextRating(p.rating);
 return <div className="profile-record">
  <div className="profile-grade"><b>{rankOf(p.rating)}</b><strong><small>レート</small> {p.rating}</strong></div>
  {next!==null?<>
   <progress aria-label="次のランクまで" max={next-floor} value={Math.max(0,p.rating-floor)}/>
   <p>次のランクまであと <b>{next-p.rating}</b> ポイント</p>
  </>:<p>最高ランクに到達しました！</p>}
  <p className="profile-note">レート下限：{floor}（対戦では降格なし）</p>
  <div className="profile-stats">{[['勝利',p.wins],['敗北',p.losses],['引き分け',p.draws]].map(([label,n])=>
   <div key={label}><small>{label}</small><b>{n}</b></div>)}</div>
 </div>
}

export function PlayerProfile({onChange}){
 const [profile,setProfile]=useState(readProfile),[nickname,setNickname]=useState(''),[pending,setPending]=useState(''),[error,setError]=useState('');
 const [pane,setPane]=useState('profile'),[history,setHistory]=useState({records:null,limit:50,pending:false,error:''});
 const [transferCode,setTransferCode]=useState(''),[incomingCode,setIncomingCode]=useState(''),[replaceConfirmed,setReplaceConfirmed]=useState(false),[transferNotice,setTransferNotice]=useState('');
 const [avoidPendingId,setAvoidPendingId]=useState(null),[avoidError,setAvoidError]=useState(null);
 const dialog=useRef(null),generation=useRef(0),historyGeneration=useRef(0),historyButton=useRef(null),heading=useRef(null);
 const clearHistory=()=>{
  historyGeneration.current++;
  setHistory({records:null,limit:50,pending:false,error:''});
 };
 const update=p=>{
  cacheProfile(p);setProfile(p);setNickname(p?.nickname??'');onChange?.(p);window.dispatchEvent(new Event('manosaba-profile-change'));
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
 const setAvoidOpponent=async record=>{
  if(!record?.avoidEligible||avoidPendingId||profile?.nickname!=='計画性のないナノカちゃん')return;
  const key=profileKey(),matchId=record.id;
  if(!key)return;
  setAvoidPendingId(matchId);setAvoidError(null);
  try{
   const {avoided}=await request('/avoid-opponent',null,{profileKey:key,matchId,avoid:!record.avoided},18000);
   if(profileKey()!==key)return;
   setHistory(previous=>({...previous,records:previous.records?.map(item=>item.id===matchId?{...item,avoided:!!avoided}:item)??null}));
  }catch(e){if(profileKey()===key)setAvoidError({id:matchId,message:e.message})}
  finally{setAvoidPendingId(null)}
 };
 const openTransfer=()=>{clearHistory();setPane('transfer');setError('');setTransferCode('');setIncomingCode('');setReplaceConfirmed(false);setTransferNotice('')};
 const issueTransfer=async()=>{
  if(pending)return;
  const seq=++generation.current;
  setPending('コード発行中…');setError('');setTransferCode('');setTransferNotice('');
  try{
   const key=profileKey();
   if(!key||!profile)throw Error('先にプロフィールを登録してください。');
   const health=await request('/health',null,undefined,30000);
   if(!health.features?.includes('party-bundle-transfer'))throw Error('引き継ぎサーバーを更新中です。更新後にコードを発行してください。');
   const data=await request('/transfer/create',null,{profileKey:key,partyBundle:exportPartyBundle()},30000);
   if(seq!==generation.current)return;
   if(!/^[a-f0-9]{20}$/.test(data.code??''))throw Error('コードを発行できませんでした。');
   setTransferCode(data.code.toUpperCase().match(/.{1,4}/g).join('-'));
   setTransferNotice('有効期限は10分、使用は1回限りです。');
  }catch(e){if(seq===generation.current)setError(e.message)}
  finally{if(seq===generation.current)setPending('')}
 };
 const redeemTransfer=async()=>{
  if(pending||!replaceConfirmed)return;
  const seq=++generation.current;
  setPending('引き継ぎ中…');setError('');setTransferNotice('');
  try{
   if(sessionStorage.getItem('manosaba-pvp-token'))throw Error('先にオンライン対戦を終了してください。');
   const code=incomingCode.replace(/[\s-]/g,'').toLowerCase();
   if(!/^[a-f0-9]{20}$/.test(code))throw Error('20桁の引き継ぎコードを入力してください。');
   const storage=localStorage,keys=[...partyBundleKeys(),credential,cache],previous=keys.map(k=>storage.getItem(k));
   // Check local persistence before consuming the one-use code.
   storage.setItem('manosaba-transfer-check','1');storage.removeItem('manosaba-transfer-check');
   const health=await request('/health',null,undefined,30000);
   if(!health.features?.includes('party-bundle-transfer'))throw Error('引き継ぎサーバーを更新中です。更新後にお試しください。');
   const data=await request('/transfer/redeem',null,{code},30000);
   if(seq!==generation.current)return;
   if(!/^[a-f0-9]{64}$/.test(data.profileKey??'')||!data.profile)throw Error('引き継ぎ情報を確認できませんでした。');
   if(!data.partyBundle)throw Error('旧形式のコードです。引き継ぎ元を再読み込みして新しいコードを発行してください。');
   try{
    importPartyBundle(data.partyBundle,storage);
    storage.setItem(credential,data.profileKey);
    storage.setItem(cache,JSON.stringify(data.profile));
   }catch{
    for(let i=0;i<keys.length;i++)try{if(previous[i]===null)storage.removeItem(keys[i]);else storage.setItem(keys[i],previous[i])}catch{}
    throw Error('端末に保存できませんでした。引き継ぎ元でコードを再発行してください。');
   }
   window.location.reload();
  }catch(e){if(seq===generation.current)setError(e.message)}
  finally{if(seq===generation.current)setPending('')}
 };
 const nameLength=Array.from(nickname.trim()).length;
 const saving=pending==='保存中…'||pending==='コード発行中…'||pending==='引き継ぎ中…';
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
   onCancel={e=>{if(saving)e.preventDefault()}} onClose={()=>{generation.current++;clearHistory();setPane('profile');setPending('');setTransferCode('');setIncomingCode('')}}>
   <div className="profile-top"><h2 id="profile-heading" ref={heading} tabIndex={-1}>{pane==='history'?'対戦記録':pane==='transfer'?'データ引き継ぎ':'プロフィール'}</h2>
    <button type="button" className="ghost" disabled={saving} onClick={()=>dialog.current.close()}>閉じる</button></div>
   {pane==='history'?<>
    <div className="history-toolbar">
     <button type="button" className="ghost" onClick={()=>{clearHistory();setPane('profile')}}>← プロフィール</button>
     <button type="button" className="ghost" disabled={history.pending} onClick={loadHistory}>更新</button>
    </div>
    <MatchHistory {...history} onRetry={loadHistory} onAvoid={setAvoidOpponent} avoidPendingId={avoidPendingId} avoidError={avoidError}/>
   </>:pane==='transfer'?<>
    <button type="button" className="ghost" disabled={saving} onClick={()=>{setPane('profile');setError('');setTransferCode('');setIncomingCode('')}}>← プロフィール</button>
    <div className="transfer-section">
     <h3>この端末から引き継ぐ</h3>
     <p>現在のプロフィール・レート・戦績と保存済みの構築9枠（構築名・使用中の枠を含む）を、別の端末で利用できます。</p>
     <button type="button" className="primary" disabled={!!pending||!profile} onClick={issueTransfer}>引き継ぎコードを発行</button>
     {transferCode&&<><label htmlFor="transfer-code-out">引き継ぎコード</label><input id="transfer-code-out" className="transfer-code" readOnly value={transferCode} onFocus={e=>e.target.select()}/><button type="button" className="ghost" onClick={async()=>{try{await navigator.clipboard.writeText(transferCode);setTransferNotice('コードをコピーしました。10分以内に引き継いでください。')}catch{setTransferNotice('コード欄を選択してコピーしてください。')}}}>コピー</button><p>コードを他の人に教えないでください。</p></>}
     {transferNotice&&<p role="status">{transferNotice}</p>}
    </div>
    <div className="transfer-section">
     <h3>別の端末から引き継ぐ</h3>
     <label htmlFor="transfer-code-in">引き継ぎコード</label>
     <input id="transfer-code-in" className="transfer-code" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" value={incomingCode} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} disabled={saving} onChange={e=>setIncomingCode(e.target.value.toUpperCase())}/>
     <label className="transfer-confirm"><input type="checkbox" checked={replaceConfirmed} disabled={saving} onChange={e=>setReplaceConfirmed(e.target.checked)}/> この端末のプロフィールと構築9枠を引き継ぎ元に置き換える</label>
     {profile&&<p>この端末の元のプロフィールに戻すには、元の端末または別の引き継ぎ手段が必要です。</p>}
     <button type="button" className="primary" disabled={!!pending||!replaceConfirmed||!(/^[0-9A-F]{20}$/.test(incomingCode.replace(/[\s-]/g,'')))} onClick={redeemTransfer}>引き継ぐ</button>
     <p>元の端末でも引き続き遊べます。同じプロフィールの構築9枠と戦績は自動同期されます。</p>
    </div>
    {pending&&<p role="status">{pending}</p>}
    {error&&<p role="alert">{error}</p>}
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
    <p>名前とランクは対戦相手に表示されます。レート・戦績・対戦記録は本人と認証済みの運営のみ確認できます。運営は接続数などの匿名集計も確認できます。</p>
   </form>
   {profile?<Record profile={profile}/>:<div className="profile-start"><b>{ranks[0]}</b>　初期レート {START_RATING}</div>}
   {profile&&<button type="button" ref={historyButton} className="profile-history-open" disabled={!!pending} onClick={()=>{setPane('history');loadHistory()}}>対戦記録を見る<span aria-hidden="true">›</span></button>}
   <button type="button" className="profile-history-open" disabled={!!pending} onClick={openTransfer}>データ引き継ぎ<span aria-hidden="true">›</span></button>
   <p>ランダム対戦の結果でレートが変わります。CPU戦・合言葉対戦・記録対象外の対戦は勝敗数に含みません。</p>
   <details>
    <summary>ランク一覧と昇格条件</summary>
    <p>上位ほど昇格に必要なポイントが増えます。通常の対戦では各ランクの最低ラインで止まり、降格しません。ランク基準の変更時には、現在のレートでランクを再判定します。どのランク同士でも対戦できます。</p>
    <ol>{ranks.map((rank,i)=><li key={rank} aria-current={profile?.rank===rank?'true':undefined}>
     <span>{rank}</span><span>{i===0?'初期ランク（下限'+MIN_RATING+'）':rankThresholds[i]+' 以上'}</span>
    </li>)}</ol>
   </details>
   <p className="profile-note">プロフィールはこのブラウザーに保存されます。別の端末に引き継ぐ前にサイトデータを消さないでください。</p>
   </>}
  </dialog>,document.body)}
 </>
}
