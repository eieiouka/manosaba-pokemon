// One-time, auditable invalidation of already-recorded matches.
// Never void a game merely because Coco was among the six shown at preview.
// Only completed matches with two matching, authoritative player history rows
// can be modified without touching a one-sided or unrelated account.
export const COCO_VOID_BATCH='selected-coco-historical-20261213-v1';
const normal=name=>typeof name==='string'?name.normalize('NFKC').trim().toLowerCase():'';
const owners=new Set(['計画性のないナノカ','計画性のないナノカちゃん'].map(normal));
const opponent=normal('みあ@橘シェリー');
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const safe=n=>Number.isSafeInteger(n);
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);

function isNamedDuel(rows){
 return rows.length===2&&rows.some(a=>normal(a.row.opponent?.nickname)===opponent)&&
   rows.some(a=>owners.has(normal(a.row.opponent?.nickname)));
}
function hasCoco(rows){
 return rows.some(({row})=>Array.isArray(row?.ownSelection)&&row.ownSelection.includes('coco'));
}
function goodPair(rows){
 if(rows.length!==2||rows[0].key===rows[1].key)return false;
 const [a,b]=rows.map(e=>e.row);
 return a.id===b.id&&a.finishedAt===b.finishedAt&&a.mode===b.mode&&
  same(a.ownTeam,b.opponentTeam)&&same(b.ownTeam,a.opponentTeam)&&
  [a,b].every(r=>safe(r.ratingBefore)&&safe(r.ratingAfter)&&
   (r.mode==='ranked'?safe(r.ratingChange)&&r.ratingAfter-r.ratingBefore===r.ratingChange:
    r.ratingChange===null&&r.ratingBefore===r.ratingAfter))&&
  (a.outcome==='win'&&b.outcome==='loss'||a.outcome==='loss'&&b.outcome==='win'||
   a.outcome==='draw'&&b.outcome==='draw');
}
function windowIsAligned(p,key){
 const saved=p[key];if(saved===undefined)return true;
 if(!Array.isArray(saved))return false;
 const rows=(p.history??[]).filter(r=>r.mode==='ranked');
 return rows.slice(0,saved.length).every((r,i)=>r.outcome===saved[i]);
}
function windowWithoutVoids(p,key,ids,max){
 const original=p[key];if(original===undefined)return undefined;
 const ranked=(p.history??[]).filter(r=>r.mode==='ranked');
 // Preserve any outcomes older than the retained history; they have no IDs.
 const result=original.filter((_,i)=>!ranked[i]||!ids.has(ranked[i].id));
 // Backfill from an older, fully evidenced row when available.
 for(let i=original.length;i<ranked.length&&result.length<max;i++){
  if(!ids.has(ranked[i].id))result.push(ranked[i].outcome);
 }
 return result.slice(0,max);
}
function validCounters(p,rows){
 const n={win:0,loss:0,draw:0};
 for(const row of rows){if(!Object.hasOwn(n,row.outcome))return false;if(row.mode==='ranked')n[row.outcome]++}
 return safe(p.rating)&&safe(p.wins)&&safe(p.losses)&&safe(p.draws)&&
  p.wins>=n.win&&p.losses>=n.loss&&p.draws>=n.draw;
}
function changePlayer(p,ids){
 let offset=0;
 const retained=[];
 // Historical rows are newest first. All later rows keep their original
 // recorded result delta while receiving the removed game's rating offset.
 for(let i=p.history.length-1;i>=0;i--){
  const row=p.history[i];
  if(ids.has(row.id)){
   if(row.mode==='ranked'){
    offset-=row.ratingChange;
    p[row.outcome==='win'?'wins':row.outcome==='loss'?'losses':'draws']--;
   }
   continue;
  }
  const next={...row};
  next.ratingBefore+=offset;next.ratingAfter+=offset;
  if(!safe(next.ratingBefore)||!safe(next.ratingAfter))throw Error('Voiding rating overflow');
  retained.push(next);
 }
 p.rating+=offset;
 if(!safe(p.rating))throw Error('Voiding player rating overflow');
 p.history=retained.reverse();
 return offset;
}
export function applyRecordedMatchVoids(db,now=Date.now()){
 if(db==null)return db;
 if(!isObject(db)||db.version!==1||!isObject(db.players)||!safe(now)||now<0)
  throw Error('Invalid match void snapshot');
 if(db.matchVoidUpdates?.[COCO_VOID_BATCH])return db;
 const grouped=new Map();
 for(const [key,player] of Object.entries(db.players)){
  for(const row of player.history??[]){
   if(!row?.id)continue;
   const group=grouped.get(row.id)??[];group.push({key,row});grouped.set(row.id,group);
  }
 }
 const named=[...grouped.values()].filter(isNamedDuel);
 const ambiguousNamed=named.length>1;
 const desired=[...grouped.entries()].filter(([,rows])=>hasCoco(rows)||!ambiguousNamed&&isNamedDuel(rows));
 const initialEligible=[],unpaired=[];
 for(const [id,rows] of desired){
  if(goodPair(rows))initialEligible.push({id,rows});
  else unpaired.push(id);
 }
 const blocked=new Set();
 for(const entry of initialEligible)for(const {key} of entry.rows){
  const p=db.players[key];
  if(!windowIsAligned(p,'recentRankedResults')||!windowIsAligned(p,'analysisRecent50'))
   blocked.add(key);
 }
 const eligible=initialEligible.filter(e=>e.rows.every(r=>!blocked.has(r.key)));
 const byOwner=new Map();
 for(const entry of eligible)for(const {key,row} of entry.rows){
  const list=byOwner.get(key)??[];list.push(row);byOwner.set(key,list);
 }
 const badCount=new Set([...byOwner].filter(([key,rows])=>!validCounters(db.players[key],rows)).map(([key])=>key));
 const approved=eligible.filter(e=>e.rows.every(r=>!badCount.has(r.key)));
 const changes=new Map();
 for(const entry of approved)for(const {key} of entry.rows){
  const ids=changes.get(key)??new Set();ids.add(entry.id);changes.set(key,ids);
 }
 const next=structuredClone(db);
 let ratingShift=0;
 for(const [key,ids] of changes){
  const original=db.players[key],p=next.players[key];
  const recent=windowWithoutVoids(original,'recentRankedResults',ids,20);
  const scout=windowWithoutVoids(original,'analysisRecent50',ids,50);
  ratingShift+=changePlayer(p,ids);
  if(recent!==undefined)p.recentRankedResults=recent;
  if(scout!==undefined)p.analysisRecent50=scout;
 }
 next.matchVoidUpdates??={};
 next.matchVoidUpdates[COCO_VOID_BATCH]={
  appliedAt:now,voidedMatches:approved.map(e=>({id:e.id,finishedAt:e.rows[0].row.finishedAt,
   cocoSelected:hasCoco(e.rows),namedDuel:isNamedDuel(e.rows)})),
  affectedPlayers:changes.size,ratingShift,
  skippedIncomplete:unpaired.length,
  skippedUnaligned:initialEligible.length-eligible.length,
  skippedCounters:eligible.length-approved.length,
  ambiguousNamedDuels:ambiguousNamed?named.length:0,
  statsNote:'Aggregate historical usage rates cannot be reliably reversed without an immutable per-match usage ledger.'
 };
 return next;
}
