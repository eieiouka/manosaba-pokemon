// Private server-side audit storage. Never serialize sessions or request bodies.
import {randomUUID} from 'node:crypto'
export const NIGHT_AUDIT_VERSION='onenight-audit-v1'
export const NIGHT_AUDIT_RETENTION_DAYS=30
const DAY=86400000,seats=[0,1,2,3]
const DETAIL_BYTES=96*1024*1024,EVENT_BYTES=64*1024*1024
const phases=new Set([0,1,2,3,4,5,5.5,6,7,8])
const types=new Set(['queue_join','queue_leave','queue_expire','queue_match','resume','disconnect','match_start','phase_start','answer','night_resolved','match_end','restored'])
const safeTypes=new Set(['queue_join','queue_leave','queue_expire','queue_match','resume','disconnect','restored'])
const sources=new Set(['human','cpu','timeout','automatic','server'])
const normalReasons=new Set(['処刑','両吊り','処刑なし','平和村'])
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
const text=(s,max=128)=>typeof s==='string'&&s.length<=max?s:null
const revision=s=>typeof s==='string'&&/^[a-f0-9]{40}$/i.test(s)?s.toLowerCase():null
const stamp=n=>Number.isSafeInteger(n)&&n>=0?n:null
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max?n:null
const parse=(value,fallback=null)=>{try{return JSON.parse(value)}catch{return fallback}}
const deck=a=>Array.isArray(a)&&a.length===6&&a.every(n=>integer(n,0,5)!==null)&&new Set(a).size===6?a.slice():null
const four=(a,min,max)=>Array.isArray(a)&&a.length===4&&a.every(n=>integer(n,min,max)!==null)?a.slice():null
const quitReason=s=>typeof s==='string'&&(s.includes('途中退出')||s.includes('切断'))
function answer(value,depth=0){
 if(value===null||typeof value==='boolean')return value
 if(typeof value==='number')return integer(value,-1,10)
 if(typeof value==='string')return text(value,240)
 if(Array.isArray(value)&&depth<2&&value.length<=4)return value.map(x=>answer(x,depth+1))
 return null
}
function payload(value={}){
 const result={}
 if(!value||typeof value!=='object'||Array.isArray(value))return result
 if(Object.hasOwn(value,'value'))result.value=answer(value.value)
 for(const key of ['queueLength','waitingHumans','playingHumans','titleHumans','resultHumans'])if(integer(value[key],0,1000)!==null)result[key]=value[key]
 for(const key of ['waitMs','effectiveAt','deadline'])if(stamp(value[key])!==null)result[key]=value[key]
 if(text(value.reason,160)!==null)result.reason=value.reason
 for(const key of ['rematch','restored'])if(typeof value[key]==='boolean')result[key]=value[key]
 if(Array.isArray(value.queuedPlayers)){
  result.queuedPlayersOmitted=Math.max(0,value.queuedPlayers.length-100)
  result.queuedPlayers=value.queuedPlayers.slice(0,100).flatMap(p=>{
  const playerId=text(p?.playerId)
  return playerId?[{playerId,queueId:text(p.queueId),queuedAt:stamp(p.queuedAt)}]:[]
  })
 }
 return result
}
function gameData(g){
 const history=Array.isArray(g.history)?g.history.slice(0,8).map(row=>Array.isArray(row)&&row.length===4?row.map(v=>answer(v)):null):[]
 const notes=Array.isArray(g.notes)&&g.notes.length===4?g.notes.map(n=>({card:integer(n?.card,0,5),info:text(n?.info,240),
  observations:Array.isArray(n?.observations)?n.observations.slice(0,2).map(x=>[text(x?.[0],80),integer(x?.[1],0,5)]):[]})):null
 const delegates=Array.isArray(g.delegates)&&g.delegates.length===4?g.delegates.map(n=>integer(n,0,3)):null
 const localVotes=four(g.history?.[7],1,3)
 const perSeat=row=>Array.isArray(row)&&row.length===4?row.map(v=>answer(v)):null
 return {initial:deck(g.first),final:deck(g.final),notes,history,rawVotes:four(g.rawVotes,1,6),delegates,
  votes:localVotes?.map((j,i)=>(j+i)%4)??null,
  predictionsBeforeNarrowing:perSeat(g.predictionsBeforeNarrowing),ppMainChoices:perSeat(g.ppMainChoices),
  pendingPhase:g.phase<8?g.phase:null,pendingAnswers:g.phase<8?perSeat(g.answers):null,quitSeats:Array.isArray(g.auditQuitSeats)?seats.filter(i=>g.auditQuitSeats.includes(i)):[]}
}
export function auditOutcome(final,votes){
 if(!deck(final)||!four(votes,0,3)||votes.some((j,i)=>j===i))return null
 const wolves=seats.filter(i=>final[i]>=4),counts=seats.map(i=>votes.filter(j=>j===i).length)
 const leaders=seats.filter(i=>counts[i]===Math.max(...counts))
 const village=!wolves.length||(leaders.length===1||leaders.length===2&&wolves.length===2)&&leaders.some(i=>wolves.includes(i))
 return {wolves:wolves.length,winner:village?'village':'wolves',reason:!wolves.length?'平和村':leaders.length===4?'処刑なし':leaders.length===2?'両吊り':'処刑',executed:leaders.length===4?[]:leaders,counts}
}
// Same thresholds and names as night-profiles.rank, without a circular import.
function pointRank(points){
 const level=Math.max(0,Math.floor(points/100)),n=level-9
 const rank=level<10?(10-level)+'級':(['','初段','二段','三段','四段','五段','六段','七段','八段','九段','十段'][n]??n+'段')
 return {level,rank,minPoints:level===0?null:level*100,maxPoints:(level+1)*100-1}
}
function wolfRankCollector(wolves,includeAI=false){
 const result={basis:'pre_result_points',humans:includeAI?null:4,scope:includeAI?'all_online':'human4',wolves,eligibleTables:0,rankKnownTables:0,unknownRankTables:0,
  humanWolfTables:0,humanWolfGames:0,humanWolfWins:0,
  byHumanCount:[1,2,3,4].map(humans=>({humans,eligibleTables:0,rankKnownTables:0,unknownRankTables:0,humanWolfTables:0,humanWolfGames:0,humanWolfWins:0})),
  negativePoints:'Legacy negative before values count as level 0; means use the recorded values.',
  units:{byPlayerRank:'human player-seat results; CPU seats have no rank and do not contribute',byTableMean:'one four-human table',byWolfTeamMean:'one four-human table',players:'distinct profile IDs within each side/rank; the same profile can appear in multiple ranks'},
  byPlayerRank:[],byTableMean:[],byWolfTeamMean:[]}
 const players=new Map(),tableMeans=new Map(),wolfMeans=new Map()
 function addTable(map,points,winner,wolfMeanPoints,villageMeanPoints){
  const rank=pointRank(points)
  if(!map.has(rank.level))map.set(rank.level,{...rank,tables:0,wolfWins:0,villageWins:0,wolfMeanPoints:0,villageMeanPoints:0})
  const item=map.get(rank.level);item.tables++;item[winner==='wolves'?'wolfWins':'villageWins']++
  const prior=(item.tables-1)/item.tables
  item.wolfMeanPoints=item.wolfMeanPoints*prior+wolfMeanPoints/item.tables
  item.villageMeanPoints=item.villageMeanPoints*prior+villageMeanPoints/item.tables
 }
 return {
  add(table,records){
   const humans=includeAI?table.humans:4,group=result.byHumanCount.find(r=>r.humans===humans)
   result.eligibleTables++;group.eligibleTables++
   const humanWolves=Array.isArray(records)?records.filter(r=>r.final>=4).length:0
   const complete=Array.isArray(records)&&records.length===humans&&new Set(records.map(r=>r.seat)).size===humans&&new Set(records.map(r=>r.player)).size===humans&&
    records.every(r=>integer(r.seat,0,3)!==null&&typeof r.player==='string'&&r.player.length>0&&typeof r.before==='number'&&Number.isFinite(r.before)&&
     integer(r.final,0,5)!==null&&normalReasons.has(r.reason)&&r.won===+(table.winner==='wolves'?r.final>=4:r.final<4))&&
    new Set(records.map(r=>r.final)).size===humans&&humanWolves<=wolves&&humanWolves+4-humans>=wolves&&
    records.every(r=>table.participants.some(p=>!p.cpu&&p.seat===r.seat&&p.playerId===r.player))
   if(!complete){result.unknownRankTables++;group.unknownRankTables++;return}
   result.rankKnownTables++;group.rankKnownTables++
   for(const bucket of [result,group]){
    if(humanWolves)bucket.humanWolfTables++
    bucket.humanWolfGames+=humanWolves
    bucket.humanWolfWins+=table.winner==='wolves'?humanWolves:0
   }
   for(const r of records){
    const rank=pointRank(r.before)
    if(!players.has(rank.level))players.set(rank.level,{...rank,wolfGames:0,wolfWins:0,villageGames:0,villageWins:0,
     sets:{wolfTables:new Set(),wolfPlayers:new Set(),villageTables:new Set(),villagePlayers:new Set()}})
    const item=players.get(rank.level),side=r.final>=4?'wolf':'village'
    item[side+'Games']++;item[side+'Wins']+=r.won
    item.sets[side+'Tables'].add(table.id);item.sets[side+'Players'].add(r.player)
   }
   if(humans!==4)return // AI has no points; retain the existing 4-human-only means.
   const wolfMean=records.filter(r=>r.final>=4).reduce((sum,r)=>sum+r.before/wolves,0)
   const villageMean=records.filter(r=>r.final<4).reduce((sum,r)=>sum+r.before/(4-wolves),0)
   addTable(tableMeans,records.reduce((sum,r)=>sum+r.before/4,0),table.winner,wolfMean,villageMean)
   addTable(wolfMeans,wolfMean,table.winner,wolfMean,villageMean)
  },
  finish(){
   const ordered=map=>[...map.values()].sort((a,b)=>a.level-b.level)
   result.byPlayerRank=ordered(players).map(({sets,...value})=>({...value,wolfTables:sets.wolfTables.size,wolfPlayers:sets.wolfPlayers.size,villageTables:sets.villageTables.size,villagePlayers:sets.villagePlayers.size}))
   result.byTableMean=ordered(tableMeans);result.byWolfTeamMean=ordered(wolfMeans)
   return result
  }
 }
}
export function createNightAudit(db,limits={}){
 const maxDetailBytes=integer(limits.detailBytes,1,DETAIL_BYTES)??DETAIL_BYTES,maxEventBytes=integer(limits.eventBytes,1,EVENT_BYTES)??EVENT_BYTES
 db.exec(`CREATE TABLE IF NOT EXISTS night_audit_matches(
  id TEXT PRIMARY KEY,started INTEGER,ended INTEGER,last INTEGER NOT NULL,humans INTEGER,wolves INTEGER,winner TEXT,reason TEXT,status TEXT NOT NULL,
  coverage TEXT NOT NULL,excluded INTEGER NOT NULL DEFAULT 0,had_quit INTEGER NOT NULL DEFAULT 0,phase REAL,participants TEXT NOT NULL,detail TEXT,version TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS night_audit_recent ON night_audit_matches(last DESC);
 CREATE INDEX IF NOT EXISTS night_audit_finished ON night_audit_matches(ended DESC,humans,wolves);
 CREATE TABLE IF NOT EXISTS night_audit_events(id TEXT PRIMARY KEY,type TEXT NOT NULL,at INTEGER NOT NULL,match TEXT,player TEXT,queue TEXT,seat INTEGER,phase REAL,source TEXT,payload TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS night_audit_event_match ON night_audit_events(match,at);
 CREATE INDEX IF NOT EXISTS night_audit_event_player ON night_audit_events(player,at);
 CREATE INDEX IF NOT EXISTS night_audit_event_recent ON night_audit_events(at DESC);
 CREATE TABLE IF NOT EXISTS night_audit_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS night_audit_gameplay(match TEXT PRIMARY KEY,status TEXT NOT NULL,saved INTEGER NOT NULL,payload TEXT NOT NULL);`)
 db.prepare('INSERT OR IGNORE INTO night_audit_meta(key,value) VALUES(?,?)').run('started',String(Date.now()))
 const started=Number(db.prepare("SELECT value FROM night_audit_meta WHERE key='started'").get().value)
 const find=db.prepare('SELECT a.*,EXISTS(SELECT 1 FROM night_audit_gameplay p WHERE p.match=a.id) AS gameplay FROM night_audit_matches a WHERE a.id=?'),nickname=db.prepare('SELECT nickname FROM users WHERE id=?')
 const getGameplay=db.prepare('SELECT payload FROM night_audit_gameplay WHERE match=?')
 const putGameplay=db.prepare(`INSERT INTO night_audit_gameplay VALUES(?,?,?,?)
  ON CONFLICT(match) DO UPDATE SET status=excluded.status,saved=excluded.saved,payload=excluded.payload
  WHERE night_audit_gameplay.status!='completed'`)
 const getAnswers=db.prepare("SELECT at,seat,phase,source,payload FROM night_audit_events WHERE match=? AND type='answer' ORDER BY at,rowid")
 function saveGameplay(id,status,at,data){
  if(!['completed','abandoned'].includes(status))return
  // This small allowlisted record is never subject to the diagnostic log TTL.
  // It excludes credentials, session/queue tokens and unrelated context.
  const answerActions=getAnswers.all(id).map(r=>({type:'answer',at:r.at,seat:r.seat,phase:r.phase,source:r.source,payload:{value:answer(parse(r.payload,{})?.value)}}))
  const rawChoices=phase=>{
   const rows=answerActions.filter(r=>r.phase===phase&&integer(r.seat,0,3)!==null)
   const bySeat=new Map(rows.map(r=>[r.seat,r.payload.value]))
   return bySeat.size===4?seats.map(i=>bySeat.get(i)):null
  }
  const final=deck(data.final),outcome=data.outcome??null,quitSeats=data.quitSeats??[]
  const seatResults=final&&outcome?seats.map(seat=>({seat,side:final[seat]>=4?'wolves':'village',
   won:!quitSeats.includes(seat)&&((final[seat]>=4)===(outcome.winner==='wolves')),quit:quitSeats.includes(seat)})):null
  const gameplay={gameplaySchemaVersion:1,gameRevision:revision(data.gameRevision),coordinateSystem:data.coordinateSystem,
   initial:deck(data.initial),final,notes:data.notes??null,history:data.history??[],rawVotes:data.rawVotes??null,delegates:data.delegates??null,
   votes:data.votes??null,quitSeats,outcome,seatResults,
   predictionsBeforeNarrowing:data.predictionsBeforeNarrowing??(rawChoices(5.5)?rawChoices(5):null),
   ppMainChoices:data.ppMainChoices??rawChoices(5.5),
   pendingPhase:data.pendingPhase??null,pendingAnswers:data.pendingAnswers??null,answerActions}
  putGameplay.run(id,status,at,JSON.stringify(gameplay))
 }
 // Recover only previously recorded details that still exist; missing historic
 // statements cannot be reconstructed from a win/loss result.
 for(const row of db.prepare(`SELECT id,status,last,detail FROM night_audit_matches a WHERE a.status IN('completed','abandoned')
  AND a.detail IS NOT NULL AND NOT EXISTS(SELECT 1 FROM night_audit_gameplay p WHERE p.match=a.id)`).all()){
  const previous=parse(row.detail)
  if(previous)saveGameplay(row.id,row.status,row.last,previous)
 }
 const settledEnd=db.prepare("SELECT max(ended) AS ended FROM games WHERE match=? AND reason IN('処刑','両吊り','処刑なし','平和村')")
 let lastPrune=null,dirtyBytes=0
 function prune(now){
  if(stamp(now)===null||lastPrune!==null&&now>=lastPrune&&now-lastPrune<3600000&&dirtyBytes<2*1024*1024)return
  const before=now-NIGHT_AUDIT_RETENTION_DAYS*DAY
  if(before>0){
   db.prepare('DELETE FROM night_audit_events WHERE at<?').run(before)
   db.prepare("UPDATE night_audit_matches SET detail=NULL WHERE (ended IS NOT NULL AND ended<? OR status='abandoned' AND last<?) AND detail IS NOT NULL").run(before,before)
  }
  // Old details are removed first. Permanent summaries and games are untouched.
  db.prepare(`DELETE FROM night_audit_events WHERE id IN(SELECT id FROM(
   SELECT id,sum(length(CAST(payload AS BLOB))+700) OVER(ORDER BY at DESC,rowid DESC) AS bytes FROM night_audit_events) WHERE bytes>?)`).run(maxEventBytes)
  db.prepare(`UPDATE night_audit_matches SET detail=NULL WHERE id IN(SELECT id FROM(
   SELECT id,sum(length(CAST(detail AS BLOB))) OVER(ORDER BY last DESC,rowid DESC) AS bytes FROM night_audit_matches WHERE detail IS NOT NULL) WHERE bytes>?)`).run(maxDetailBytes)
  lastPrune=now
  dirtyBytes=0
 }
 function participants(g){return seats.map(seat=>{
  const member=g.members?.[seat],playerId=text(member?.id)
  return {seat,cpu:!playerId,playerId,nicknameAtStart:playerId?(nickname.get(playerId)?.nickname??null):null,excluded:member?.excluded===true}
 })}
 function snapshot(g,now=Date.now(),context){
  const id=text(g?.matchId),at=stamp(now)
  if(!id||at===null)return false
  prune(at)
  const old=find.get(id)
  // Terminal results are immutable, including when an older checkpoint replays.
  if(old?.status==='completed')return false
  const data=gameData(g),actors=old?parse(old.participants,[]):participants(g),humanIds=actors.filter(p=>!p.cpu).map(p=>p.playerId)
  const humans=new Set(humanIds).size===humanIds.length?integer(humanIds.length,1,4):null
  const phase=phases.has(g.phase)?g.phase:null,abandonedAt=stamp(g.auditAbandonedAt)
  const status=phase===8?'completed':abandonedAt!==null?'abandoned':'in_progress'
  // A restored result may predate audit collection. Keep its persisted finish
  // time; a shifted checkpoint deadline or an earlier quit is not that time.
  const ended=status==='completed'?(stamp(settledEnd.get(id).ended)??at):null,startedAt=old?old.started:stamp(g.startedAt)
  const coverage=old?.coverage==='partial'||g.auditCoverage!=='full'||startedAt===null?'partial':'full'
  const version=old?.version??text(g.auditVersion,100)??NIGHT_AUDIT_VERSION
  const excluded=!!old?.excluded||g.testTable===true||actors.some(p=>p.excluded)||!!g.members?.some(p=>p?.excluded===true)
  const hadQuit=!!old?.had_quit||data.quitSeats.length>0,outcome=status==='completed'?auditOutcome(data.final,data.votes):null
  const previous=old?.detail?parse(old.detail,{}):{}
  const detail={schemaVersion:1,version,gameRevision:revision(previous.gameRevision)??revision(g.gameRevision),startedAt,endedAt:ended,coverage,
   coordinateSystem:'Seats 0..3 are fixed table seats. history/rawVotes are local to each speaker; votes/delegates are table seats. Center cards are initial/final[4..5].',
   participants:actors,...data,abandonedAt,effectiveEndAt:status==='completed'?stamp(g.end):null,startContext:previous.startContext??payload(context),outcome}
  const detailJson=JSON.stringify(detail)
  if(status!=='in_progress')saveGameplay(id,status,at,detail)
  db.prepare(`INSERT INTO night_audit_matches(id,started,ended,last,humans,wolves,winner,reason,status,coverage,excluded,had_quit,phase,participants,detail,version)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ended=excluded.ended,last=max(night_audit_matches.last,excluded.last),humans=excluded.humans,
   wolves=excluded.wolves,winner=excluded.winner,reason=excluded.reason,status=excluded.status,coverage=excluded.coverage,excluded=excluded.excluded,had_quit=excluded.had_quit,phase=excluded.phase,detail=excluded.detail`).run(
   id,startedAt,ended,at,humans,outcome?.wolves??null,outcome?.winner??null,outcome?.reason??null,status,coverage,+excluded,+hadQuit,phase,JSON.stringify(actors),detailJson,version)
  dirtyBytes+=Buffer.byteLength(detailJson)
  return true
 }
 function start(g,now=Date.now(),context={}){return snapshot(g,now,context)}
 function event(entry){
  const type=entry?.type,at=stamp(entry?.at)
  if(!types.has(type)||at===null)return false
  const id=text(entry.id,128)??randomUUID(),match=text(entry.matchId),player=text(entry.playerId),queue=text(entry.queueId)
  if(!match&&['answer','phase_start','night_resolved'].includes(type))return false
  const seat=integer(entry.seat,0,3),phase=phases.has(entry.phase)?entry.phase:null
  const source=sources.has(entry.source)?entry.source:null,body=JSON.stringify(payload(entry.payload))
  const inserted=db.prepare('INSERT OR IGNORE INTO night_audit_events VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,type,at,match,player,queue,seat,phase,source,body).changes
  if(inserted)dirtyBytes+=Buffer.byteLength(body)+700
  if(match&&type==='disconnect'&&phase!==null&&phase<8)db.prepare('UPDATE night_audit_matches SET had_quit=1 WHERE id=?').run(match)
  prune(at)
  return inserted>0
 }
 function archived(row,flags){return {id:row.id,source:'recorded',startedAt:row.started,endedAt:row.ended,lastAt:row.last,humans:row.humans,wolves:row.wolves,winner:row.winner,reason:row.reason,
  coverage:row.coverage,excluded:!!row.excluded||!!flags?.excluded,hadQuit:!!row.had_quit||!!flags?.hadQuit,phase:row.phase,status:row.status,
  gameplayArchived:!!row.gameplay,detailAvailable:row.status==='completed'&&(row.detail!==null||!!row.gameplay),participants:parse(row.participants,[]),version:row.version}}
 function legacy(rows){
  const id=rows[0].match,lastAt=Math.max(...rows.map(r=>r.ended??0)),humansSet=new Set(rows.map(r=>r.humans))
  const humans=humansSet.size===1?integer(rows[0].humans,1,4):null,excluded=rows.some(r=>String(r.reason??'').startsWith('集計対象外')),hadQuit=rows.some(r=>quitReason(r.reason))
  const completed=rows.some(r=>normalReasons.has(String(r.reason??'').replace(/^集計対象外・/,'')))
  const allNormal=rows.every(r=>normalReasons.has(r.reason)&&integer(r.won,0,1)!==null)
  const final=rows.slice().sort((a,b)=>a.seat-b.seat).map(r=>r.final)
  const whole=humans===4&&rows.length===4&&new Set(rows.map(r=>r.player)).size===4&&new Set(rows.map(r=>r.seat)).size===4&&rows.every(r=>integer(r.seat,0,3)!==null)&&final.every(r=>integer(r,0,5)!==null)&&new Set(final).size===4
  const winners=allNormal?new Set(rows.map(r=>(r.final<4?!!r.won:!r.won)?'village':'wolves')):new Set()
  const exact=whole&&allNormal&&!hadQuit&&winners.size===1&&!(final.every(r=>r<4)&&winners.has('wolves'))
  const wolves=exact?final.filter(r=>r>=4).length:null,winner=exact?[...winners][0]:null
  return {id,source:'legacy',startedAt:null,endedAt:completed?lastAt:null,lastAt,humans,wolves,winner,reason:completed?(rows.find(r=>normalReasons.has(r.reason))?.reason??null):null,
   coverage:'legacy_summary',excluded,hadQuit,phase:completed?8:null,status:completed?'completed':'incomplete',detailAvailable:completed,
   participants:rows.map(r=>({seat:r.seat,cpu:false,playerId:r.player,nicknameAtStart:r.nickname??null,excluded:String(r.reason??'').startsWith('集計対象外')})),
   unknownReason:exact?null:hadQuit?'途中退出を含む卓':humans!==4?'旧記録にはCPU全席の配役がない':!whole?'4席分の配役が揃っていない':!allNormal?'通常完了の勝敗が揃っていない':'陣営勝敗が一致しない',version:null}
 }
 function summaries(rankRecords=null){
  const flags=new Map(db.prepare(`SELECT match,max(CASE WHEN reason LIKE '集計対象外%' THEN 1 ELSE 0 END) AS excluded,
   max(CASE WHEN instr(coalesce(reason,''),'途中退出')>0 OR instr(coalesce(reason,''),'切断')>0 THEN 1 ELSE 0 END) AS hadQuit FROM games GROUP BY match`).all().map(r=>[r.match,r]))
  const fresh=db.prepare('SELECT id,started,ended,last,humans,wolves,winner,reason,status,coverage,excluded,had_quit,phase,participants,version,CASE WHEN detail IS NULL THEN NULL ELSE 1 END AS detail,EXISTS(SELECT 1 FROM night_audit_gameplay p WHERE p.match=night_audit_matches.id) AS gameplay FROM night_audit_matches').all().map(r=>archived(r,flags.get(r.id))),groups=new Map()
  for(const r of db.prepare('SELECT g.*,u.nickname FROM games g LEFT JOIN users u ON u.id=g.player WHERE NOT EXISTS(SELECT 1 FROM night_audit_matches a WHERE a.id=g.match) ORDER BY g.match,g.seat').all()){
   if(!groups.has(r.match))groups.set(r.match,[])
   groups.get(r.match).push(r)
  }
  if(rankRecords){
   // Legacy rows already fetched for their summary contain the original points.
   for(const [id,records] of groups)rankRecords.set(id,records)
   // Read only the needed result columns for newly archived tables,
   // once per statistics request. The same map serves all time windows.
   if(fresh.some(r=>r.status==='completed'&&[1,2].includes(r.wolves))){
    for(const r of db.prepare(`SELECT g.match,g.player,g.seat,g.before,g.initial,g.final,g.won,g.reason
     FROM games g JOIN night_audit_matches a ON a.id=g.match
     WHERE g.humans=a.humans AND a.wolves IN(1,2) AND a.status='completed' ORDER BY g.match,g.seat`).all()){
     if(!rankRecords.has(r.match))rankRecords.set(r.match,[])
     rankRecords.get(r.match).push(r)
    }
   }
  }
  return [...fresh,...[...groups.values()].map(legacy)]
 }
 function matchesQuery(row,q){
  return !q||norm(row.id).includes(q)||row.participants.some(p=>norm(p.playerId).includes(q)||norm(p.nicknameAtStart).includes(q)||norm(p.playerId&&nickname.get(p.playerId)?.nickname).includes(q))
 }
 function pageOptions(options={}){return {q:norm(options.q).slice(0,128),offset:integer(Number(options.offset??0),0,1000000)??0,limit:integer(Number(options.limit??50),1,100)??50}}
 function list(options={}){
  prune(Date.now())
  const {q,offset,limit}=pageOptions(options)
  const humans=options.humans===''||options.humans===undefined?null:integer(Number(options.humans),1,4)
  const wolves=options.wolves===''||options.wolves===undefined?null:integer(Number(options.wolves),0,2)
  const rows=summaries().filter(r=>matchesQuery(r,q)&&(humans===null||r.humans===humans)&&(wolves===null||r.status==='completed'&&r.wolves===wolves))
   .sort((a,b)=>(b.endedAt??b.lastAt)-(a.endedAt??a.lastAt)||a.id.localeCompare(b.id))
  const matches=rows.slice(offset,offset+limit).map(r=>r.status==='completed'?r:{...r,wolves:null,winner:null,reason:null,detailAvailable:r.status==='abandoned'})
  return {matches,total:rows.length,offset,limit,retentionDays:NIGHT_AUDIT_RETENTION_DAYS}
 }
 function eventView(r,redact=false){
  const body=parse(r.payload,{})
  if(redact)delete body.value
  return {id:r.id,type:r.type,at:r.at,matchId:r.match,playerId:r.player,queueId:r.queue,seat:r.seat,phase:r.phase,source:r.source,payload:body}
 }
 function detail(matchId){
  const id=text(matchId)
  if(!id)return null
  prune(Date.now())
  const row=find.get(id),records=db.prepare('SELECT g.*,u.nickname FROM games g LEFT JOIN users u ON u.id=g.player WHERE match=? ORDER BY seat').all(id)
  const flags={excluded:records.some(r=>String(r.reason??'').startsWith('集計対象外')),hadQuit:records.some(r=>quitReason(r.reason))}
  const summary=row?archived(row,flags):records.length?legacy(records):null
  if(!summary||!['completed','abandoned'].includes(summary.status))return null
  const timeline=db.prepare('SELECT * FROM night_audit_events WHERE match=? ORDER BY at,rowid').all(id)
  if(summary.status==='abandoned')return {...summary,detailAvailable:true,schemaVersion:1,gameRevision:null,initial:null,final:null,notes:null,history:null,rawVotes:null,delegates:null,votes:null,
   events:timeline.filter(r=>safeTypes.has(r.type)).map(r=>eventView(r,true)),detailExpired:row?.detail===null,retentionDays:NIGHT_AUDIT_RETENTION_DAYS}
  if(row){
   const stored=parse(row.detail,{}),gameplay=parse(getGameplay.get(id)?.payload,{})
   return {...summary,schemaVersion:1,gameRevision:null,initial:null,final:null,notes:null,history:null,rawVotes:null,delegates:null,votes:null,...stored,...gameplay,...summary,
    events:timeline.map(r=>eventView(r)),detailExpired:row.detail===null,retentionDays:NIGHT_AUDIT_RETENTION_DAYS}
  }
  const initial=Array(6).fill(null),final=Array(6).fill(null)
  for(const r of records)if(integer(r.seat,0,3)!==null){initial[r.seat]=integer(r.initial,0,5);final[r.seat]=integer(r.final,0,5)}
  const candidates=records.filter(r=>normalReasons.has(r.reason)).map(r=>parse(r.votes))
  const knownVotes=candidates.length&&candidates.every(v=>four(v,0,3)&&JSON.stringify(v)===JSON.stringify(candidates[0]))?candidates[0]:null
  return {...summary,schemaVersion:1,gameRevision:null,initial,final,notes:null,history:null,rawVotes:null,delegates:null,votes:knownVotes,events:[],detailExpired:false,retentionDays:NIGHT_AUDIT_RETENTION_DAYS,
   records:records.map(r=>({playerId:r.player,nickname:r.nickname,endedAt:r.ended,seat:r.seat,initial:r.initial,final:r.final,won:r.won,reason:r.reason,before:r.before,after:r.after,humans:r.humans,votes:parse(r.votes),streak:r.streak,bonus:r.bonus})),
   limitations:['旧記録は人間席の成績だけ。夜情報・発言・委任・操作時刻・中央・CPUの配役は未記録。名前は現在のプロフィール名。']}
 }
 function events(options={}){
  prune(Date.now())
  const {q,offset,limit}=pageOptions(options),matchId=text(options.matchId),playerId=text(options.playerId)
  const conditions=["(e.match IS NULL OR a.status='completed' OR e.type IN('queue_join','queue_leave','queue_expire','queue_match','resume','disconnect','restored'))"],params=[]
  if(matchId){conditions.push('e.match=?');params.push(matchId)}
  if(playerId){conditions.push('e.player=?');params.push(playerId)}
  if(q){
   conditions.push("(instr(lower(coalesce(e.match,'')),?)>0 OR instr(lower(coalesce(e.player,'')),?)>0 OR instr(lower(coalesce(e.queue,'')),?)>0 OR instr(coalesce(u.normalized,''),?)>0)")
   params.push(q,q,q,q)
  }
  const from=' FROM night_audit_events e LEFT JOIN night_audit_matches a ON a.id=e.match LEFT JOIN users u ON u.id=e.player WHERE '+conditions.join(' AND ')
  const total=db.prepare('SELECT count(*) AS n'+from).get(...params).n
  const rows=db.prepare('SELECT e.*,a.status AS matchStatus'+from+' ORDER BY e.at DESC,e.rowid DESC LIMIT ? OFFSET ?').all(...params,limit,offset)
  return {events:rows.map(r=>eventView(r,r.matchStatus!=='completed')),total,offset,limit,retentionDays:NIGHT_AUDIT_RETENTION_DAYS}
 }
 // The thief acts before the grave robber. No later action changes the
 // original thief's seat, so initial role 2 and final role 4/5 identifies theft.
 const archivedRoles=db.prepare("SELECT json_extract(payload,'$.initial') AS initial,json_extract(payload,'$.final') AS final FROM night_audit_gameplay WHERE match=? AND status='completed'")
 function thiefClassification(row,records){
  let initial=null,final=null
  if(row.gameplayArchived){
   const r=archivedRoles.get(row.id)
   initial=deck(parse(r?.initial))?.slice(0,4)??null
   final=deck(parse(r?.final))?.slice(0,4)??null
  }
  if((!initial||!final)&&row.humans===4&&Array.isArray(records)&&records.length===4&&new Set(records.map(r=>r.seat)).size===4&&
     new Set(records.map(r=>r.player)).size===4&&records.every(r=>integer(r.seat,0,3)!==null&&normalReasons.has(r.reason))){
   const ordered=records.slice().sort((a,b)=>a.seat-b.seat)
   initial=ordered.map(r=>r.initial);final=ordered.map(r=>r.final)
  }
  const valid=cards=>Array.isArray(cards)&&cards.length===4&&cards.every(r=>integer(r,0,5)!==null)&&new Set(cards).size===4
  if(!valid(initial)||!valid(final)||final.filter(r=>r>=4).length!==row.wolves)return {initialWolves:null,status:'unknown'}
  const initialWolves=initial.filter(r=>r>=4).length,seat=initial.indexOf(2)
  return {initialWolves,status:seat<0?'absent':final[seat]>=4?'stoleWolf':'presentNoWolf'}
 }
 function statistics(now=Date.now()){
  if(stamp(now)===null)throw Error('Invalid audit statistics timestamp')
  prune(now)
  const rankRecords=new Map(),rows=summaries(rankRecords),periods={},thiefCache=new Map()
  for(const [label,duration] of [['all',null],['24h',DAY],['7d',7*DAY]]){
   const from=duration===null?null:Math.max(0,now-duration)
   const p={from,to:now,totalTables:0,completedTables:0,knownTables:0,unknownWolfTables:0,quitTables:0,excludedTestTables:0,unfinishedTables:0,recordedTables:0,legacyTables:0,cells:[]}
   const ranks=[null,wolfRankCollector(1),wolfRankCollector(2)],allRanks=[null,wolfRankCollector(1,true),wolfRankCollector(2,true)],thiefGroups=new Map()
   for(const source of ['recorded','legacy'])for(const humans of [1,2,3,4])for(const wolves of [0,1,2])p.cells.push({source,humans,wolves,tables:0,villageWins:0,wolfWins:0,wolfWinRate:null,villageWinRate:null})
   for(const row of rows){
    const at=row.endedAt??row.lastAt
    if(at>now||at<0||from!==null&&at<from)continue
    p.totalTables++;p[row.source==='recorded'?'recordedTables':'legacyTables']++
    if(row.status==='completed')p.completedTables++
    if(row.excluded){p.excludedTestTables++;continue}
    if(row.hadQuit){p.quitTables++;continue}
    if(row.status!=='completed'){p.unfinishedTables++;continue}
    if(integer(row.humans,1,4)===null||integer(row.wolves,0,2)===null||!['village','wolves'].includes(row.winner)){p.unknownWolfTables++;continue}
    const cell=p.cells.find(c=>c.source===row.source&&c.humans===row.humans&&c.wolves===row.wolves)
    p.knownTables++;cell.tables++;cell[row.winner==='village'?'villageWins':'wolfWins']++
    if(row.humans===4&&ranks[row.wolves])ranks[row.wolves].add(row,rankRecords.get(row.id))
    if(allRanks[row.wolves])allRanks[row.wolves].add(row,rankRecords.get(row.id))
    if(row.wolves>0){
     if(!thiefCache.has(row.id))thiefCache.set(row.id,thiefClassification(row,rankRecords.get(row.id)))
     const {initialWolves,status}=thiefCache.get(row.id),key=[row.humans,initialWolves,row.wolves,row.winner].join(':')
     if(!thiefGroups.has(key))thiefGroups.set(key,{humans:row.humans,initialWolves,finalWolves:row.wolves,winner:row.winner,tables:0,absent:0,presentNoWolf:0,stoleWolf:0,unknown:0})
     const group=thiefGroups.get(key);group.tables++;group[status]++
    }
   }
   for(const c of p.cells)if(c.tables){c.wolfWinRate=c.wolves?c.wolfWins/c.tables:null;c.villageWinRate=c.villageWins/c.tables}
   p.oneWolfRanks=ranks[1].finish();p.twoWolfRanks=ranks[2].finish();p.oneWolfRanksAll=allRanks[1].finish();p.twoWolfRanksAll=allRanks[2].finish()
   p.thiefStats=[...thiefGroups.values()];periods[label]=p
  }
  const archive=db.prepare('SELECT count(*) AS matches,coalesce(sum(length(CAST(payload AS BLOB))),0) AS bytes FROM night_audit_gameplay').get()
  return {schemaVersion:1,asOf:now,captureStartedAt:started,gameplayArchive:{...archive,expires:false},retentionDays:NIGHT_AUDIT_RETENTION_DAYS,storageLimits:{detailBytes:maxDetailBytes,eventBytes:maxEventBytes,queueCandidatesPerEvent:100},unit:'one completed table',
   eligibility:'No test-excluded players or mid-game quits; final wolf count and faction outcome must be known.',
   legacyScope:'Only four-human tables with all normal completed results, distinct final cards, and consistent faction outcome.',
   exclusionCategories:'knownTables + unknownWolfTables + quitTables + excludedTestTables + unfinishedTables = totalTables',periods}
 }

 // Compact, read-only export for offline strategy analysis. Deliberately do not
 // call detail()/events(): their participant names, identifiers and diagnostic
 // logs are not needed for analysis, and each detail call does extra queries.
 function analysisExport(now=Date.now()){
  const rows=db.prepare(`WITH flags AS (
   SELECT match,max(CASE WHEN reason LIKE '集計対象外%' THEN 1 ELSE 0 END) AS excluded,
   max(CASE WHEN instr(coalesce(reason,''),'途中退出')>0 OR instr(coalesce(reason,''),'切断')>0 THEN 1 ELSE 0 END) AS hadQuit
   FROM games GROUP BY match
  )
  SELECT a.id,a.started,a.ended,a.humans,a.wolves,a.winner,a.reason,a.coverage,a.excluded,a.had_quit,a.participants,
   p.payload,coalesce(f.excluded,0) AS game_excluded,coalesce(f.hadQuit,0) AS game_quit
  FROM night_audit_gameplay p JOIN night_audit_matches a ON a.id=p.match
  LEFT JOIN flags f ON f.match=a.id
  WHERE a.status='completed' AND p.status='completed'
  ORDER BY a.ended DESC,a.id`);
  const reportName='(?:エマ|ココ|ミリア|シェリー|ナノカ|ヒロ)';
  const reportPattern=new RegExp('^(?:行動なし|[ABC]は'+reportName+'|墓地は'+reportName+'と'+reportName+'|(?:[ABC]|墓地)と交換して'+reportName+'になった)$');
  const numericAnswer=(v,depth=0)=>v===null||typeof v==='boolean'?v:
   Number.isInteger(v)&&v>=-1&&v<=13?v:Array.isArray(v)&&depth<2&&v.length<=4?v.map(x=>numericAnswer(x,depth+1)):null;
  const rowOf=(v,fn)=>Array.isArray(v)&&v.length===4?v.map(fn):null;
  const matches=[];let skipped=0;
  for(const r of rows.iterate()){
   const g=parse(r.payload);
   if(!g||typeof g!=='object'||Array.isArray(g)){skipped++;continue}
   const history=Array.isArray(g.history)?g.history.slice(0,8).map((row,phase)=>rowOf(row,v=>phase===4?
    (typeof v==='string'&&reportPattern.test(v)?v:null):numericAnswer(v))):[];
   const initial=deck(g.initial),final=deck(g.final),votes=four(g.votes,0,3);
   const actors=parse(r.participants,[]);
   const participants=Array.isArray(actors)?actors.filter(x=>integer(x?.seat,0,3)!==null&&typeof x?.cpu==='boolean')
    .map(x=>({seat:x.seat,cpu:x.cpu,excluded:x.excluded===true})):[];
   const quitSeats=Array.isArray(g.quitSeats)?seats.filter(i=>g.quitSeats.includes(i)):[];
   const winner=['village','wolves'].includes(r.winner)?r.winner:null;
   matches.push({id:r.id,source:'recorded',status:'completed',coverage:r.coverage==='full'?'full':'partial',
    gameplayArchived:true,detailAvailable:true,excluded:!!r.excluded||!!r.game_excluded,hadQuit:!!r.had_quit||!!r.game_quit,
    startedAt:stamp(r.started),endedAt:stamp(r.ended),humans:integer(r.humans,1,4),wolves:integer(r.wolves,0,2),winner,
    reason:normalReasons.has(r.reason)?r.reason:null,participants,gameRevision:revision(g.gameRevision),gameplaySchemaVersion:1,
    initial,final,history,rawVotes:four(g.rawVotes,1,6),delegates:rowOf(g.delegates,v=>integer(v,0,3)),votes,
    predictionsBeforeNarrowing:rowOf(g.predictionsBeforeNarrowing,v=>numericAnswer(v)),
    ppMainChoices:rowOf(g.ppMainChoices,v=>numericAnswer(v)),
    quitSeats,outcome:auditOutcome(final,votes),
    seatResults:final&&winner?seats.map(seat=>({seat,side:final[seat]>=4?'wolves':'village',won:!quitSeats.includes(seat)&&((final[seat]>=4)===(winner==='wolves')),quit:quitSeats.includes(seat)})):null});
  }
  return {format:'manosaba-werewolf-investigation',schemaVersion:1,exportedAt:new Date(now).toISOString(),
   scope:'all-completed-gameplay',anonymized:true,coordinateSystem:'Seats 0..3 are fixed table seats. history/rawVotes are local to each speaker; votes/delegates are table seats. Center cards are initial/final[4..5].',
   filters:{},count:matches.length,skipped,matches};
 }
 return {start,snapshot,event,list,detail,events,statistics,analysisExport}
}
