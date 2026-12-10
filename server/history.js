import {roster} from '../src/data.js';

export const HISTORY_LIMIT=50;
// Leave room for the request envelope and keep UTF-8 below the storage API's
// 3,000,000-character request limit as well as Vercel's request byte limit.
export const SNAPSHOT_BYTE_LIMIT=2750000;
const ids=new Set(roster.map(c=>c.id));
const canonical=name=>typeof name==='string'?name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' '):'';
const excludedNames=['計画性のないナノカ','テスト用ナノちゃん'].map(canonical).sort();
const modes=new Set(['ranked','private','guest']),outcomes=new Set(['win','loss','draw']);
const reasons=new Set(['対戦終了','降参','切断','時間切れ']);
const fields=['id','finishedAt','mode','outcome','reason','ownTeam','opponentTeam','ownSelection','opponentSelection','turns','ratingBefore','ratingAfter','ratingChange'];
const integer=n=>Number.isSafeInteger(n);
const team=(value,max)=>Array.isArray(value)&&value.length<=max&&new Set(value).size===value.length&&value.every(id=>ids.has(id));

export function excludedMatch(players){
 const names=players.map(p=>canonical(p?.nickname)).sort();
 return names.length===2&&names.every((name,i)=>name===excludedNames[i]);
}

export function historyView(record){
 return structuredClone({...Object.fromEntries(fields.map(key=>[key,record[key]])),
  opponent:{nickname:record.opponent.nickname,rank:record.opponent.rank}});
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
  (r.ratingChange===null||integer(r.ratingChange)));
}

// Explicit fields only: never persist a session token, room code, profile key,
// unrevealed opponent build, queued move, or the live battle state.
export function historyRecord(match,side,winner,{finishedAt,reason},before,after){
 const opponent=match.profileCards[1-side];
 return {
  id:match.id,finishedAt,
  mode:match.players.some(p=>p.code)?'private':match.rated?'ranked':'guest',
  outcome:winner===2?'draw':winner===side?'win':'loss',reason,
  opponent:{nickname:opponent?.nickname??'ゲスト',rank:opponent?.rank??null},
  ownTeam:[...(match.players[side].party?.ids??[])],
  opponentTeam:[...(match.players[1-side].party?.ids??[])],
  ownSelection:[...(match.selections?.[side]??[])],
  opponentSelection:(match.state?.teams[1-side]??[]).filter(c=>c.seen).map(c=>c.id),
  turns:match.state?.turn??0,
  ratingBefore:before.rating,ratingAfter:after.rating,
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
