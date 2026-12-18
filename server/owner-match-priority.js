// Matchmaking hints calculated solely from retained, genuine ranked results
// and the submitted party. The rank and manual-avoidance gates remain separate.
export const MIN_HEAD_TO_HEAD_GAMES=5;
export const HEAD_TO_HEAD_WIN_RATE=0.70;
export const MIN_META_SAMPLE_GAMES=20;
export const META_CHARACTER_COUNT=5;

const validResult=row=>row.mode==='ranked'&&row.reason!=='アップデート'&&row.turns>0&&
 ['win','loss','draw'].includes(row.outcome);
const reverse=outcome=>outcome==='win'?'loss':outcome==='loss'?'win':'draw';
const sameTeam=(left,right)=>Array.isArray(left)&&Array.isArray(right)&&left.length===right.length&&left.every((id,i)=>id===right[i]);

// Prefer both-account confirmation by the real match ID. The opponent's
// retained history can extend beyond the owner's limited public history.
export function headToHead(owner,opponent){
 const ownerRows=(owner.history??[]).filter(validResult);
 const ownById=new Map(ownerRows.map(row=>[row.id,row]));
 const confirmed=new Map();
 for(const row of (opponent.history??[]).filter(validResult)){
  const own=ownById.get(row.id);
  if(own){
   if(own.finishedAt!==row.finishedAt||own.outcome!==reverse(row.outcome)||
      !sameTeam(own.ownTeam,row.opponentTeam)||!sameTeam(own.opponentTeam,row.ownTeam))continue;
  }else if(row.opponent?.nickname!==owner.nickname)continue;
  confirmed.set(row.id,reverse(row.outcome));
 }
 // Some opponents have played enough games that their side of a recent
 // owner match has already aged out. A genuine owner row for their exact
 // current name can still contribute; never count the same ID twice.
 for(const row of ownerRows)if(row.opponent?.nickname===opponent.nickname&&!confirmed.has(row.id)&&
  !(opponent.history??[]).some(other=>other.id===row.id))confirmed.set(row.id,row.outcome);
 const games=confirmed.size,wins=[...confirmed.values()].filter(x=>x==='win').length;
 return {games,wins,winRate:games?wins/games:0};
}

// The five most adopted characters in the latest real ranked match window;
// selection count provides a stable secondary criterion. Include exact ties
// at the cutoff instead of declaring one otherwise identical character meta.
export function metaCharacters(usage){
 const matches=(usage?.recent100??[]).slice(-100);
 if(matches.length<MIN_META_SAMPLE_GAMES)return new Set();
 const counts=new Map();
 for(const match of matches)for(const team of match.teams){
  for(const id of team.preview){
   const row=counts.get(id)??{id,included:0,selected:0};row.included++;counts.set(id,row);
  }
  for(const c of team.selected){const row=counts.get(c.id);if(row)row.selected++;}
 }
 const rows=[...counts.values()].sort((a,b)=>b.included-a.included||b.selected-a.selected||a.id.localeCompare(b.id));
 const cutoff=rows[Math.min(META_CHARACTER_COUNT,rows.length)-1];
 if(!cutoff)return new Set();
 return new Set(rows.filter(r=>r.included>cutoff.included||r.included===cutoff.included&&r.selected>=cutoff.selected).map(r=>r.id));
}

export function ownerPriorityScore(owner,opponent,submittedIds,meta){
 if(!owner||!opponent||!Array.isArray(submittedIds)||submittedIds.length!==6)return 0;
 const {games,winRate}=headToHead(owner,opponent);
 const history=games>=MIN_HEAD_TO_HEAD_GAMES&&winRate>=HEAD_TO_HEAD_WIN_RATE?100+winRate*10+Math.min(games,20)/20:0;
 const included=submittedIds.filter(id=>meta.has(id)).length;
 const offMeta=meta.size>=META_CHARACTER_COUNT&&included<=2?3-included:0;
 return history+offMeta;
}
