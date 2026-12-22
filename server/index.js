import {pokemonRecovery} from '../hub/recovery.mjs';
import http from 'node:http';
import {randomUUID,randomInt} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {roster} from '../src/data.js';
import {normalizeTraining} from '../src/training.js';
import {normalizeTeamLoadouts,configuredMoves,hasUnavailableSelection,removeRetiredMoves,isUpdateRemovedSlot} from '../src/build-loadout.js';
import {RELEASES} from '../src/release-notes.js';
import {startSequence,resolveSequence,canUseMove,isTrapped,deathCount} from '../src/battle.js';
import {createProfiles,ProfileError,profileView} from './profiles.js';
import {RATING_POLICY_VERSION,MIN_RATING_WIN,MAX_RATING_LOSS} from './rating-policy.js';
import {WIN_RATE_WINDOW} from './recent-results.js';
import {opponentNickname} from './nickname-display.js';
import {excludedMatch,historyBuilds} from './history.js';
import {battleSnapshot,resolvedRound,matchArchive,isTop3Match} from './top3-archive.js';
import {isOwnerMatch,ownerMatchArchive} from './owner-archive.js';
import {createTransfers} from './transfer.js';
import {createAdmin,createPresence} from './admin.js';
import {findWaitingPair} from './matchmaking.js';
import {strongParty} from '../src/strong-party.js';
import {partyBuilds} from '../src/cpu-core.js';
import {draftTeam} from '../src/cpu-draft.js';
import {expertAction,expertReserve} from '../src/expert-cpu.js';
import {rankOf} from '../src/ladder.js';
import {CPU_RATING} from './rated-cpu.js';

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
  return [id,{...normalizeTraining(c,raw.training?.[id]),ivs:Array.from({length:6},(_,i)=>c.ivs?.[i]??31),
   ability:l.ability,item:l.item,moves:configuredMoves(c,l).filter(Boolean)}];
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
 status:c.status,airborne:c.airborneMove!=null,confusion:!!c.confusion,stages:c.stages,substitute:!!c.subHp,drowsy:!!c.drowsy,taunted:!!c.taunted,torment:!!c.torment,aquaRing:!!c.aquaRing,disableTurns:c.disableTurns??0,disabledMoveName:c.disableTurns>0?c.moves[c.disabledMove]?.name??null:null,
 ability:c.revealedAbility?c.ability:null,uncleGuardUsed:c.revealedAbility&&c.ability==='おじさんのかご'?!!c.uncleGuardUsed:null,item:c.revealedItem??null,activeItem:c.revealedItem&&c.item===c.revealedItem?c.item:null,
 moves:c.revealedMoves.map(j=>c.moves[j]?.name).filter(Boolean),fainted:!!c.fainted,faintCount:c.faintCount??0,
 reflect:c.reflect??0,lightScreen:c.lightScreen??0,perishCount:c.perishCount??0,critRank:c.critRank,accuracyStage:c.accuracyStage,evasionStage:c.evasionStage
});
const localize=(log,i)=>log.replaceAll('A：',i===0?'自分の':'相手の').replaceAll('B：',i===1?'自分の':'相手の');
function ratingView(m,i){
 const profile=m.finalProfiles?m.finalProfiles[i]:profileView(m.players[i].profile);
 return {rated:!!m.rated,ratedCpu:!!m.ratedCpu,profile,ratingChange:m.changes?.[i]??null,recordExcluded:!!m.recordExcluded};
}
// Reuse exactly the same visibility boundary for each animation snapshot.
function battleView(s,i){return {
   turn:s.turn,own:s.teams[i],ownActive:s.active[i],enemy:publicCharacter(active(s,1-i)),
   enemySeen:s.teams[1-i].filter(c=>c.seen).map(publicCharacter),logs:s.logs.slice(-50).map(log=>localize(log,i)),
   psychicTerrain:s.psychicTerrain,mistyTerrain:s.mistyTerrain??0,grassyTerrain:s.grassyTerrain??0,electricTerrain:s.electricTerrain??0,stickyWeb:s.stickyWeb??[false,false],spikes:s.spikes??[0,0],toxicSpikes:s.toxicSpikes??[0,0],deathCount:deathCount(s),gravity:s.gravity,trickRoom:s.trickRoom,magicRoom:s.magicRoom??0,stealthRock:s.stealthRock,
   reflect:[0,1].map(j=>active(s,j).reflect??0),lightScreen:[0,1].map(j=>active(s,j).lightScreen??0),pending:!!s.pendingSwitch
 }}
function retainAnimation(m,steps){m.animation={id:(m.animation?.id??0)+1,steps};}
export function view(m,i,serverNow=Date.now()){
 const s=m.state,profiles=m.finalProfiles??m.players.map(p=>profileView(p.profile));
 return {
  phase:m.result?'finished':s?'battle':'selection',matchId:m.id,side:i,revision:m.revision,queueRatedCpu:!!m.queueRatedCpu,lowerOnly:!!m.players[i].lowerOnly,
  ...ratingView(m,i),players:profiles.map((profile,side)=>{
   const nickname=m.ratedCpu&&side===1?'CPU（レート1000）':profile?.nickname??'ゲスト';
   return {nickname:side===i?nickname:opponentNickname(nickname,profiles[i]?.nickname),rank:m.ratedCpu&&side===1?rankOf(CPU_RATING):profile?.rank??null};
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
export function createServer({origins=defaultOrigins,selectionMs=120000,turnMs=90000,disconnectMs=45000,clock=Date.now,profiles=createProfiles(),handlePersistence,flush,archiveMatch,readMatchArchive,listMatchArchives,archiveOwnerMatch,readOwnerArchive,listOwnerArchives,adminPassword=process.env.ADMIN_PASSWORD||''}={}){
 const sessions=new Map(),matches=new Map(),playing=new Map();
 let shuttingDownForUpdate=false;
 const transfers=createTransfers(clock);
 // Named players share a single ranked queue at every rank. Legacy guests
 // only play other guests randomly, but any pair may share a private code.
 const queue=new Map(); // queue key -> oldest-first waiting list
 const presence=createPresence(clock);
 const live=()=>{
  const now=clock(),activeMatches=[...matches.values()].filter(m=>!m.result&&!m.pendingResult);
  const waiting=[...queue.values()].flat().filter(p=>now-p.last<disconnectMs);
  return {...presence.counts(),waiting:waiting.length,rankedWaiting:waiting.filter(p=>!p.code&&p.profile).length,
   privateWaiting:waiting.filter(p=>p.code).length,guestWaiting:waiting.filter(p=>!p.code&&!p.profile).length,
   activeMatches:activeMatches.length,selectingMatches:activeMatches.filter(m=>!m.state).length,
   battlingMatches:activeMatches.filter(m=>m.state).length,onlinePlayers:activeMatches.reduce((n,m)=>n+m.players.filter(p=>!p.cpu&&now-p.last<disconnectMs).length,0),
   now};
 };
 const admin=createAdmin({password:adminPassword,profiles,handlePersistence,flush,live,readMatchArchive,listMatchArchives,readOwnerArchive,listOwnerArchives});
 const queueKey=p=>p.code||(p.profile?'@ranked':'@guest');
 const release=p=>{if(p.profile&&playing.get(p.profile)===p)playing.delete(p.profile)};
 const detachQueue=p=>{
  const key=queueKey(p),list=queue.get(key);
  if(list?.includes(p)){
   const remaining=list.filter(item=>item!==p);
   if(remaining.length)queue.set(key,remaining);else queue.delete(key);
  }
 };
 const remove=p=>{detachQueue(p);release(p);sessions.delete(p.token)};
 const finish=(m,winner,reason)=>{
  if(m.result||m.cancelledForPvp)return;
  if(m.finalizing)return m.finalizing;
  // A failed synchronous save must retry the same outcome, even if its timer
  // expires or the other participant sends /leave before the retry succeeds.
  const completion=m.pendingResult??{winner,reason,finishedAt:clock()};
  m.pendingResult=completion;
  // Once an outcome is decided, it must settle normally, not be replaced by PvP.
  if(m.queueRatedCpu)m.players.forEach(detachQueue);
  m.finalizing=(async()=>{
   profiles.settle(m,completion.winner,completion);
   // Persist ranked leaders, fixed targets and 50-match high-win-rate scouts.
   const finishingElite=new Set(profiles.scoutCandidates?.()??[]);
   m.eliteNames=[...new Set([...(m.eliteNames??[]),...m.players.filter(p=>p.profile&&finishingElite.has(p.profile.nickname)).map(p=>p.profile.nickname)])];
   m.eliteAtFinish=m.eliteNames.length>0;
   const finishingTop3=new Set(profiles.leaderboard('rating',0).players.slice(0,3).map(p=>p.nickname));
   m.rankTop3Names=[...new Set([...(m.rankTop3Names??[]),...m.profileCards.map(p=>p?.nickname).filter(name=>finishingTop3.has(name))])];
   // Persist top-three matches independently from the size-limited ladder.
   // Always retry the same immutable match ID after an interrupted save.
   if(archiveMatch&&!m.recordExcluded&&isTop3Match(profiles.leaderboard('rating',0).players,m,profiles.scoutCandidates?.()??[]))
    await archiveMatch(m.top3ArchivePayload??=matchArchive(m,completion,historyBuilds));
   if(archiveOwnerMatch&&!m.recordExcluded&&isOwnerMatch(m))
    await archiveOwnerMatch(m.ownerArchivePayload??=ownerMatchArchive(m,completion,historyBuilds));
   if(flush&&!m.recordExcluded&&!await flush())throw new ProfileError('対戦記録を保存できませんでした。時間をおいて再度お試しください。',503);
   // Keep the result stable even if another game finishes before the player reloads.
   m.finalProfiles=m.players.map(p=>profileView(p.profile));
   m.players.forEach(release);
   m.result={winner:completion.winner,reason:completion.reason};m.revision++;m.deadline=null;m.finished=completion.finishedAt;
   delete m.pendingResult;
  })().finally(()=>{m.finalizing=null});
  return m.finalizing;
 };
 const startMatch=(waiting,p,ratedCpu=false)=>{
  const queueRatedCpu=ratedCpu;
  const profileCards=[waiting,p].map(player=>profileView(player.profile));
  if(ratedCpu)profileCards[1]={nickname:'CPU（レート1000）',rating:CPU_RATING,rank:rankOf(CPU_RATING)};
  const recordExcluded=excludedMatch(profileCards);
  const rated=ratedCpu||!recordExcluded&&!p.code&&!!waiting.profile&&!!p.profile&&p.profile!==waiting.profile;
  const ranks=profiles.leaderboard('rating',0).players.slice(0,3);
  const elite=new Set(profiles.scoutCandidates?.()??[]);
  const startedAt=clock();
  const m={id:randomUUID(),players:[waiting,p],profileCards,recordExcluded,rated,ratedCpu,queueRatedCpu,
   startedAt,top3AtStart:profileCards.some(p=>ranks.some(x=>x.nickname===p?.nickname)),
   rankTop3Names:profileCards.map(p=>p?.nickname).filter(name=>ranks.some(x=>x.nickname===name)),
   eliteAtStart:profileCards.some(p=>elite.has(p?.nickname)),
   eliteNames:profileCards.map(p=>p?.nickname).filter(name=>elite.has(name)),
   playLog:[],selectionTimes:[null,null],actionTimes:[null,null],selections:[null,null],actions:[null,null],
   state:null,result:null,revision:0,deadline:clock()+selectionMs};
  // Start the disconnect grace at matchmaking, not the last queue poll.
  waiting.last=p.last=clock();
  matches.set(m.id,m);waiting.match=m;p.match=m;
  if(ratedCpu){m.selections[1]=draftTeam(waiting.party.ids,p.party.ids.map(id=>p.party.builds[id]));m.selectionTimes[1]=clock()}
  return m;
 };
 const startRatedCpu=p=>{
  if(!p.allowRatedCpu||p.code||!p.profile||p.match||!queue.get(queueKey(p))?.includes(p))throw Error('Rated CPU requires active random matchmaking');
  const team=strongParty(random),bot={cpu:true,token:null,party:{ids:team.map(c=>c.id),builds:partyBuilds(team)},profile:null,code:'',last:clock(),match:null};
  return startMatch(p,bot,true);
 };
 const abandonQueueCpu=p=>{
  const m=p.match;
  if(!m?.queueRatedCpu)return;
  // This is neither a surrender nor a completed match. Do not settle, archive,
  // award XP/rating, or release the player's session/queue reservation.
  m.cancelledForPvp=true;matches.delete(m.id);p.match=null;
 };
 const matchWaiting=key=>{
  const now=clock();
  for(const waiting of [...(queue.get(key)??[])]){
   const m=waiting.match;
   if(m?.queueRatedCpu){
    // Expired/disconnected and already-finished CPU games settle normally.
    if(m.result||m.pendingResult||now-waiting.last>=disconnectMs||m.state&&now>=m.deadline)detachQueue(waiting);
   }else if(now-waiting.last>=disconnectMs)remove(waiting);
  }
  if(shuttingDownForUpdate)return;
  let list=queue.get(key)??[];
  for(let pair;(pair=findWaitingPair(list));){
   const [i,j]=pair,waiting=list[i],p=list[j];
   list=list.filter((_,index)=>index!==i&&index!==j);
   if(list.length)queue.set(key,list);else queue.delete(key);
   abandonQueueCpu(waiting);abandonQueueCpu(p);
   startMatch(waiting,p);
  }
 };
 const match=p=>{
  const key=queueKey(p);
  queue.set(key,[...(queue.get(key)??[]),p]);
  matchWaiting(key);
 };
 const startSelectedBattle=m=>{
  if(m.state||m.result||!m.selections.every(Boolean))return;
  const steps=startSequence(m.selections[0],m.selections[1],m.players.map(p=>p.party.ids),{playerBuilds:m.players[0].party.builds,cpuBuilds:m.players[1].party.builds,pvp:true});
  m.state=steps.at(-1).state;
  m.opening={snapshot:battleSnapshot(m.state),logs:[...(m.state.logs??[])]};
  retainAnimation(m,steps);
  m.revision++;m.deadline=clock()+turnMs;
 };
 const settle=async m=>{
  if(m.result||m.cancelledForPvp)return;
  if(m.pendingResult)return finish(m,m.pendingResult.winner,m.pendingResult.reason);
  if(shuttingDownForUpdate){m.maintenanceDraw=true;return finish(m,2,'アップデート')}
  const now=clock(),disconnected=m.players.map(p=>!p.cpu&&now-p.last>=disconnectMs);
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
  // The bot computes its action only after the human submits, so an expired
  // rated CPU turn is the human's timeout, not a simultaneous timeout draw.
  if(m.ratedCpu)return finish(m,1,'時間切れ');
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
 let saveMatches,restoring=false;
 const tick=setInterval(()=>{
  const now=clock();transfers.prune();
  for(const key of [...queue.keys()])matchWaiting(key);
  for(const m of matches.values()){
   void settle(m).catch(()=>{/* Keep the terminal outcome and retry on the next tick. */});
   if(m.result&&now-m.finished>600000){matches.delete(m.id);m.players.forEach(remove)}
  }
  saveMatches?.();
 },1000);tick.unref();
 const server=http.createServer(async(req,res)=>{
  if(restoring&&['/queue','/state','/select','/action','/leave','/queue-setting','/opponent-builds'].includes(req.url.split('?')[0])){
   res.writeHead(503,{'Content-Type':'application/json','Retry-After':'2'});
   return res.end(JSON.stringify({error:'対戦を復元中です。'}));
  }
  if(req.method==='POST'&&saveMatches)res.once('finish',()=>saveMatches());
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
  if(path==='/health'&&req.method==='GET'){
   const commit=process.env.RENDER_GIT_COMMIT;
   if(/^[a-f0-9]{40}$/i.test(commit??''))res.setHeader('X-Deployment-Commit',commit);
   return json(200,{ok:true,codes:true,profiles:true,history:true,version:3,releaseId:RELEASES[0].id,ratingPolicyVersion:RATING_POLICY_VERSION,minRatingWin:MIN_RATING_WIN,maxRatingLoss:MAX_RATING_LOSS,winRateWindow:WIN_RATE_WINDOW,features:['room-code','expanded-moves','profiles','ladder','match-history','battle-animation','device-transfer','admin-dashboard','presence','freeze-rules-v2','party-bundle-transfer','pvp-usage','party-sync','public-leaderboard','lower-only','rated-cpu','queue-rated-cpu']});
  }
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
   if(path==='/presence'&&req.method==='GET')return json(200,{total:presence.counts().recent});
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
    return json(200,{ok:true,total:presence.counts().recent});
   }
   if(path==='/private-preset'&&req.method==='POST'){
    const owner=profiles.get(body.profileKey);
    if(owner?.nickname!=='計画性のないナノカちゃん')return json(403,{error:'利用できません'});
    res.setHeader('Cache-Control','private, no-store');
    // Keep individual battle builds in the authenticated private archive,
    // not in the public Git repository. Pin the verified Dec 20 23:04 JST snapshot.
    if(!readMatchArchive)return json(503,{error:'専用構築を取得できません'});
    const archive=await readMatchArchive('da13b3ce-7b54-42c4-afae-40fa1ce59f29');
    const source=archive?.players?.find(p=>p.nickname==='アルラ');
    if(archive?.id!=='da13b3ce-7b54-42c4-afae-40fa1ce59f29'||!Array.isArray(source?.builds)||source.builds.length!==6)
     return json(503,{error:'専用構築を取得できません'});
    return json(200,{builds:source.builds});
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
    if(shuttingDownForUpdate)return json(503,{error:'対戦サーバーのアップデート中です。新しい対戦は開始できません。'});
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
    if(body.ratedCpu!==undefined&&typeof body.ratedCpu!=='boolean')return json(400,{error:'対戦モードを確認してください'});
    if(body.ratedCpu)return json(400,{error:'レートCPU戦はランダム対戦の待機中のみ利用できます'});
    if(body.lowerOnly!==undefined&&typeof body.lowerOnly!=='boolean')return json(400,{error:'マッチング設定を確認してください'});
    if(!rawCode&&body.lowerOnly&&!profile)return json(400,{error:'プロフィールを登録してください'});
    if(body.allowRatedCpu!==undefined&&typeof body.allowRatedCpu!=='boolean')return json(400,{error:'マッチング設定を確認してください'});
    if(body.allowRatedCpu&&(!profile||rawCode))return json(400,{error:'待機中のレートCPU戦はランダム対戦のみ利用できます'});
    const p={token:randomUUID(),party,profile,lowerOnly:!rawCode&&body.lowerOnly===true,allowRatedCpu:body.allowRatedCpu===true,code:rawCode.toUpperCase(),last:clock(),match:null};
    if(profile)playing.set(profile,p);
    sessions.set(p.token,p);
    match(p);
    if(p.allowRatedCpu){
     try{
      // A mutually eligible human always wins the initial matchmaking race.
      // Otherwise keep the same human in the queue during the rated CPU match.
      if(!p.match)startRatedCpu(p);
      const m=p.match;
      return json(200,{token:p.token,code:p.code,serverNow:clock(),removedMoves:repaired.removed,state:view(m,m.players.indexOf(p),clock())});
     }catch(error){remove(p);throw error}
    }
    return json(200,{token:p.token,code:p.code,serverNow:clock(),removedMoves:repaired.removed});
   }
   const token=req.headers.authorization?.replace(/^Bearer /,'');
   const p=sessions.get(token);
   if(p&&!p.match&&clock()-p.last>=disconnectMs)remove(p);
   if(!sessions.has(token))return json(401,{error:'接続が切れました'});
   let m=p.match;
   // Decide expiry before accepting a late heartbeat, move or resignation.
   if(m)await settle(m);
   // A queued CPU game may have been replaced while awaiting settlement.
   m=p.match;
   const i=m?.players.indexOf(p);
   p.last=clock();
   // Never apply a stale CPU command (or a surrender) to the new PvP match
   // even when both matches happen to have the same revision number.
   if(m&&p.allowRatedCpu&&req.method==='POST'&&['/select','/action','/leave'].includes(path)&&body.matchId!==m.id){
    const state=view(m,i,clock());
    return json(200,path==='/leave'?{ok:false,matchChanged:true,state}:state);
   }
   if(path==='/leave'&&req.method==='POST'){
    if(m)await finish(m,1-i,'降参');
    remove(p);return json(200,{ok:true,...(m?{result:m.result,...ratingView(m,i)}:{profile:profileView(p.profile),ratingChange:null,rated:false})});
   }
   if(path==='/queue-setting'&&req.method==='POST'){
    if((!m||m.queueRatedCpu&&!m.result&&!m.pendingResult)&&!p.code&&p.profile&&typeof body.lowerOnly==='boolean'){
     p.lowerOnly=body.lowerOnly;
     matchWaiting(queueKey(p));
    }
    return json(200,{ok:true});
   }
   if(path==='/state'&&req.method==='GET'){
    if(!m)return json(200,{phase:'queue',waiting:1,code:p.code,...(p.lowerOnly?{lowerOnly:true}:{}),serverNow:clock(),profile:profileView(p.profile)});
    if(m.pendingResult)await settle(m);
    return json(200,view(m,i,clock()));
   }
   // Pilot-only, on-demand inspection after a completed game.
   // Do not put this data in /state, animation frames or normal match history:
   // those responses are available before the result or to the opponent.
   if(path==='/opponent-builds'&&req.method==='GET'){
    if(!m?.result||p.profile?.nickname!=='計画性のないナノカちゃん')
     return json(403,{error:'この機能は対戦終了後の試験機能です'});
    const builds=historyBuilds(m.players[1-i].party);
    if(!builds)return json(404,{error:'相手の構築を確認できませんでした'});
    return json(200,{builds});
   }
   if(!m)return json(409,{error:'まだマッチしていません'});
   if(m.result||m.pendingResult||body.revision!==m.revision)return json(409,{error:'対戦状態が更新されました'});
   if(path==='/select'&&req.method==='POST'&&!m.state&&!m.selections[i]){
    const ids=body.ids;
    if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||ids.some(id=>!p.party.ids.includes(id)))return json(400,{error:'3人を選択してください'});
    m.selections[i]=[...ids];m.selectionTimes[i]=clock();
    startSelectedBattle(m);
    return json(200,view(m,i,clock()));
   }
   if(path==='/action'&&req.method==='POST'&&m.state){
    const action=allowedActions(m,i).find(a=>a.kind===body.action?.kind&&a.index===body.action?.index);
    if(!action)return json(400,{error:'選択できない行動です'});
    m.actions[i]=action;m.actionTimes[i]=clock();
    const batch=[];
    for(;;){
     const sides=requiredSides(m.state.pendingSwitch);
     if(m.ratedCpu&&sides.includes(1)&&!m.actions[1]){
      const legal=allowedActions(m,1);
      if(!legal.length)break;
      let choice;
      try{
       choice=m.state.pendingSwitch?{kind:'switch',index:expertReserve(m.state,1,legal.map(a=>a.index),{freeEntry:m.state.pendingSwitch.reason==='replacement'})}:
        expertAction(m.state,1,random,{samples:12,budget:120});
      }catch{/* Use a legal fallback rather than leave an active match stuck. */}
      m.actions[1]=legal.find(a=>a.kind===choice?.kind&&a.index===choice?.index)??legal[0];m.actionTimes[1]=clock();
     }
     if(!sides.every(j=>m.actions[j]))break;
     const options={pvp:true,opponentAction:m.actions[1],replacements:Object.fromEntries(sides.map(j=>[j,m.actions[j].index]))};
     const steps=resolveSequence(m.state,m.actions[sides[0]],random,options);
     if(!steps.length){m.actions=[null,null];m.revision++;return json(409,{error:'行動を処理できませんでした'})}
     m.playLog.push(resolvedRound(m.state,m.actions,steps,m.actionTimes));
     m.state=steps.at(-1).state;batch.push(...steps);m.actions=[null,null];m.actionTimes=[null,null];m.revision++;m.deadline=clock()+turnMs;
     m.state.logs=m.state.logs.slice(-50);
     if(m.state.winner!==null){retainAnimation(m,batch);await finish(m,m.state.winner,'対戦終了');break}
     if(!m.ratedCpu||requiredSides(m.state.pendingSwitch).includes(0))break;
    }
    if(batch.length&&!m.result)retainAnimation(m,batch);
    return json(200,view(m,i,clock()));
   }
   return json(400,{error:'現在は操作できません'});
  }catch(e){
   if(e instanceof ProfileError)return json(e.status,{error:e.message});
   if(e instanceof SyntaxError)return json(400,{error:'不正なデータです'});
   if(!res.destroyed)return json(500,{error:'処理に失敗しました'});
  }
 });
 server.enableResume=async(dir,initialize)=>{
  restoring=true;
  if(initialize)await initialize();
  saveMatches=pokemonRecovery({dir,clock,profiles,sessions,matches,queue,playing});
  restoring=false;
 };
 server.saveMatches=()=>saveMatches?.(true);
 server.finishForUpdate=async()=>{
  shuttingDownForUpdate=true;
  const unfinished=[...matches.values()].filter(m=>!m.result&&!m.pendingResult);
  for(const m of unfinished)m.maintenanceDraw=true;
  const outcomes=await Promise.allSettled(unfinished.map(m=>finish(m,2,'アップデート')));
  const failed=outcomes.filter(x=>x.status==='rejected').length;
  if(failed)console.error('PvP update draws could not be fully persisted',JSON.stringify({attempted:unfinished.length,failed}));
  else console.info('PvP update draws settled',JSON.stringify({matches:unfinished.length}));
  return {attempted:unfinished.length,failed};
 };
 server.on('close',()=>clearInterval(tick));return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const origins=process.env.ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean);
 const persistent=process.env.RENDER==='true'||!!process.env.RENDER_SERVICE_ID||process.env.PROFILE_STORAGE==='cloud';
 const store=persistent?(await import('./persistence.js')).openPersistence(fetch,{
  claimWriter:true,
  // Each new deployment takes ownership of future writes. A retired instance
  // archives its uncommitted state before exiting instead of retrying a stale
  // snapshot forever and taking profile reads offline.
  onStaleWriter:()=>process.exit(1)
 }):{};
 let resumeDir,saveNight,saveShogi;
 const app=createServer({...store,origins:[...(origins||defaultOrigins),'https://manosaba-pokemon-online.onrender.com']});
 if(process.env.RENDER==='true'||process.env.RENDER_SERVICE_ID){
  const {mount}=await import('../hub/router.mjs');
  const {localServer}=await import('../hub/shogi.mjs');
  const shogi=await localServer();
  resumeDir='/var/data/live-matches';
  const {enableNightResume}=await import('../hub/onenight-match.mjs');
  saveNight=enableNightResume(resumeDir);
  shogi?.enableRecovery(resumeDir);
  saveShogi=shogi?.saveShogi;
  mount(app,undefined,shogi,resumeDir);
  if(shogi)app.once('close',()=>shogi.emit('close'));
 }
 if(persistent)process.once('SIGTERM',async()=>{
  try{
   app.close();
   saveNight?.(true);
   saveShogi?.();
   if(!resumeDir||app.saveMatches()===false)await app.finishForUpdate();
   if(!await store.flush())console.error('PvP update shutdown: profile snapshot not fully saved');
  }catch(error){console.error('PvP update shutdown failed',error?.message??'unknown')}
  process.exit(0);
 });
 app.listen(Number(process.env.PORT)||8788,'0.0.0.0',()=>{
  console.log('PvP server ready');
  if(resumeDir){
   const resume=()=>app.enableResume(resumeDir,store.initialize).catch(e=>{
    console.error('Waiting for profile store before match recovery',e.name);
    setTimeout(resume,4000).unref();
   });
   void resume();
  }else if(persistent)void store.initialize().catch(e=>console.error('Profile startup restore failed',e.message));
 });
}





