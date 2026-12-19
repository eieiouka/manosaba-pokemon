import {limitRatingLoss} from './rating-policy.js';
import {winRewardV3 as winReward} from './rating-policy-v3.js';
import {createHash} from 'node:crypto';
import {publicLeaderboard} from './leaderboard.js';
import {WIN_RATE_WINDOW,validRecentRankedResults,recentRankedResults} from './recent-results.js';
import {SCOUT_WINDOW,validScoutResults,scoutResults,scoutQualification} from './scout-results.js';
import {opponentNickname} from './nickname-display.js';
import {encodePartyBundle,decodePartyBundle} from './party-sync.js';
import {rankOf,nextRating,ratingFloor,START_RATING} from '../src/ladder.js';
import {HISTORY_LIMIT,excludedMatch,historyRecord,historyView,adminHistoryView,validHistory,trimHistories} from './history.js';
import {validateUsage,recordUsage,usageWindowView,publicUsageWindowView,adminAbilityUsageView,backfillUsage,restoreRecentUsageWindow} from './usage.js';
import {COCO_VOID_BATCH} from './match-voids.js';
import {metaCharacters,ownerPriorityScore} from './owner-match-priority.js';

export class ProfileError extends Error{
 constructor(message,status=400){super(message);this.status=status}
}
const validKey=key=>typeof key==='string'&&/^[a-f0-9]{64}$/i.test(key);
function digest(key){
 if(!validKey(key))throw new ProfileError('プロフィールキーが正しくありません');
 return createHash('sha256').update(key.toLowerCase()).digest('hex');
}
function normalizeName(value){
 if(typeof value!=='string'||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value))
  throw new ProfileError('ニックネームに使用できない文字があります');
 const name=value.normalize('NFC').trim();
 if(!name||Array.from(name).length>12||!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name))
  throw new ProfileError('ニックネームを1〜12文字で入力してください');
 return name;
}
const nameKey=name=>name.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ');
const avoidPilotOwner='計画性のないナノカちゃん';
const MAX_AVOIDED_OPPONENTS=12;
const validAvoided=v=>Array.isArray(v)&&v.length<=MAX_AVOIDED_OPPONENTS&&new Set(v).size===v.length&&v.every(validKey);
export function profileView(p){
 if(!p)return null;
 const {nickname,rating,wins,losses,draws}=p;
 return {nickname,rating,rank:rankOf(rating),nextRating:nextRating(rating),wins,losses,draws};
}
export function ratingDelta(a,b,winner){
 const score=winner===2?.5:winner===0?1:0;
 // Base Elo delta before win rewards, loss adjustments and rank floors.
 const expected=1/(1+10**((b-a)/1400));
 const raw=32*(score-expected);
 const rounded=Math.sign(raw)*Math.round(Math.abs(raw));
 return winner===2?(rounded||0):(winner===0?1:-1)*Math.max(1,Math.abs(rounded));
}

// One authoritative match process. Save immutable snapshots so a queued write
// cannot accidentally combine changes from different matches.
export function createProfiles(data=null,save=()=>{}){
 const db=data??{version:1,players:{}};
 if(db.version!==1||!db.players||typeof db.players!=='object'||Array.isArray(db.players))throw Error('Invalid profile database');
 validateUsage(db.usage);
 const names=new Map(),profileHashes=new WeakMap();
 for(const [hash,p] of Object.entries(db.players)){
  if(!validKey(hash)||!p||normalizeName(p.nickname)!==p.nickname||names.has(nameKey(p.nickname))||
     !Number.isSafeInteger(p.rating)||![p.wins,p.losses,p.draws].every(n=>Number.isSafeInteger(n)&&n>=0)||
     (p.history!==undefined&&!validHistory(p.history))||
     (p.recentRankedResults!==undefined&&!validRecentRankedResults(p.recentRankedResults))||
     (p.analysisRecent50!==undefined&&!validScoutResults(p.analysisRecent50))||
     (p.avoidedOpponents!==undefined&&!validAvoided(p.avoidedOpponents))||
     (p.avoidedMatchException!==undefined&&typeof p.avoidedMatchException!=='boolean')||
     (p.rankedMatchSeed!==undefined&&(!Number.isFinite(p.rankedMatchSeed)||p.rankedMatchSeed<0||p.rankedMatchSeed>=1)))
   throw Error('Invalid profile record');
  if(p.partySync!==undefined)decodePartyBundle(p.partySync);
  // Keep the ranking window independently of the private/public history cap.
  // Older snapshots can only recover results that are actually still stored.
  if(p.recentRankedResults===undefined)p.recentRankedResults=recentRankedResults(p);
  // Seed the 50-match research window from verifiable saved results only.
  if(p.analysisRecent50===undefined)p.analysisRecent50=scoutResults(p);
  names.set(nameKey(p.nickname),p);profileHashes.set(p,hash);
 }
 db.usage=backfillUsage(db.usage,db.players);
 const beforeWindow=db.usage;
 const excludedIds=(db.matchVoidUpdates?.[COCO_VOID_BATCH]?.voidedMatches??[]).map(x=>x.id);
 db.usage=restoreRecentUsageWindow(db.usage,db.players,excludedIds);
 const windowRestored=db.usage!==beforeWindow;
 const get=key=>db.players[digest(key)]??null;
 const commit=()=>{
  const snapshot=structuredClone(db),trimmed=trimHistories(snapshot);
  save(snapshot);
  // Do not prune the live database until the save callback accepts the whole
  // immutable snapshot. Never share the saved snapshot's mutable arrays.
  for(const hash of trimmed)db.players[hash].history=structuredClone(snapshot.players[hash].history);
 };
 if(windowRestored){
  const view=usageWindowView(db.usage);
  console.info('Recent usage history reconstruction',JSON.stringify({matches:view.matches,limit:100,
   abilitySamples:view.characters.reduce((n,c)=>n+c.abilitySamples,0),selectedSamples:view.characters.reduce((n,c)=>n+c.selected,0)}));
 }
 const getPartySync=key=>{
  const player=get(key);
  if(!player)throw new ProfileError('先にプロフィールを登録してください',404);
  const record=player.partySync;
  return record?{revision:record.revision,bundle:decodePartyBundle(record)}:{revision:0,bundle:null};
 };
 const savePartySync=(key,revision,raw)=>{
  const player=get(key);
  if(!player)throw new ProfileError('先にプロフィールを登録してください',404);
  if(!Number.isSafeInteger(revision)||revision<0)throw new ProfileError('構築の更新番号が不正です');
  let incoming;
  try{incoming=encodePartyBundle(raw)}catch{throw new ProfileError('構築データを確認してください')}
  const current=getPartySync(key);
  if(current.bundle&&JSON.stringify(current.bundle)===JSON.stringify(incoming.bundle))return current;
  if(current.revision!==revision)throw new ProfileError('別の端末で構築が更新されました',409);
  const previous=player.partySync;
  player.partySync={revision:revision+1,packed:incoming.packed};
  try{commit()}catch(e){if(previous===undefined)delete player.partySync;else player.partySync=previous;throw e}
  return {revision:revision+1,bundle:incoming.bundle};
 };
 const isAvoidPilot=p=>p?.nickname===avoidPilotOwner;
 const sameTeam=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((id,i)=>id===b[i]);
 const findAvoidTarget=(owner,matchId)=>{
  if(typeof matchId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(matchId))return null;
  const own=(owner.history??[]).find(row=>row.id===matchId&&row.mode==='ranked');
  if(!own)return null;
  const playerHash=profileHashes.get(owner);
  const partners=Object.entries(db.players).filter(([hash,p])=>hash!==playerHash&&
   (p.history??[]).some(row=>row.id===own.id&&row.mode===own.mode&&row.finishedAt===own.finishedAt&&
    sameTeam(own.ownTeam,row.opponentTeam)&&sameTeam(own.opponentTeam,row.ownTeam)));
  return partners.length===1?partners[0][0]:null;
 };
 const avoids=(left,right)=>!!left&&!!right&&
  ((isAvoidPilot(left)&&(left.avoidedOpponents??[]).includes(profileHashes.get(right)))||
   (isAvoidPilot(right)&&(right.avoidedOpponents??[]).includes(profileHashes.get(left))));
 // Only prioritize the private avoidance pilot if a blocked opponent is also waiting.
 const preferredAvoidWaiter=(waiting,newcomer)=>isAvoidPilot(waiting?.profile)&&
  !!newcomer?.profile&&!avoids(waiting.profile,newcomer.profile);
 const getAvoidedMatchException=(player,sample)=>{
  if(!isAvoidPilot(player)||!profileHashes.has(player))return false;
  if(typeof player.avoidedMatchException==='boolean')return player.avoidedMatchException;
  // Preserve both successful and failed draws in the private snapshot. Queue
  // cancellation, disconnects, and process restarts must not redraw it.
  player.avoidedMatchException=!!sample();
  try{commit()}catch(e){delete player.avoidedMatchException;throw e}
  return player.avoidedMatchException;
 };
 const getRatingMatchSeed=(player,sample)=>{
  if(!isAvoidPilot(player)||!profileHashes.has(player))throw Error('Invalid matchmaking owner');
  if(typeof player.rankedMatchSeed==='number')return player.rankedMatchSeed;
  const seed=sample();
  if(!Number.isFinite(seed)||seed<0||seed>=1)throw Error('Invalid matchmaking random value');
  player.rankedMatchSeed=seed;
  try{commit()}catch(e){delete player.rankedMatchSeed;throw e}
  return seed;
 };
 // The same eligibility and tie breakers as the public rating leaderboard.
 // Exclude the owner so position one means the highest-rated actual opponent.
 const ratingPositions=()=>new Map(Object.values(db.players).filter(p=>!isAvoidPilot(p)&&p.wins+p.losses+p.draws>0)
  .sort((a,b)=>b.rating-a.rating||(b.wins+b.losses+b.draws)-(a.wins+a.losses+a.draws)||a.nickname.localeCompare(b.nickname,'ja'))
  .map((p,i)=>[p,i+1]));
 const ratingIdentity=p=>profileHashes.get(p);
 const ownerMatchPriorities=(owner,candidates)=>{
  const scores=new Map();
  if(!isAvoidPilot(owner?.profile)||owner.code)return scores;
  const meta=metaCharacters(db.usage);
  for(const candidate of candidates)if(candidate!==owner&&!candidate.code){
   const score=ownerPriorityScore(owner.profile,candidate.profile,candidate.party?.ids,meta);
   if(score>0)scores.set(candidate,score);
  }
  return scores;
 };
 const setAvoided=(key,matchId,avoid)=>{
  const user=get(key);
  if(!user||!isAvoidPilot(user))throw new ProfileError('この機能はまだ試験公開中です',403);
  if(typeof avoid!=='boolean')throw new ProfileError('拒否設定の内容が不正です');
  const target=findAvoidTarget(user,matchId);
  if(!target)throw new ProfileError('この対戦の相手を確認できませんでした',404);
  const old=user.avoidedOpponents;
  const next=new Set(old??[]);
  if(avoid){
   if(!next.has(target)&&next.size>=MAX_AVOIDED_OPPONENTS)throw new ProfileError('対戦拒否リストの上限（12人）です');
   next.add(target);
  }else next.delete(target);
  if(next.size===(old??[]).length&&[...next].every(x=>(old??[]).includes(x)))return {avoided:next.has(target)};
  if(next.size)user.avoidedOpponents=[...next];else delete user.avoidedOpponents;
  try{commit()}catch(e){if(old===undefined)delete user.avoidedOpponents;else user.avoidedOpponents=old;throw e}
  return {avoided:next.has(target)};
 };
 const history=key=>{
  const player=get(key);
  if(!player)throw new ProfileError('先にニックネームを登録してください',404);
  const records=(player.history??[]).map(record=>{
   const visible=historyView(record);
   visible.opponent.nickname=opponentNickname(visible.opponent.nickname,player.nickname);
   if(isAvoidPilot(player)){
    const target=findAvoidTarget(player,record.id);
    visible.avoidEligible=!!target;
    if(target)visible.avoided=(player.avoidedOpponents??[]).includes(target);
   }
   return visible;
  });
  return {records,limit:HISTORY_LIMIT};
 };
 const register=(key,value)=>{
  const hash=digest(key);
  const old=db.players[hash];
  const nickname=normalizeName(value),canonical=nameKey(nickname);
  if(names.has(canonical)&&names.get(canonical)!==old)throw new ProfileError('このニックネームは使用中です',409);
  if(old?.nickname===nickname)return old;
  if(!old&&names.size>=10000)throw new ProfileError('プロフィール登録数の上限です',503);
  const player=old??{rating:START_RATING,wins:0,losses:0,draws:0,recentRankedResults:[],analysisRecent50:[]};
  const previous=old?.nickname;
  db.players[hash]=player;
  player.nickname=nickname;
  profileHashes.set(player,hash);
  try{commit()}catch(e){if(old)old.nickname=previous;else delete db.players[hash];throw e}
  if(previous)names.delete(nameKey(previous));
  names.set(canonical,player);
  return player;
 };
 const settle=(match,winner,completion={finishedAt:Date.now(),reason:'対戦終了'})=>{
  if(match.settled||match.changes)return;
  const players=match.players.map(p=>p.profile);
  if(players.length!==2||![0,1,2].includes(winner))throw Error('Invalid match');
  if(players[0]&&players[0]===players[1])throw Error('A profile cannot play against itself');
  match.profileCards??=players.map(profileView);
  if(match.recordExcluded||excludedMatch(match.profileCards)){
   match.recordExcluded=true;match.rated=false;match.settled=true;return;
  }
  if(match.id&&players.some(p=>p?.history?.some(record=>record.id===match.id))){
   match.settled=true;return;
  }
  if(match.rated&&(!players.every(Boolean)||players[0]===players[1]))throw Error('Invalid rated match');
  const maintenanceDraw=!!match.maintenanceDraw&&winner===2&&completion.reason==='アップデート';
  const delta=match.rated&&!maintenanceDraw?ratingDelta(players[0].rating,players[1].rating,winner):null;
  const before=players.map(p=>p?{...p}:null);
  let changed=false;
  const previousUsage=db.usage;
  try{
   players.forEach((p,i)=>{
    if(!p)return;
    if(match.rated){
     if(!maintenanceDraw){
      const own=before[i].rating,opponent=before[1-i].rating;
      let change=winner===i?winReward(own,opponent):limitRatingLoss(i===0?delta:-delta);
      if(winner===1-i&&opponent>own)change=-Math.round(-change*2/3);
      p.rating=Math.max(ratingFloor(own),own+change);
     }
     p[winner===2?'draws':winner===i?'wins':'losses']++;
     const outcome=winner===2?'draw':winner===i?'win':'loss';
     p.recentRankedResults=[outcome,...recentRankedResults(before[i])].slice(0,WIN_RATE_WINDOW);
     p.analysisRecent50=[outcome,...scoutResults(before[i])].slice(0,SCOUT_WINDOW);
     // Renew only after a real ranked result. Private games and maintenance
     // draws do not provide a shortcut to reroll the exception.
     if(match.id&&!maintenanceDraw){delete p.avoidedMatchException;delete p.rankedMatchSeed;}
     changed=true;
    }
    // A real match has a server-generated ID. Retain the small direct-settle
    // interface used by rank calculations without manufacturing a history row.
    if(match.id){
     const record=historyRecord(match,i,winner,completion,before[i],p);
     if(!validHistory([record]))throw Error('Invalid match history');
     p.history=[record,...(p.history??[])].slice(0,HISTORY_LIMIT);changed=true;
    }
   });
   const nextUsage=recordUsage(previousUsage,match,completion.finishedAt);
   if(nextUsage!==previousUsage){db.usage=nextUsage;changed=true}
   if(changed)commit();
  }catch(e){
   if(previousUsage===undefined)delete db.usage;else db.usage=previousUsage;
   players.forEach((p,i)=>{if(p){for(const key of Object.keys(p))if(!Object.hasOwn(before[i],key))delete p[key];Object.assign(p,before[i])}});
   throw e;
  }
  if(match.rated)match.changes=players.map((p,i)=>p.rating-before[i].rating);
  match.settled=true;
 };
 const adminUsers=({q='',offset=0}={})=>{
  const needle=nameKey(q);
  const users=Object.values(db.players).filter(p=>nameKey(p.nickname).includes(needle)).sort((a,b)=>b.rating-a.rating||a.nickname.localeCompare(b.nickname,'ja'));
  return {total:users.length,offset,users:users.slice(offset,offset+50).map(p=>({...profileView(p),historyCount:(p.history??[]).length}))};
 };
 const adminHistory=({nickname='',offset=0}={})=>{
  if(nickname){
   const player=names.get(nameKey(nickname));
   if(!player)throw new ProfileError('ユーザーが見つかりません',404);
   const records=player.history??[];
   return {player:profileView(player),total:records.length,offset,records:records.slice(offset,offset+50).map(record=>({player:player.nickname,...adminHistoryView(record)}))};
  }
  const unique=new Map();
  for(const p of Object.values(db.players))for(const record of p.history??[]){
   const side={player:p.nickname,...adminHistoryView(record)};
   if(!unique.has(record.id))unique.set(record.id,{...side,participants:[side]});
   else unique.get(record.id).participants.push(side);
  }
  const records=[...unique.values()].sort((a,b)=>b.finishedAt-a.finishedAt);
  return {total:records.length,offset,records:records.slice(offset,offset+50)};
 };
 // Current saved slots are a separate read-only view. They are never used
 // to backfill a match-time build whose original training was not recorded.
 const adminParties=({nickname='',offset=0}={})=>{
  const selected=nickname?names.get(nameKey(nickname)):null;
  if(nickname&&!selected)throw new ProfileError('ユーザーが見つかりません',404);
  const players=selected?[selected]:Object.values(db.players).sort((a,b)=>a.nickname.localeCompare(b.nickname,'ja'));
  return {total:players.length,offset,records:players.slice(offset,offset+50).map(player=>({
   player:player.nickname,revision:player.partySync?.revision??0,
   bundle:player.partySync?decodePartyBundle(player.partySync):null
  }))};
 };
 const scoutCandidates=()=>Object.values(db.players).filter(p=>scoutQualification(p).qualified).map(p=>p.nickname);
 return {get,register,settle,history,avoids,preferredAvoidWaiter,getAvoidedMatchException,getRatingMatchSeed,ratingPositions,ratingIdentity,ownerMatchPriorities,setAvoided,adminUsers,adminHistory,adminParties,getPartySync,savePartySync,scoutCandidates,leaderboard:(order,offset)=>publicLeaderboard(db.players,order,offset),usage:()=>publicUsageWindowView(db.usage),adminAbilityUsage:()=>adminAbilityUsageView(db.usage)};
}


