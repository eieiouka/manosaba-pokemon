import {createHash} from 'node:crypto';
import {rankOf,nextRating,START_RATING} from '../src/ladder.js';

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
export function profileView(p){
 if(!p)return null;
 const {nickname,rating,wins,losses,draws}=p;
 return {nickname,rating,rank:rankOf(rating),nextRating:nextRating(rating),wins,losses,draws};
}
export function ratingDelta(a,b,winner){
 const score=winner===2?.5:winner===0?1:0;
 const expected=1/(1+10**((b-a)/400));
 const raw=32*(score-expected);
 const rounded=Math.sign(raw)*Math.round(Math.abs(raw));
 return winner===2?(rounded||0):(winner===0?1:-1)*Math.max(1,Math.abs(rounded));
}

// One authoritative match process. Save immutable snapshots so a queued write
// cannot accidentally combine changes from different matches.
export function createProfiles(data=null,save=()=>{}){
 const db=data??{version:1,players:{}};
 if(db.version!==1||!db.players||typeof db.players!=='object'||Array.isArray(db.players))throw Error('Invalid profile database');
 const names=new Map();
 for(const [hash,p] of Object.entries(db.players)){
  if(!validKey(hash)||!p||normalizeName(p.nickname)!==p.nickname||names.has(nameKey(p.nickname))||
     !Number.isSafeInteger(p.rating)||![p.wins,p.losses,p.draws].every(n=>Number.isSafeInteger(n)&&n>=0))
   throw Error('Invalid profile record');
  names.set(nameKey(p.nickname),p);
 }
 const get=key=>db.players[digest(key)]??null;
 const commit=()=>save(structuredClone(db));
 const register=(key,value)=>{
  const hash=digest(key);
  const old=db.players[hash];
  const nickname=normalizeName(value),canonical=nameKey(nickname);
  if(names.has(canonical)&&names.get(canonical)!==old)throw new ProfileError('このニックネームは使用中です',409);
  if(old?.nickname===nickname)return old;
  if(!old&&names.size>=10000)throw new ProfileError('プロフィール登録数の上限です',503);
  const player=old??{rating:START_RATING,wins:0,losses:0,draws:0};
  const previous=old?.nickname;
  db.players[hash]=player;
  player.nickname=nickname;
  try{commit()}catch(e){if(old)old.nickname=previous;else delete db.players[hash];throw e}
  if(previous)names.delete(nameKey(previous));
  names.set(canonical,player);
  return player;
 };
 const settle=(match,winner)=>{
  if(!match.rated||match.changes)return;
  const players=match.players.map(p=>p.profile);
  if(!players.every(Boolean)||players[0]===players[1]||![0,1,2].includes(winner))throw Error('Invalid rated match');
  const delta=ratingDelta(players[0].rating,players[1].rating,winner);
  const before=players.map(p=>({...p}));
  players.forEach((p,i)=>{
   p.rating+=i===0?delta:-delta;
   p[winner===2?'draws':winner===i?'wins':'losses']++;
  });
  try{commit()}catch(e){players.forEach((p,i)=>Object.assign(p,before[i]));throw e}
  match.changes=[delta,-delta||0];
 };
 return {get,register,settle};
}
