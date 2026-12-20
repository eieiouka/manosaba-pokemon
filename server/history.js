import {RATING_POLICY_VERSION_V3 as RATING_POLICY_VERSION} from './rating-policy-v3.js';
import {roster,items} from '../src/data.js';
import {normalizeTraining,MAX_STAT_POINTS,TOTAL_TRAINING_POINTS} from '../src/training.js';

export const HISTORY_LIMIT=50;
// Leave room for the request envelope and keep UTF-8 below the storage API's
// 3,000,000-character request limit as well as Vercel's request byte limit.
export const SNAPSHOT_BYTE_LIMIT=2750000;
const ids=new Set(roster.map(c=>c.id));
const canonical=name=>typeof name==='string'?name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' '):'';
const excludedNames=['計画性のないナノカ','テスト用ナノちゃん'].map(canonical).sort();
const modes=new Set(['ranked','private','guest','cpu']),outcomes=new Set(['win','loss','draw']);
const reasons=new Set(['対戦終了','降参','切断','時間切れ','アップデート']);
const fields=['id','finishedAt','mode','outcome','reason','ownTeam','opponentTeam','ownSelection','opponentSelection','turns','ratingBefore','ratingAfter','ratingChange'];
const integer=n=>Number.isSafeInteger(n);
const team=(value,max)=>Array.isArray(value)&&value.length<=max&&new Set(value).size===value.length&&value.every(id=>ids.has(id));
const statArray=(value,valid)=>Array.isArray(value)&&value.length===6&&value.every(valid);
const validPoints=value=>statArray(value,n=>integer(n)&&n>=0&&n<=MAX_STAT_POINTS)&&value.reduce((total,n)=>total+n,0)<=TOTAL_TRAINING_POINTS;
const validNature=value=>statArray(value,n=>[90,100,110].includes(n))&&value[0]===100&&
 value.filter(n=>n===90).length===value.filter(n=>n===110).length&&value.filter(n=>n===90).length<=1;
const validIvs=value=>statArray(value,n=>integer(n)&&n>=0&&n<=31);

export function excludedMatch(players){
 const names=players.map(p=>canonical(p?.nickname)).sort();
 return names.length===2&&names.every((name,i)=>name===excludedNames[i]);
}

export function historyView(record){
 return structuredClone({...Object.fromEntries(fields.map(key=>[key,record[key]])),
  opponent:{nickname:record.opponent.nickname,rank:record.opponent.rank}});
}

// Only the server-normalized submitted build is recorded. No secrets or
// mutable battle state enter the administrative archive.
function validBuilds(builds,teamIds){
 return Array.isArray(builds)&&builds.length===teamIds.length&&builds.every((b,i)=>b&&b.id===teamIds[i]&&
  Array.isArray(b.moves)&&b.moves.length<=4&&new Set(b.moves).size===b.moves.length&&b.moves.every(n=>typeof n==='string'&&n.length>0&&n.length<=80)&&
  (b.item===null||typeof b.item==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(b.item))&&
  (b.points===undefined||validPoints(b.points))&&(b.nature===undefined||validNature(b.nature))&&
  (b.ivs===undefined||validIvs(b.ivs))&&
  (b.ability===undefined||b.ability===null||typeof b.ability==='string'&&b.ability.length>0&&b.ability.length<=80));
}
export function historyBuilds(party){
 const ids=party?.ids,builds=party?.builds;
 if(!Array.isArray(ids)||!builds||ids.some(id=>!Object.hasOwn(builds,id)))return undefined;
 const result=ids.map(id=>{
  const b=builds[id],character=roster.find(c=>c.id===id),effective={...character,...b};
  return {id,moves:(b.moves??[]).map(m=>m?.name).filter(n=>typeof n==='string'),item:b.item??null,
   ...normalizeTraining(character,effective),
   ivs:Array.from({length:6},(_,i)=>effective.ivs?.[i]??31),ability:effective.ability??null};
 });
 return validBuilds(result,ids)?result:undefined;
}
export function adminHistoryView(record){
 const safe=historyView(record);
 // Legacy rows have no training snapshot. Do not fill them from today's
 // defaults or a saved party that may have changed since the match.
 if(record.ownBuilds)safe.ownBuilds=record.ownBuilds.map(b=>({id:b.id,moves:[...b.moves],item:b.item,itemName:b.item===null?'持ち物なし':items[b.item]?.name??b.item,
  ...(b.points!==undefined?{points:[...b.points]}:{}),...(b.nature!==undefined?{nature:[...b.nature]}:{}),
  ...(b.ivs!==undefined?{ivs:[...b.ivs]}:{}),...(b.ability!==undefined?{ability:b.ability}:{})}));
 return safe;
}
export function validHistory(records){
 if(!Array.isArray(records)||records.length>HISTORY_LIMIT||new Set(records.map(r=>r?.id)).size!==records.length)return false;
 return records.every(r=>r&&typeof r.id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(r.id)&&
  integer(r.finishedAt)&&r.finishedAt>=0&&modes.has(r.mode)&&outcomes.has(r.outcome)&&reasons.has(r.reason)&&
  r.opponent&&typeof r.opponent.nickname==='string'&&Array.from(r.opponent.nickname).length<=12&&
  (r.opponent.rank===null||typeof r.opponent.rank==='string'&&r.opponent.rank.length<=64)&&
  team(r.ownTeam,6)&&team(r.opponentTeam,6)&&team(r.ownSelection,3)&&team(r.opponentSelection,3)&&
  r.ownSelection.every(id=>r.ownTeam.includes(id))&&r.opponentSelection.every(id=>r.opponentTeam.includes(id))&&
  integer(r.turns)&&r.turns>=0&&integer(r.ratingBefore)&&integer(r.ratingAfter)&&
  (r.ratingChange===null||integer(r.ratingChange))&&(r.ownBuilds===undefined||validBuilds(r.ownBuilds,r.ownTeam)));
}

// Explicit fields only: never persist a session token, room code, profile key,
// queued move or live battle state. The private own-build archive is omitted
// by historyView and is only visible via the authenticated admin endpoint.
export function historyRecord(match,side,winner,{finishedAt,reason},before,after){
 const opponent=match.profileCards[1-side],ownBuilds=historyBuilds(match.players[side].party);
 return {
  id:match.id,finishedAt,
  mode:match.ratedCpu?'cpu':match.players.some(p=>p.code)?'private':match.rated?'ranked':'guest',
  outcome:winner===2?'draw':winner===side?'win':'loss',reason,
  opponent:{nickname:opponent?.nickname??'ゲスト',rank:opponent?.rank??null},
  ownTeam:[...(match.players[side].party?.ids??[])],
  ...(ownBuilds?{ownBuilds}:{}),
  opponentTeam:[...(match.players[1-side].party?.ids??[])],
  ownSelection:[...(match.selections?.[side]??[])],
  opponentSelection:(match.state?.teams[1-side]??[]).filter(c=>c.seen).map(c=>c.id),
  turns:match.state?.turn??0,
  ratingBefore:before.rating,ratingAfter:after.rating,
  ...(match.rated?{ratingPolicyVersion:RATING_POLICY_VERSION}:{}),
  ratingChange:match.rated?after.rating-before.rating:null
 };
}

export function trimHistories(snapshot){
 let bytes=Buffer.byteLength(JSON.stringify(snapshot));
 if(bytes<=SNAPSHOT_BYTE_LIMIT)return new Set();
 const entries=Object.entries(snapshot.players).flatMap(([key,p])=>(p.history??[]).map(record=>({key,record})));
 entries.sort((a,b)=>a.record.finishedAt-b.record.finishedAt);
 const removed=new Set(),changed=new Set();
 for(const {key,record} of entries){
  if(bytes<=SNAPSHOT_BYTE_LIMIT)break;
  removed.add(record);changed.add(key);
  // Omitting comma bytes is conservative, so the resulting snapshot is never
  // larger than this running estimate.
  bytes-=Buffer.byteLength(JSON.stringify(record));
 }
 for(const key of changed)snapshot.players[key].history=snapshot.players[key].history.filter(record=>!removed.has(record));
 if(Buffer.byteLength(JSON.stringify(snapshot))>SNAPSHOT_BYTE_LIMIT)throw Error('Profile snapshot exceeds storage budget');
 return changed;
}

