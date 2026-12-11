// Operator-authorized corrections for two identified historical recoil draws.
// Match-time evidence, not a player's changeable nickname, identifies each side.
export const RECOIL_DRAW_CORRECTION_BATCH_ID='recoil-final-ko-20261212-v1';
export const RECOIL_DRAW_CORRECTIONS=[
 {
  id:'63ee8e71-af1e-4166-ac94-9cdd99710a73',finishedAt:1796987182646,turns:11,ratingScale:1400,
  winner:{ratingBefore:944,ratingAfter:945,ratingChange:1,
   ownTeam:['noa','hiro','nanoka','sherry','reia','miria'],ownSelection:['miria','noa','hiro'],
   opponent:{nickname:'ヤルル',rank:'モンスターボール級4'}},
  loser:{ratingBefore:1000,ratingAfter:999,ratingChange:-1,
   ownTeam:['sherry','nanoka','anan','margo','noa','arisa'],ownSelection:['sherry','nanoka','anan'],
   opponent:{nickname:'うゆゆんちょ',rank:'モンスターボール級4'}}
 },
 {
  id:'2d1c3e07-125b-4f3a-bb11-5120951d3a64',finishedAt:1797013060380,turns:13,ratingScale:1400,
  winner:{ratingBefore:1227,ratingAfter:1228,ratingChange:1,
   ownTeam:['noa','sherry','hiro','arisa','nanoka','anan'],ownSelection:['hiro','noa','sherry'],
   opponent:{nickname:'トドロクツキ',rank:'スーパーボール級3'}},
  loser:{ratingBefore:1291,ratingAfter:1290,ratingChange:-1,
   ownTeam:['meruru','noa','nanoka','anan','hiro','arisa'],ownSelection:['hiro','noa','meruru'],
   opponent:{nickname:'計画性のないナノカ',rank:'スーパーボール級4'}}
 }
];

const sameList=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((value,i)=>value===b[i]);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Error('Historical recoil correction evidence mismatch')};
const checked=value=>{if(!Number.isSafeInteger(value))fail();return value};
// Freeze the formula that applied to these matches. Future ladder changes
// must not change the meaning of this one-time correction.
function historicalDelta(a,b,winner,scale){
 const score=winner===2?.5:winner===0?1:0;
 const raw=32*(score-1/(1+10**((b-a)/scale)));
 const rounded=Math.sign(raw)*Math.round(Math.abs(raw));
 return winner===2?(rounded||0):(winner===0?1:-1)*Math.max(1,Math.abs(rounded));
}
function matchEvidence(row,expected,config){
 return row.finishedAt===config.finishedAt&&row.turns===config.turns&&row.mode==='ranked'&&
  row.outcome==='draw'&&row.reason==='対戦終了'&&
  ['ratingBefore','ratingAfter','ratingChange'].every(key=>row[key]===expected[key])&&
  row.ratingAfter-row.ratingBefore===row.ratingChange&&
  sameList(row.ownTeam,expected.ownTeam)&&sameList(row.ownSelection,expected.ownSelection)&&
  row.opponent?.nickname===expected.opponent.nickname&&row.opponent?.rank===expected.opponent.rank;
}
function correctionDetails(config){
 const {winner,loser,ratingScale}=config;
 const delta=historicalDelta(winner.ratingBefore,loser.ratingBefore,0,ratingScale);
 if(historicalDelta(winner.ratingBefore,loser.ratingBefore,2,ratingScale)!==winner.ratingChange||
    winner.ratingChange+loser.ratingChange!==0||
    historicalDelta(loser.ratingBefore,winner.ratingBefore,1,ratingScale)!==-delta)fail();
 const details=(row,ratingChange,outcome)=>({
  before:{outcome:'draw',ratingBefore:row.ratingBefore,ratingAfter:row.ratingAfter,ratingChange:row.ratingChange},
  outcome,ratingChange,ratingAdjustment:ratingChange-row.ratingChange
 });
 return {id:config.id,finishedAt:config.finishedAt,turns:config.turns,winner:details(winner,delta,'win'),loser:details(loser,-delta,'loss')};
}
function validReceipt(receipt,details){
 if(!object(receipt)||receipt.version!==1||!Number.isSafeInteger(receipt.appliedAt)||receipt.appliedAt<0||
    !Array.isArray(receipt.matches)||receipt.matches.length!==details.length)return false;
 return details.every((expected,i)=>{
  const entry=receipt.matches[i];
  return object(entry)&&['id','finishedAt','turns'].every(key=>entry[key]===expected[key])&&
   ['winner','loser'].every(role=>{
    const side=entry[role],proof=expected[role],player=side?.player;
    return object(side)&&object(side.before)&&Object.keys(proof.before).every(key=>side.before[key]===proof.before[key])&&
     ['outcome','ratingChange','ratingAdjustment'].every(key=>side[key]===proof[key])&&
     object(player)&&typeof player.nickname==='string'&&Array.from(player.nickname).length>0&&Array.from(player.nickname).length<=12&&
     ['ratingBefore','ratingAfter','ratingAdjustment'].every(key=>Number.isSafeInteger(player[key]))&&
     player.ratingAfter-player.ratingBefore===player.ratingAdjustment;
   });
 });
}

export function applyRecoilDrawCorrections(db,now=Date.now()){
 if(db===null||db===undefined)return db;
 if(!object(db)||db.version!==1||!object(db.players))fail();
 if(db.resultCorrections!==undefined&&!object(db.resultCorrections))fail();
 const details=RECOIL_DRAW_CORRECTIONS.map(correctionDetails);
 const receipt=db.resultCorrections?.[RECOIL_DRAW_CORRECTION_BATCH_ID];
 if(receipt!==undefined){
  if(!validReceipt(receipt,details))fail();
  return db;
 }
 const found=new Map(RECOIL_DRAW_CORRECTIONS.map(config=>[config.id,[]]));
 for(const [key,player] of Object.entries(db.players)){
  if(!Array.isArray(player?.history))continue;
  player.history.forEach((row,index)=>{if(found.has(row?.id))found.get(row.id).push({key,index,row})});
 }
 if([...found.values()].every(rows=>rows.length===0))return db;
 if(!Number.isSafeInteger(now)||now<0)fail();
 const changes=new Map(),owners=[];
 // Validate both complete pairs against the original snapshot before applying
 // either correction. A missing side or mismatched row aborts the whole batch.
 RECOIL_DRAW_CORRECTIONS.forEach((config,i)=>{
  const rows=found.get(config.id);
  if(rows.length!==2||rows[0].key===rows[1].key)fail();
  const winner=rows.filter(({row})=>matchEvidence(row,config.winner,config));
  const loser=rows.filter(({row})=>matchEvidence(row,config.loser,config));
  if(winner.length!==1||loser.length!==1||winner[0]===loser[0])fail();
  owners[i]={winner:winner[0].key,loser:loser[0].key};
  for(const [entry,other,role] of [[winner[0],loser[0],'winner'],[loser[0],winner[0],'loser']]){
   if(!sameList(entry.row.opponentTeam,other.row.ownTeam)||!sameList(entry.row.opponentSelection,other.row.ownSelection))fail();
   const list=changes.get(entry.key)??[];
   list.push({index:entry.index,outcome:role==='winner'?'win':'loss',...details[i][role]});
   changes.set(entry.key,list);
  }
 });
 for(const [key,list] of changes){
  const player=db.players[key];
  if(!['rating','wins','losses','draws'].every(field=>Number.isSafeInteger(player[field]))||
     player.wins<0||player.losses<0||player.draws<list.length)fail();
 }
 const corrected=structuredClone(db);
 for(const [key,list] of changes){
  const player=corrected.players[key],at=new Map(list.map(change=>[change.index,change]));
  let offset=0;
  // Histories are newest first. Walk oldest to newest so every later row keeps
  // its original delta while inheriting earlier corrections, including rows
  // with exactly the same timestamp. Private-match deltas remain null.
  for(let i=player.history.length-1;i>=0;i--){
   const row=player.history[i],change=at.get(i);
   if(offset||change)row.ratingBefore=checked(row.ratingBefore+offset);
   if(change){
    row.outcome=change.outcome;row.ratingChange=change.ratingChange;
    offset=checked(offset+change.ratingAdjustment);
    player.draws--;player[change.outcome==='win'?'wins':'losses']=checked(player[change.outcome==='win'?'wins':'losses']+1);
   }
   if(offset||change)row.ratingAfter=checked(row.ratingAfter+offset);
  }
  player.rating=checked(player.rating+offset);
 }
 const matches=details.map((entry,i)=>({...entry,...Object.fromEntries(['winner','loser'].map(role=>{
  const key=owners[i][role],before=db.players[key],after=corrected.players[key];
  return [role,{...entry[role],player:{nickname:before.nickname,ratingBefore:before.rating,ratingAfter:after.rating,ratingAdjustment:after.rating-before.rating}}];
 }))}));
 corrected.resultCorrections={...(corrected.resultCorrections??{}),
  [RECOIL_DRAW_CORRECTION_BATCH_ID]:{version:1,appliedAt:now,matches}};
 return corrected;
}
