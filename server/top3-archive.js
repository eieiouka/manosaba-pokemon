// Private, AI-readable match transcript. Never include profile keys,
// session tokens, room codes or arbitrary live state objects.
export const TOP3_ARCHIVE_VERSION=1;
// Fixed player cohort: keep capturing these players even if they fall out of
// the public rating top three. Name matching is Unicode-normalized.
export const TRACKED_PLAYERS=Object.freeze(['yorkiey','のあもち','アルラ']);
const canonical=name=>typeof name==='string'?name.normalize('NFKC').trim().toLocaleLowerCase('und'):'';
const tracked=new Set(TRACKED_PLAYERS.map(canonical));
export const trackedPlayersInMatch=match=>match.profileCards
 .map(p=>p?.nickname).filter(name=>name&&tracked.has(canonical(name)));

const allowed=new Set(['move','switch']);
export function battleSnapshot(state){
 if(!state)return null;
 return {turn:state.turn,active:[...state.active],winner:state.winner,
  terrain:state.psychicTerrain??0,mistyTerrain:state.mistyTerrain??0,grassyTerrain:state.grassyTerrain??0,magicRoom:state.magicRoom??0,spikes:[...(state.spikes??[0,0])],toxicSpikes:[...(state.toxicSpikes??[0,0])],gravity:state.gravity??0,trickRoom:state.trickRoom??0,
  stealthRock:[...(state.stealthRock??[])],
  teams:state.teams.map(team=>team.map(c=>({
   id:c.id,hp:c.hp,maxHp:c.maxHp,status:c.status??null,
   item:c.item??null,ability:c.ability??null,uncleGuardUsed:!!c.uncleGuardUsed,stages:[...(c.stages??[])],
   pp:[...(c.pp??[])],fainted:!!c.fainted,faintCount:c.faintCount??0,
   substitute:c.subHp??0,drowsy:!!c.drowsy,taunted:!!c.taunted,
   confusion:!!c.confusion,reflect:c.reflect??0,lightScreen:c.lightScreen??0
  })))};
}
export function selectedAction(state,side,action,submittedAt=null){
 if(!action)return null;
 if(!allowed.has(action.kind)||!Number.isSafeInteger(action.index))throw Error('Invalid logged action');
 const current=state.teams[side]?.[state.active[side]];
 const target=action.kind==='switch'?state.teams[side]?.[action.index]:null;
 return {kind:action.kind,index:action.index,
  actor:current?.id??null,
  ...(action.kind==='move'?{move:action.index===-1?'わるあがき':current?.moves?.[action.index]?.name??null}:{
   target:target?.id??null
  }),...(submittedAt===null?{}:{submittedAt})};
}
export function resolvedRound(state,actions,steps,submittedAt=[null,null]){
 const last=steps.at(-1)?.state;
 if(!last)throw Error('Missing final battle step');
 const logs=[];let count=state.logs.length;
 const notices=[];
 for(const step of steps){
  if(step.state?.logs?.length>count){logs.push(...step.state.logs.slice(count));count=step.state.logs.length}
  const {ability,itemNotice,statNotice,sound}=step;
  if(ability||itemNotice||statNotice)notices.push({...(ability?{ability}:{}),...(itemNotice?{itemNotice}:{}),...(statNotice?{statNotice}:{}),...(sound?{sound}:{})});
 }
 return {turn:state.turn,phase:state.pendingSwitch?'forced-switch':'action',
  choices:actions.map((action,side)=>selectedAction(state,side,action,submittedAt[side])),
  before:battleSnapshot(state),after:battleSnapshot(last),logs,notices};
}
export function matchArchive(match,completion,historyBuilds){
 if(!match?.id||!completion)throw Error('Invalid match archive');
 return {version:TOP3_ARCHIVE_VERSION,id:match.id,finishedAt:completion.finishedAt,
  reason:completion.reason,winner:completion.winner,rated:!!match.rated,mode:match.ratedCpu?'cpu':match.players.some(p=>p.code)?'private':match.rated?'ranked':'guest',
  startedAt:match.startedAt??null,
  trackedPlayers:trackedPlayersInMatch(match),
  elitePlayers:[...(match.eliteNames??[])],
  rankTop3Players:[...(match.rankTop3Names??[])],
  recordedFor:[...new Set([...(match.rankTop3Names??[]),...trackedPlayersInMatch(match),...(match.eliteNames??[])])],
  captureReason:trackedPlayersInMatch(match).length?'tracked-player':match.eliteAtStart||match.eliteAtFinish?'winrate-50':'rating-top3',
  players:match.players.map((p,i)=>({
   nickname:match.profileCards[i]?.nickname??'ゲスト',
   ratingAtStart:match.profileCards[i]?.rating??null,
   team:[...p.party.ids],builds:historyBuilds(p.party)??[],
   selection:[...(match.selections[i]??[])],
   selectionTime:match.selectionTimes?.[i]??null
  })),
  opening:match.opening??null,
  rounds:structuredClone(match.playLog??[]),
  // A submitted action can be unresolved when someone forfeits or disconnects.
  pending:match.state&&match.actions?.some(Boolean)?{turn:match.state.turn,
   choices:match.actions.map((action,side)=>selectedAction(match.state,side,action,match.actionTimes?.[side]??null))}:null,
  final:battleSnapshot(match.state)};
}
export function isTop3Match(rankProfiles,match,eliteNames=[]){
 const current=new Set(rankProfiles.slice(0,3).map(p=>p.nickname));
 const elite=new Set(eliteNames.map(canonical));
 if(match.profileCards.some(p=>elite.has(canonical(p?.nickname)))||match.eliteAtStart)return true;
 return !!match.top3AtStart||match.profileCards.some(p=>current.has(p?.nickname))||
  trackedPlayersInMatch(match).length>0;
}


