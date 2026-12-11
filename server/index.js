import http from 'node:http';
import {randomUUID,randomInt} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {roster} from '../src/data.js';
import {normalizeTraining} from '../src/training.js';
import {normalizeTeamLoadouts,configuredMoves,hasUnavailableSelection,removeRetiredMoves,isUpdateRemovedSlot} from '../src/build-loadout.js';
import {RELEASES} from '../src/release-notes.js';
import {startSequence,resolveSequence,canUseMove,isTrapped} from '../src/battle.js';
import {createProfiles,ProfileError,profileView} from './profiles.js';
import {excludedMatch} from './history.js';
import {createTransfers} from './transfer.js';
import {createAdmin,createPresence} from './admin.js';

export function normalizeParty(raw){
 raw=removeRetiredMoves(raw).party;
 const ids=raw?.ids;
 if(!Array.isArray(ids)||ids.length!==6||new Set(ids).size!==6||ids.some(id=>!roster.some(c=>c.id===id)))throw Error('6人の構築を保存してください');
 for(const id of ids){
  const item=raw.loadouts?.[id]?.item;
  if(item!=null&&typeof item!=='string')throw Error('持ち物を確認してください');
 }
 const loadouts=normalizeTeamLoadouts(ids,raw.loadouts??{});
 if(ids.some(id=>loadouts[id].moves.some((name,i)=>name===null&&!isUpdateRemovedSlot(raw,id,i))))throw Error('6人全員の技を4つ選んで構築を保存してください');
 const builds=Object.fromEntries(ids.map(id=>{
  const c=roster.find(x=>x.id===id),l=loadouts[id];
  return [id,{...normalizeTraining(c,raw.training?.[id]),ability:l.ability,item:l.item,moves:configuredMoves(c,l).filter(Boolean)}];
 }));
 return {ids:[...ids],builds};
}
const random=()=>randomInt(0,4294967296)/4294967296;
const active=(s,i)=>s.teams[i][s.active[i]];
const reserves=(s,i)=>s.teams[i].map((c,j)=>c.hp>0&&j!==s.active[i]?j:-1).filter(j=>j>=0);
const requiredSides=p=>!p?[0,1]:p.reason==='replacement'?p.sides:[p.side??0];

export function allowedActions(m,i){
 if(!m.state||m.result||m.pendingResult||m.actions[i])return [];
 const s=m.state,p=s.pendingSwitch;
 if(!requiredSides(p).includes(i))return [];
 const swaps=p||!isTrapped(s,i)?reserves(s,i).map(index=>({kind:'switch',index})):[];
 if(p)return swaps;
 const c=active(s,i);
 return [...swaps,...[-1,...c.moves.map((_,j)=>j)].filter(j=>canUseMove(c,j)).map(index=>({kind:'move',index}))];
}
// Keep this an allowlist. In particular, pendingSwitch.actions can contain an
// opponent's still-unplayed move during a pivot and must never be serialized.
const publicCharacter=c=>({
 id:c.id,name:c.name,short:c.short,types:c.types,color:c.color,hpPercent:Math.ceil(100*c.hp/c.maxHp),
 status:c.status,airborne:c.airborneMove!=null,confusion:!!c.confusion,stages:c.stages,substitute:!!c.subHp,drowsy:!!c.drowsy,taunted:!!c.taunted,
 ability:c.revealedAbility?c.ability:null,item:c.revealedItem??null,activeItem:c.revealedItem&&c.item===c.revealedItem?c.item:null,
 moves:c.revealedMoves.map(j=>c.moves[j]?.name).filter(Boolean),fainted:!!c.fainted,
 reflect:c.reflect??0,lightScreen:c.lightScreen??0,perishCount:c.perishCount??0,critRank:c.critRank,accuracyStage:c.accuracyStage,evasionStage:c.evasionStage
});
const localize=(log,i)=>log.replaceAll('A：',i===0?'自分の':'相手の').replaceAll('B：',i===1?'自分の':'相手の');
function ratingView(m,i){
 const profile=m.finalProfiles?m.finalProfiles[i]:profileView(m.players[i].profile);
 return {rated:!!m.rated,profile,ratingChange:m.changes?.[i]??null,recordExcluded:!!m.recordExcluded};
}
// Reuse exactly the same visibility boundary for each animation snapshot.
function battleView(s,i){return {
   turn:s.turn,own:s.teams[i],ownActive:s.active[i],enemy:publicCharacter(active(s,1-i)),
   enemySeen:s.teams[1-i].filter(c=>c.seen).map(publicCharacter),logs:s.logs.slice(-50).map(log=>localize(log,i)),
   psychicTerrain:s.psychicTerrain,gravity:s.gravity,trickRoom:s.trickRoom,stealthRock:s.stealthRock,
   reflect:[0,1].map(j=>active(s,j).reflect??0),lightScreen:[0,1].map(j=>active(s,j).lightScreen??0),pending:!!s.pendingSwitch
 }}
function retainAnimation(m,steps){m.animation={id:(m.animation?.id??0)+1,steps};}
export function view(m,i,serverNow=Date.now()){
 const s=m.state;
 return {
  phase:m.result?'finished':s?'battle':'selection',matchId:m.id,side:i,revision:m.revision,
  ...ratingView(m,i),players:m.players.map((p,side)=>{
   const profile=m.finalProfiles?m.finalProfiles[side]:profileView(p.profile);
   return {nickname:profile?.nickname??'ゲスト',rank:profile?.rank??null};
  }),
  preview:m.players.map(p=>p.party.ids),selected:!!m.selections[i],selection:m.selections[i]??[],
  code:m.players[i].code,waiting:!!m.actions[i],serverNow,deadline:m.deadline,result:m.result,allowed:allowedActions(m,i),
  battle:s?battleView(s,i):null,
  animation:m.animation?{id:m.animation.id,frames:m.animation.steps.map(step=>({
   battle:battleView(step.state,i),delay:step.delay,sound:step.sound??null,
   ability:step.ability??null,itemNotice:step.itemNotice??null,statNotice:step.statNotice??null
  }))}:null
 };
}
const defaultOrigins=['http://localhost:5173','http://127.0.0.1:5173','https://manosaba-pokemon.vercel.app'];
export function createServer({origins=defaultOrigins,selectionMs=120000,turnMs=90000,disconnectMs=45000,repeatOpponentDelayMs=30000,clock=Date.now,profiles=createProfiles(),handlePersistence,flush,adminPassword=process.env.ADMIN_PASSWORD||''}={}){
 if(!Number.isFinite(repeatOpponentDelayMs)||repeatOpponentDelayMs<0)throw Error('Invalid repeat opponent delay');
 const sessions=new Map(),matches=new Map(),playing=new Map();
 const transfers=createTransfers(clock);
 // Named players share a single ranked queue at every rank. Legacy guests
 // only play other guests randomly, but any pair may share a private code.
 // Keep every waiter so a previous opponent cannot block a new arrival.
 const queue=new Map(),recentOpponents=new WeakMap();
 const presence=createPresence(clock);
 const live=()=>{
  const now=clock(),activeMatches=[...matches.values()].filter(m=>!m.result&&!m.pendingResult);
  const waiting=[...queue.values()].filter(p=>now-p.last<disconnectMs);
  return {...presence.counts(),waiting:waiting.length,rankedWaiting:waiting.filter(p=>!p.code&&p.profile).length,
   privateWaiting:waiting.filter(p=>p.code).length,guestWaiting:waiting.filter(p=>!p.code&&!p.profile).length,
   activeMatches:activeMatches.length,selectingMatches:activeMatches.filter(m=>!m.state).length,
   battlingMatches:activeMatches.filter(m=>m.state).length,onlinePlayers:activeMatches.reduce((n,m)=>n+m.players.filter(p=>now-p.last<disconnectMs).length,0),
   now};
 };
 const admin=createAdmin({password:adminPassword,profiles,handlePersistence,flush,live});
 const queueKey=p=>p.code||(p.profile?'@ranked':'@guest');
 const release=p=>{if(p.profile&&playing.get(p.profile)===p)playing.delete(p.profile)};
 const remove=p=>{
  if(queue.get(p.token)===p)queue.delete(p.token);
  release(p);
  sessions.delete(p.token);
 };
 const finish=(m,winner,reason)=>{
  if(m.result)return;
  if(m.finalizing)return m.finalizing;
  // A failed synchronous save must retry the same outcome, even if its timer
  // expires or the other participant sends /leave before the retry succeeds.
  const completion=m.pendingResult??{winner,reason,finishedAt:clock()};
  m.pendingResult=completion;
  m.finalizing=(async()=>{
   profiles.settle(m,completion.winner,completion);
   if(flush&&!m.recordExcluded&&!await flush())throw new ProfileError('対戦記録を保存できませんでした。時間をおいて再度お試しください。',503);
   // Keep the result stable even if another game finishes before the player reloads.
   m.finalProfiles=m.players.map(p=>profileView(p.profile));
   const [left,right]=m.players;
   // Record exclusions affect statistics only, not random matchmaking.
   // Do not replace the last random opponent with a private-room opponent,
   // and do not advance this memory until result persistence succeeds.
   if(!left.code&&left.profile&&right.profile){
    recentOpponents.set(left.profile,{opponent:right.profile,searchSince:null});
    recentOpponents.set(right.profile,{opponent:left.profile,searchSince:null});
   }
   m.players.forEach(release);
   m.result={winner:completion.winner,reason:completion.reason};m.revision++;m.deadline=null;m.finished=completion.finishedAt;
   delete m.pendingResult;
  })().finally(()=>{m.finalizing=null});
  return m.finalizing;
 };
 const repeatedPair=(left,right)=>!left.code&&left.profile&&right.profile&&(
  recentOpponents.get(left.profile)?.opponent===right.profile||recentOpponents.get(right.profile)?.opponent===left.profile
 );
 const repeatReadyAt=(left,right)=>Math.max(
  recentOpponents.get(left.profile)?.searchSince??left.queuedAt,
  recentOpponents.get(right.profile)?.searchSince??right.queuedAt
 )+repeatOpponentDelayMs;
 const startMatch=(waiting,p)=>{
  queue.delete(waiting.token);queue.delete(p.token);
  const profileCards=[waiting,p].map(player=>profileView(player.profile));
  const recordExcluded=excludedMatch(profileCards);
  const rated=!recordExcluded&&!p.code&&!!waiting.profile&&!!p.profile&&p.profile!==waiting.profile;
  const m={id:randomUUID(),players:[waiting,p],profileCards,recordExcluded,rated,selections:[null,null],actions:[null,null],
   state:null,result:null,revision:0,deadline:clock()+selectionMs};
  // Start the disconnect grace at matchmaking, not the last queue poll.
  waiting.last=p.last=clock();
  matches.set(m.id,m);waiting.match=m;p.match=m;
 };
 const matchQueued=()=>{
  const now=clock(),pools=new Map();
  for(const p of queue.values()){
   if(now-p.last>=disconnectMs){remove(p);continue}
   const key=queueKey(p),pool=pools.get(key)??[];
   pool.push(p);pools.set(key,pool);
  }
  for(let pending of pools.values())while(pending.length>1){
   let pair;
   // Prefer the oldest compatible nonrepeat pair throughout the pool before
   // using the timeout fallback, even when the oldest two are a repeat pair.
   for(let i=0;i<pending.length-1&&!pair;i++)for(let j=i+1;j<pending.length;j++){
    if(!repeatedPair(pending[i],pending[j])){pair=[pending[i],pending[j]];break}
   }
   if(!pair)for(let i=0;i<pending.length-1&&!pair;i++)for(let j=i+1;j<pending.length;j++){
    if(now>=repeatReadyAt(pending[i],pending[j])){pair=[pending[i],pending[j]];break}
   }
   if(!pair)break;
   startMatch(...pair);pending=pending.filter(p=>!pair.includes(p));
  }
 };
 const repeatWaitUntil=p=>{
  if(p.code||!p.profile)return null;
  const deadlines=[...queue.values()].filter(other=>other!==p&&queueKey(other)===queueKey(p)&&repeatedPair(p,other))
   .map(other=>repeatReadyAt(p,other)).filter(deadline=>deadline>clock());
  return deadlines.length?Math.min(...deadlines):null;
 };
 const enqueue=p=>{
  const previous=!p.code&&p.profile&&recentOpponents.get(p.profile);
  // This fixed deadline survives cancellation, token changes and renaming.
  // Both players get 30 seconds from their first random requeue after the
  // previous completed match; repeated clicks neither skip nor restart it.
  if(previous&&previous.searchSince===null)previous.searchSince=p.queuedAt;
  queue.set(p.token,p);matchQueued();
 };
 const startSelectedBattle=m=>{
  if(m.state||m.result||!m.selections.every(Boolean))return;
  const steps=startSequence(m.selections[0],m.selections[1],m.players.map(p=>p.party.ids),{playerBuilds:m.players[0].party.builds,cpuBuilds:m.players[1].party.builds,pvp:true});
  m.state=steps.at(-1).state;retainAnimation(m,steps);
  m.revision++;m.deadline=clock()+turnMs;
 };
 const settle=async m=>{
  if(m.result)return;
  if(m.pendingResult)return finish(m,m.pendingResult.winner,m.pendingResult.reason);
  const now=clock(),disconnected=m.players.map(p=>now-p.last>=disconnectMs);
  // Determine the outcome on the server, independent of who polls first.
  // A single disconnected player forfeits; only a simultaneous loss of
  // both connections is a draw. A completed result cannot be overwritten.
  if(disconnected[0]||disconnected[1]){
   const winner=disconnected[0]&&disconnected[1]?2:disconnected[0]?1:0;
   return finish(m,winner,'切断');
  }
  if(now<m.deadline)return;
  if(!m.state){
   for(const i of [0,1])if(!m.selections[i])m.selections[i]=m.players[i].party.ids.slice(0,3);
   startSelectedBattle(m);return;
  }
  const missing=requiredSides(m.state.pendingSwitch).filter(i=>!m.actions[i]);
  return finish(m,missing.length===1?1-missing[0]:2,'時間切れ');
 };
 const ensureAvailable=profile=>{
  if(playing.has(profile))throw new ProfileError('このプロフィールはすでに対戦中か待機中です',409);
 };
 const checkAvailable=async profile=>{
  const old=playing.get(profile);
  if(!old)return;
  if(old.match)await settle(old.match);
  else if(clock()-old.last>=disconnectMs)remove(old);
  ensureAvailable(profile);
 };
 const tick=setInterval(()=>{
  const now=clock();transfers.prune();matchQueued();
  for(const m of matches.values()){
   void settle(m).catch(()=>{/* Keep the terminal outcome and retry on the next tick. */});
   if(m.result&&now-m.finished>600000){matches.delete(m.id);m.players.forEach(remove)}
  }
 },1000);tick.unref();
 const server=http.createServer(async(req,res)=>{
  if(await admin(req,res))return;
  const origin=req.headers.origin;
  if(origin&&origins.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');res.setHeader('Cache-Control','no-store');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
  if(origin&&!origins.includes(origin))return json(403,{error:'許可されていない接続元'});
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
  const path=req.url.split('?')[0];
  if(handlePersistence){
   try{if(await handlePersistence(req,res))return}
   catch{return json(503,{error:'戦績の保存先に接続できません。時間をおいて再度お試しください。'})}
  }
  if(path==='/health'&&req.method==='GET')return json(200,{ok:true,codes:true,profiles:true,history:true,version:3,releaseId:RELEASES[0].id,features:['room-code','expanded-moves','profiles','ladder','match-history','battle-animation','device-transfer','admin-dashboard','presence','freeze-rules-v2','party-bundle-transfer','pvp-usage','party-sync','public-leaderboard','avoid-repeat-opponents']});
  try{
   if(path==='/leaderboard'&&req.method==='GET'){
    const params=new URL(req.url,'http://localhost').searchParams,order=params.get('order')??'rating',offset=Number(params.get('offset')??0);
    if(!['rating','winRate'].includes(order)||!Number.isSafeInteger(offset)||offset<0||offset>10000)return json(400,{error:'ランキングの条件が不正です'});
    if(flush&&!await flush())return json(503,{error:'戦績の保存を確認中です。再度お試しください。'});
    return json(200,profiles.leaderboard(order,offset));
   }
   if(path==='/usage'&&req.method==='GET'){
    if(flush&&!await flush())return json(503,{error:'集計データの保存を確認中です。再度お試しください。'});
    return json(200,profiles.usage());
   }
   let body={};
   if(req.method==='POST'){
    const chunks=[];let length=0;
    for await(const chunk of req){
     length+=chunk.length;
     if(length>(path==='/transfer/create'||path==='/party-sync/save'?131072:20000))return json(413,{error:'データが大きすぎます'});
     chunks.push(chunk);
    }
    body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))return json(400,{error:'不正なデータです'});
   }
   if(path==='/presence'&&req.method==='POST'){
    if(!presence.update(body))return json(400,{error:'不正な接続情報'});
    return json(200,{ok:true});
   }
   if(path==='/profile'&&req.method==='POST'){
    let profile=profiles.get(body.profileKey);
    if(Object.hasOwn(body,'nickname')){
     await checkAvailable(profile);
     ensureAvailable(profiles.get(body.profileKey));
     profile=profiles.register(body.profileKey,body.nickname);
     if(flush&&!await flush())return json(503,{error:'プロフィールを保存できませんでした。時間をおいて再度お試しください。'});
    }
    return json(200,{profile:profileView(profile)});
   }
   if(path==='/party-sync/load'&&req.method==='POST'){
    const data=profiles.getPartySync(body.profileKey);
    if(flush&&!await flush())return json(503,{error:'共通構築の保存を確認中です'});
    return json(200,data);
   }
   if(path==='/party-sync/save'&&req.method==='POST'){
    const data=profiles.savePartySync(body.profileKey,body.revision,body.bundle);
    if(flush&&!await flush())return json(503,{error:'共通構築を保存できませんでした。端末内の構築は保持してください。'});
    return json(200,data);
   }
   if(path==='/transfer/create'&&req.method==='POST'){
    const profile=profiles.get(body.profileKey);
    if(!profile)return json(404,{error:'プロフィールを登録してから引き継いでください。'});
    await checkAvailable(profile);
    if(flush&&!await flush())return json(503,{error:'戦績を保存してから再度お試しください。'});
    try{return json(200,transfers.issue(body.profileKey.toLowerCase(),body.party,body.partyBundle))}
    catch{return json(400,{error:'構築を確認してから引き継ぎコードを発行してください。'})}
   }
   if(path==='/transfer/redeem'&&req.method==='POST'){
    const found=transfers.find(body.code);
    if(!found)return json(404,{error:'引き継ぎコードが無効か、有効期限が切れています。'});
    const profile=profiles.get(found.entry.profileKey);
    if(!profile)return json(404,{error:'引き継ぎ元のプロフィールが見つかりません。'});
    await checkAvailable(profile);
    if(flush&&!await flush())return json(503,{error:'戦績を保存してから再度お試しください。'});
    const entry=transfers.consume(found.id,found.entry);
    if(!entry)return json(404,{error:'引き継ぎコードが無効か、使用済みです。'});
    return json(200,{profileKey:entry.profileKey,profile:profileView(profile),party:entry.party,...(entry.partyBundle?{partyBundle:entry.partyBundle}:{})});
   }
   if(path==='/history'&&req.method==='POST'){
    // Capture before the await: a different game can enqueue a new snapshot
    // while this flush resolves. Only return rows covered by this flush.
    const history=profiles.history(body.profileKey);
    if(flush&&!await flush())throw new ProfileError('対戦記録を保存できませんでした。時間をおいて再度お試しください。',503);
    return json(200,history);
   }
   if(path==='/queue'&&req.method==='POST'){
    if(sessions.size>=1000)return json(503,{error:'混雑しています'});
    const rawCode=body.code??'';
    if(typeof rawCode!=='string'||(rawCode!==''&&!/^[a-zA-Z0-9]{4,8}$/.test(rawCode)))return json(400,{error:'合言葉は半角英数字4〜8文字で入力してください'});
    const repaired=removeRetiredMoves(body.party);
    if(Number.isInteger(body.releaseId)&&body.releaseId<RELEASES[0].id||hasUnavailableSelection(repaired.party))return json(409,{code:'UPDATE_REQUIRED',error:'アップデートにより現在の構築を使用できません。一度リログ（ページの再読み込み）して、構築をご確認ください。'});
    let party;
    try{party=normalizeParty(repaired.party)}catch(e){return json(400,{error:e.message||'6人の構築を確認してください'})}
    let profile=null;
    if(Object.hasOwn(body,'profileKey')){
     profile=profiles.get(body.profileKey);
     if(!profile)return json(404,{error:'先にニックネームを登録してください'});
     await checkAvailable(profile);
     ensureAvailable(profile);
    }
    const p={token:randomUUID(),party,profile,code:rawCode.toUpperCase(),last:clock(),queuedAt:clock(),match:null};
    if(profile)playing.set(profile,p);
    sessions.set(p.token,p);enqueue(p);return json(200,{token:p.token,code:p.code,serverNow:clock(),removedMoves:repaired.removed});
   }
   const token=req.headers.authorization?.replace(/^Bearer /,'');
   const p=sessions.get(token);
   if(p&&!p.match&&clock()-p.last>=disconnectMs)remove(p);
   if(!sessions.has(token))return json(401,{error:'接続が切れました'});
   // A queue poll is a live heartbeat. Match before capturing m so both
   // existing waiters can advance when their repeat grace expires.
   if(!p.match&&path==='/state'&&req.method==='GET'){p.last=clock();matchQueued()}
   const m=p.match,i=m?.players.indexOf(p);
   // Decide expiry before accepting a late heartbeat, move or resignation.
   if(m)await settle(m);
   p.last=clock();
   if(path==='/leave'&&req.method==='POST'){
    if(m)await finish(m,1-i,'降参');
    remove(p);matchQueued();return json(200,{ok:true,...(m?{result:m.result,...ratingView(m,i)}:{profile:profileView(p.profile),ratingChange:null,rated:false})});
   }
   if(path==='/state'&&req.method==='GET'){
    if(!m){
     const repeatOpponentWaitUntil=repeatWaitUntil(p);
     return json(200,{phase:'queue',waiting:1,code:p.code,serverNow:clock(),profile:profileView(p.profile),...(repeatOpponentWaitUntil===null?{}:{repeatOpponentWaitUntil})});
    }
    if(m.pendingResult)await settle(m);
    return json(200,view(m,i,clock()));
   }
   if(!m)return json(409,{error:'まだマッチしていません'});
   if(m.result||m.pendingResult||body.revision!==m.revision)return json(409,{error:'対戦状態が更新されました'});
   if(path==='/select'&&req.method==='POST'&&!m.state&&!m.selections[i]){
    const ids=body.ids;
    if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||ids.some(id=>!p.party.ids.includes(id)))return json(400,{error:'3人を選択してください'});
    m.selections[i]=[...ids];
    startSelectedBattle(m);
    return json(200,view(m,i,clock()));
   }
   if(path==='/action'&&req.method==='POST'&&m.state){
    const action=allowedActions(m,i).find(a=>a.kind===body.action?.kind&&a.index===body.action?.index);
    if(!action)return json(400,{error:'選択できない行動です'});
    m.actions[i]=action;
    const sides=requiredSides(m.state.pendingSwitch);
    if(sides.every(j=>m.actions[j])){
     const options={pvp:true,opponentAction:m.actions[1],replacements:Object.fromEntries(sides.map(j=>[j,m.actions[j].index]))};
     const steps=resolveSequence(m.state,m.actions[sides[0]],random,options);
     if(!steps.length){m.actions=[null,null];m.revision++;return json(409,{error:'行動を処理できませんでした'})}
     m.state=steps.at(-1).state;retainAnimation(m,steps);m.actions=[null,null];m.revision++;m.deadline=clock()+turnMs;
     m.state.logs=m.state.logs.slice(-50);
     if(m.state.winner!==null)await finish(m,m.state.winner,'対戦終了');
    }
    return json(200,view(m,i,clock()));
   }
   return json(400,{error:'現在は操作できません'});
  }catch(e){
   if(e instanceof ProfileError)return json(e.status,{error:e.message});
   if(e instanceof SyntaxError)return json(400,{error:'不正なデータです'});
   if(!res.destroyed)return json(500,{error:'処理に失敗しました'});
  }
 });
 server.on('close',()=>clearInterval(tick));return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const origins=process.env.ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean);
 const persistent=process.env.RENDER==='true'||!!process.env.RENDER_SERVICE_ID||process.env.PROFILE_STORAGE==='cloud';
 const store=persistent?(await import('./persistence.js')).openPersistence():{};
 const app=createServer({...store,...(origins?{origins}:{})});
 if(persistent)process.once('SIGTERM',async()=>{
  app.close();
  await store.flush();
  process.exit(0);
 });
 app.listen(Number(process.env.PORT)||8788,'0.0.0.0',()=>console.log('PvP server ready'));
}
